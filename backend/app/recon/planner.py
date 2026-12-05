"""Battery-safe, deterministic lawnmower planning for simulated reconnaissance."""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from typing import Any

from pyproj import CRS, Transformer
from shapely import affinity, make_valid
from shapely import transform as transform_geometry
from shapely.geometry import LineString, box, mapping, shape
from shapely.ops import unary_union

from app.recon.physics import LegPerformance, WindVector, leg_performance

PLANNER_VERSION = "battery-safe-sweep-v1"


@dataclass(frozen=True)
class FlightConfig:
    cruise_airspeed_kmh: float = 48
    battery_capacity_wh: float = 900
    cruise_power_w: float = 450
    sensor_swath_m: float = 600
    rtb_reserve_pct: float = 0.25
    return_safety_factor: float = 1.15
    minimum_ground_speed_kmh: float = 12
    lane_overlap: float = 0.2
    takeoff_landing_overhead_wh: float = 30
    max_coverage_area_km2: float = 80


def plan_sweep(
    coverage_geometry: dict[str, Any],
    depot: tuple[float, float],
    wind: WindVector,
    config: FlightConfig,
    *,
    spread_bearing_deg: float | None = None,
    start: tuple[float, float] | None = None,
    remaining_wh: float | None = None,
) -> dict[str, Any]:
    """Create an approximate sweep and reject any leg without a feasible RTB."""
    if not 0 <= config.rtb_reserve_pct < 1 or not 0 <= config.lane_overlap < 1:
        raise ValueError("Reserve and lane overlap must be in [0, 1)")
    if (
        min(
            config.battery_capacity_wh,
            config.cruise_power_w,
            config.sensor_swath_m,
            config.cruise_airspeed_kmh,
        )
        <= 0
    ):
        raise ValueError("Flight profile values must be positive")

    geographic = make_valid(shape(coverage_geometry))
    if geographic.is_empty or not geographic.is_valid:
        raise ValueError("Coverage geometry must be non-empty and valid")
    if geographic.geom_type in {"Point", "MultiPoint"}:
        geographic = geographic.convex_hull.buffer(0.15 / 111.0)
    if geographic.geom_type not in {"Polygon", "MultiPolygon"}:
        geographic = geographic.convex_hull
    if geographic.is_empty:
        raise ValueError("Coverage geometry has no polygonal area")

    center = geographic.centroid
    local_crs = CRS.from_proj4(
        f"+proj=aeqd +lat_0={center.y} +lon_0={center.x} +datum=WGS84 +units=m +no_defs"
    )
    forward = Transformer.from_crs(4326, local_crs, always_xy=True).transform
    local = (
        transform_geometry(geographic, forward, interleaved=False).buffer(80).buffer(0)
    )
    reasons: list[str] = []
    original_area = local.area
    max_area = config.max_coverage_area_km2 * 1_000_000
    if local.area > max_area:
        scale = math.sqrt(max_area / local.area)
        local = local.intersection(
            affinity.scale(
                local, xfact=scale, yfact=scale, origin=local.representative_point()
            )
        )
        reasons.append("coverage_area_capped")

    if spread_bearing_deg is None:
        rectangle = local.minimum_rotated_rectangle
        points = list(rectangle.exterior.coords)[:4]
        edges = [
            (
                math.hypot(
                    points[(i + 1) % 4][0] - points[i][0],
                    points[(i + 1) % 4][1] - points[i][1],
                ),
                i,
            )
            for i in range(4)
        ]
        _, longest = max(edges)
        dx = points[(longest + 1) % 4][0] - points[longest][0]
        dy = points[(longest + 1) % 4][1] - points[longest][1]
        bearing = math.degrees(math.atan2(dx, dy)) % 360
        reasons.append("principal_axis_used")
    else:
        bearing = spread_bearing_deg % 360

    # Align downwind with +x to make head/flank lanes deterministic.
    aligned = affinity.rotate(local, bearing - 90, origin="centroid")
    minx, miny, maxx, maxy = aligned.bounds
    spacing = config.sensor_swath_m * (1 - config.lane_overlap)
    ys: list[float] = []
    y = miny + spacing / 2
    while y <= maxy:
        ys.append(y)
        y += spacing
    if not ys:
        ys = [(miny + maxy) / 2]

    # Clip each pass to a downwind priority band. Transfers never earn coverage.
    sweep_points = []
    span = maxx - minx
    for zone, left, right in [
        ("head", minx + 2 * span / 3, maxx),
        ("flanks", minx + span / 3, minx + 2 * span / 3),
        ("rear", minx, minx + span / 3),
    ]:
        band = aligned.intersection(box(left, miny, right, maxy))
        for lane_index, y in enumerate(ys):
            clipped = band.intersection(LineString([(left - 1, y), (right + 1, y)]))
            parts = getattr(clipped, "geoms", [clipped])
            for part in sorted(
                (g for g in parts if g.geom_type == "LineString" and g.length > 0),
                key=lambda g: g.bounds[0],
                reverse=bool(lane_index % 2),
            ):
                coords = list(part.coords)
                if lane_index % 2:
                    coords.reverse()
                sweep_points.extend(
                    [(coords[0], zone, False), (coords[-1], zone, True)]
                )

    aligned_center = aligned.centroid

    reverse = Transformer.from_crs(local_crs, 4326, always_xy=True).transform

    def from_aligned(point: tuple[float, float]) -> tuple[float, float]:
        x, y = point
        theta = math.radians(90 - bearing)
        ox, oy = aligned_center.x, aligned_center.y
        rx = ox + (x - ox) * math.cos(theta) - (y - oy) * math.sin(theta)
        ry = oy + (x - ox) * math.sin(theta) + (y - oy) * math.cos(theta)
        return reverse(rx, ry)

    origin = start or depot
    candidates = [(from_aligned((minx, aligned_center.y)), "approach", False)]
    candidates.extend(
        (from_aligned(p), zone, scanning) for p, zone, scanning in sweep_points
    )
    available = config.battery_capacity_wh if remaining_wh is None else remaining_wh
    reserve = config.battery_capacity_wh * config.rtb_reserve_pct
    allowed_energy = available - reserve
    energy_used = config.takeoff_landing_overhead_wh if start is None else 0.0
    accepted = [origin]
    covered = []
    legs = []
    total_seconds = 0.0
    previous = origin
    skipped = []
    for index, (point, zone, scanning) in enumerate(candidates):
        leg = leg_performance(
            previous,
            point,
            airspeed_kmh=config.cruise_airspeed_kmh,
            wind=wind,
            cruise_power_w=config.cruise_power_w,
            minimum_ground_speed_kmh=config.minimum_ground_speed_kmh,
        )
        return_leg = leg_performance(
            point,
            depot,
            airspeed_kmh=config.cruise_airspeed_kmh,
            wind=wind,
            cruise_power_w=config.cruise_power_w,
            minimum_ground_speed_kmh=config.minimum_ground_speed_kmh,
        )
        if (
            not leg.feasible
            or not return_leg.feasible
            or energy_used
            + leg.energy_wh
            + return_leg.energy_wh * config.return_safety_factor
            > allowed_energy
        ):
            skipped = list(dict.fromkeys(z for _, z, _ in candidates[index:]))
            break
        accepted.append(point)
        legs.append({**_leg_dict(leg), "zone": zone, "scanning": scanning})
        if scanning:
            track = LineString([forward(*previous), forward(*point)])
            covered.append(track.buffer(config.sensor_swath_m / 2))
        energy_used += leg.energy_wh or 0
        total_seconds += leg.duration_seconds or 0
        previous = point

    return_leg = leg_performance(
        previous,
        depot,
        airspeed_kmh=config.cruise_airspeed_kmh,
        wind=wind,
        cruise_power_w=config.cruise_power_w,
        minimum_ground_speed_kmh=config.minimum_ground_speed_kmh,
    )
    if (
        not return_leg.feasible
        or energy_used
        + (return_leg.energy_wh if return_leg.energy_wh is not None else math.inf)
        > allowed_energy
    ):
        # A route is not returned if even the current waypoint cannot safely return.
        raise ValueError("No battery-safe return route is feasible")
    if not covered:
        raise ValueError("No feasible observation pass within the return reserve")
    accepted.append(depot)
    legs.append(_leg_dict(return_leg))
    total_seconds += return_leg.duration_seconds or 0
    energy_used += return_leg.energy_wh or 0

    # Area swath approximation is intentionally labeled as estimated coverage.
    coverage_pct = 100 * local.intersection(unary_union(covered)).area / local.area
    if skipped:
        reasons.append("sweep_truncated_for_battery_reserve")
    geographic_points = accepted
    line = mapping(LineString(geographic_points))
    return {
        "planner_version": PLANNER_VERSION,
        "route": line,
        "waypoints": [
            {
                "seq": index,
                "lon": p[0],
                "lat": p[1],
                "phase": "RETURN"
                if index == len(accepted) - 1
                else ("TRANSIT" if index <= 1 else "SWEEP"),
            }
            for index, p in enumerate(geographic_points)
        ],
        "legs": legs,
        "total_time_seconds": total_seconds,
        "energy_used_wh": energy_used,
        "battery_at_return_wh": available - energy_used,
        "reserve_wh": config.battery_capacity_wh * config.rtb_reserve_pct,
        "coverage_pct": round(coverage_pct, 2),
        "skipped_zones": skipped,
        "reasons": reasons,
        "coverage_area_before_cap_km2": original_area / 1_000_000,
        "coverage_area_km2": local.area / 1_000_000,
        "wind_evaluation": "single snapshot applied at depot and incident; no spatial interpolation",
    }


def _leg_dict(leg: LegPerformance) -> dict[str, float | bool | str | None]:
    return {
        **asdict(leg),
        "distance_m": round(leg.distance_m, 2),
        "duration_seconds": round(leg.duration_seconds or 0, 2),
        "energy_wh": round(leg.energy_wh or 0, 3),
    }
