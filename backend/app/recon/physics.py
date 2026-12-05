"""Deterministic wind-triangle and energy calculations for simulated UAV legs."""

from __future__ import annotations

import math
from dataclasses import dataclass

from pyproj import Geod

WGS84 = Geod(ellps="WGS84")


@dataclass(frozen=True)
class WindVector:
    east_kmh: float
    north_kmh: float
    wind_from_deg: float
    wind_to_deg: float


@dataclass(frozen=True)
class LegPerformance:
    distance_m: float
    course_bearing_deg: float
    heading_deg: float
    along_track_kmh: float
    cross_track_kmh: float
    ground_speed_kmh: float
    duration_seconds: float | None
    energy_wh: float | None
    feasible: bool
    reason: str | None = None


def _finite_nonnegative(value: float, name: str) -> None:
    if not math.isfinite(value) or value < 0:
        raise ValueError(f"{name} must be finite and non-negative")


def wind_vector_from_meteorological(
    wind_speed_kmh: float, wind_from_deg: float
) -> WindVector:
    """Convert meteorological wind-from direction into east/north wind-toward components."""
    _finite_nonnegative(wind_speed_kmh, "wind_speed_kmh")
    if not math.isfinite(wind_from_deg):
        raise ValueError("wind_from_deg must be finite")
    wind_from = wind_from_deg % 360.0
    wind_to = (wind_from + 180.0) % 360.0
    angle = math.radians(wind_to)
    return WindVector(
        east_kmh=wind_speed_kmh * math.sin(angle),
        north_kmh=wind_speed_kmh * math.cos(angle),
        wind_from_deg=wind_from,
        wind_to_deg=wind_to,
    )


def leg_performance(
    start: tuple[float, float],
    end: tuple[float, float],
    *,
    airspeed_kmh: float,
    wind: WindVector,
    cruise_power_w: float,
    minimum_ground_speed_kmh: float,
) -> LegPerformance:
    """Solve a wind-corrected WGS84 leg; coordinates are ``(lon, lat)``."""
    _finite_nonnegative(airspeed_kmh, "airspeed_kmh")
    _finite_nonnegative(cruise_power_w, "cruise_power_w")
    _finite_nonnegative(minimum_ground_speed_kmh, "minimum_ground_speed_kmh")
    for lon, lat in (start, end):
        if not (math.isfinite(lon) and -180 <= lon <= 180):
            raise ValueError("longitude must be finite and in [-180, 180]")
        if not (math.isfinite(lat) and -90 <= lat <= 90):
            raise ValueError("latitude must be finite and in [-90, 90]")

    forward_azimuth, _, distance_m = WGS84.inv(start[0], start[1], end[0], end[1])
    course = forward_azimuth % 360.0
    if distance_m <= 1e-6:
        return LegPerformance(
            distance_m=0.0,
            course_bearing_deg=course,
            heading_deg=course,
            along_track_kmh=0.0,
            cross_track_kmh=0.0,
            ground_speed_kmh=airspeed_kmh,
            duration_seconds=0.0,
            energy_wh=0.0,
            feasible=True,
        )
    if airspeed_kmh <= 0:
        return _infeasible(distance_m, course, reason="airspeed_not_positive")

    angle = math.radians(course)
    along = wind.east_kmh * math.sin(angle) + wind.north_kmh * math.cos(angle)
    # Positive cross-track wind is from left to right of the requested ground track.
    cross = wind.east_kmh * math.cos(angle) - wind.north_kmh * math.sin(angle)
    if abs(cross) >= airspeed_kmh:
        return _infeasible(
            distance_m,
            course,
            along=along,
            cross=cross,
            reason="crosswind_exceeds_airspeed",
        )

    crab = math.degrees(math.asin(-cross / airspeed_kmh))
    ground_speed = math.sqrt(airspeed_kmh**2 - cross**2) + along
    if ground_speed < minimum_ground_speed_kmh:
        return _infeasible(
            distance_m,
            course,
            along=along,
            cross=cross,
            heading=(course + crab) % 360.0,
            ground_speed=max(0.0, ground_speed),
            reason="ground_speed_below_minimum",
        )

    duration_seconds = distance_m / (ground_speed * 1000 / 3600)
    energy_wh = cruise_power_w * duration_seconds / 3600
    return LegPerformance(
        distance_m=distance_m,
        course_bearing_deg=course,
        heading_deg=(course + crab) % 360.0,
        along_track_kmh=along,
        cross_track_kmh=cross,
        ground_speed_kmh=ground_speed,
        duration_seconds=duration_seconds,
        energy_wh=energy_wh,
        feasible=True,
    )


def _infeasible(
    distance_m: float,
    course: float,
    *,
    along: float = 0.0,
    cross: float = 0.0,
    heading: float | None = None,
    ground_speed: float = 0.0,
    reason: str,
) -> LegPerformance:
    return LegPerformance(
        distance_m=distance_m,
        course_bearing_deg=course,
        heading_deg=course if heading is None else heading,
        along_track_kmh=along,
        cross_track_kmh=cross,
        ground_speed_kmh=ground_speed,
        duration_seconds=None,
        energy_wh=None,
        feasible=False,
        reason=reason,
    )
