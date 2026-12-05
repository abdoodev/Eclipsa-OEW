"""Explicitly heuristic wind-driven spread geometry and geofence screening."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from pyproj import CRS, Transformer
from shapely import affinity
from shapely.geometry import Point, mapping, shape
from shapely.ops import transform as transform_geometry
from shapely.ops import unary_union

HORIZONS_HOURS = (1, 3, 6)
METHOD_VERSION = "wind-ellipse-screen-v1"


@dataclass(frozen=True)
class WindSnapshot:
    source: str
    observed_at: datetime
    wind_speed_kmh: float
    wind_from_deg: float
    gust_kmh: float | None = None
    synthetic: bool = False

    @property
    def downwind_bearing_deg(self) -> float:
        return (self.wind_from_deg + 180.0) % 360.0


@dataclass(frozen=True)
class Horizon:
    horizon_hours: int
    geometry: dict[str, Any]
    area_km2: float
    head_distance_km: float
    rate_kmh: float
    downwind_bearing_deg: float
    method_version: str = METHOD_VERSION


def spread_rate_kmh(
    wind_speed_kmh: float, slope_deg: float, fuel_dryness_index: float
) -> float:
    """Small, bounded screening equation; it is not a calibrated fire-behavior model."""
    if not all(
        math.isfinite(v) for v in (wind_speed_kmh, slope_deg, fuel_dryness_index)
    ):
        raise ValueError("Spread inputs must be finite")
    if wind_speed_kmh < 0 or not 0 <= slope_deg <= 90:
        raise ValueError("Wind must be non-negative and slope must be in [0, 90]")
    dryness = min(1.0, max(0.0, fuel_dryness_index))
    wind_term = 0.06 + 0.012 * wind_speed_kmh
    dryness_term = 0.35 + 0.65 * dryness
    slope_term = 1.0 + 0.5 * math.sin(math.radians(slope_deg))
    return min(3.0, max(0.03, wind_term * dryness_term * slope_term))


def project_spread(
    observation_geometry: dict[str, Any],
    wind: WindSnapshot,
    *,
    slope_deg: float,
    fuel_dryness_index: float,
    horizons_hours: tuple[int, ...] = HORIZONS_HOURS,
    initial_buffer_m: float = 150.0,
    length_breadth_ratio: float = 3.0,
) -> list[Horizon]:
    """Project a buffered observation extent along the wind axis in local meters."""
    if initial_buffer_m <= 0 or length_breadth_ratio < 1:
        raise ValueError("Spread geometry parameters are invalid")
    if not horizons_hours or any(hour <= 0 for hour in horizons_hours):
        raise ValueError("At least one positive spread horizon is required")
    if wind.wind_speed_kmh < 0 or not 0 <= wind.wind_from_deg <= 360:
        raise ValueError("Wind snapshot is invalid")

    source = shape(observation_geometry)
    if source.is_empty or not source.is_valid:
        raise ValueError("Observation geometry must be non-empty and valid")
    center = source.centroid
    local_crs = CRS.from_proj4(
        f"+proj=aeqd +lat_0={center.y} +lon_0={center.x} +datum=WGS84 +units=m +no_defs"
    )
    forward = Transformer.from_crs(4326, local_crs, always_xy=True).transform
    reverse = Transformer.from_crs(local_crs, 4326, always_xy=True).transform
    local_source = transform_geometry(forward, source)
    base = local_source.buffer(initial_buffer_m)
    origin = local_source.centroid
    rate = spread_rate_kmh(wind.wind_speed_kmh, slope_deg, fuel_dryness_index)
    bearing_rad = math.radians(wind.downwind_bearing_deg)
    ux, uy = math.sin(bearing_rad), math.cos(bearing_rad)
    rotation = 90.0 - wind.downwind_bearing_deg
    output = []
    for hours in sorted(set(horizons_hours)):
        head_m = rate * hours * 1000.0
        major = max(initial_buffer_m, head_m / 2.0 + initial_buffer_m)
        minor = max(initial_buffer_m, major / length_breadth_ratio)
        ellipse = affinity.scale(Point(0, 0).buffer(1, quad_segs=48), major, minor)
        ellipse = affinity.rotate(ellipse, rotation, origin=(0, 0))
        ellipse = affinity.translate(
            ellipse,
            xoff=origin.x + ux * head_m / 2.0,
            yoff=origin.y + uy * head_m / 2.0,
        )
        local_hazard = unary_union((base, ellipse)).buffer(0)
        geographic = transform_geometry(reverse, local_hazard)
        output.append(
            Horizon(
                horizon_hours=hours,
                geometry=mapping(geographic),
                area_km2=local_hazard.area / 1_000_000.0,
                head_distance_km=head_m / 1000.0,
                rate_kmh=rate,
                downwind_bearing_deg=wind.downwind_bearing_deg,
            )
        )
    return output


def assess_geofences(
    observation_geometry: dict[str, Any],
    geofences: list[dict[str, Any]],
    horizons: list[Horizon],
    wind: WindSnapshot,
    *,
    rate_kmh: float,
) -> list[dict[str, Any]]:
    """Return geometric screening flags and an approximate, uncertainty-labeled ETI."""
    source = shape(observation_geometry)
    center = source.centroid
    local_crs = CRS.from_proj4(
        f"+proj=aeqd +lat_0={center.y} +lon_0={center.x} +datum=WGS84 +units=m +no_defs"
    )
    forward = Transformer.from_crs(4326, local_crs, always_xy=True).transform
    local_source = transform_geometry(forward, source).buffer(150.0)
    origin = local_source.centroid
    bearing = math.radians(wind.downwind_bearing_deg)
    ux, uy = math.sin(bearing), math.cos(bearing)
    by_hour = {
        hour.horizon_hours: transform_geometry(forward, shape(hour.geometry))
        for hour in horizons
    }
    geof = []
    for zone in geofences:
        geometry = shape(zone["geometry"])
        local_zone = transform_geometry(forward, geometry)
        nearest_distance_m = local_source.distance(local_zone)
        point = local_zone.representative_point()
        dx, dy = point.x - origin.x, point.y - origin.y
        along_m = dx * ux + dy * uy
        cross_m = abs(dx * uy - dy * ux)
        lateral_limit_m = 150.0 + max(0.0, along_m) / 6.0
        in_downwind_corridor = along_m >= -150.0 and cross_m <= lateral_limit_m
        eti = (
            max(0.0, along_m) / 1000.0 / rate_kmh
            if in_downwind_corridor and rate_kmh > 0
            else None
        )
        now_intersects = local_source.intersects(local_zone)
        geof.append(
            {
                "zone_id": zone["zone_id"],
                "zone_name": zone["name"],
                "priority": zone["priority"],
                "distance_km": nearest_distance_m / 1000.0,
                "intersects_now": now_intersects,
                "intersects_by_horizon": {
                    hour: area.intersects(local_zone) for hour, area in by_hour.items()
                },
                "eti_hours": 0.0 if now_intersects else eti,
                "downwind_bearing_deg": wind.downwind_bearing_deg,
                "spread_rate_kmh": rate_kmh,
                "eti_method": "downwind-centerline-screening-approximation",
                "uncertainty_note": "Approximate screening ETI; not an arrival-time prediction.",
            }
        )
    return sorted(
        geof,
        key=lambda item: (
            item["eti_hours"] is None,
            item["eti_hours"] if item["eti_hours"] is not None else math.inf,
            item["distance_km"],
        ),
    )
