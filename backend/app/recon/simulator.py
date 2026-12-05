"""Pure, no-sleep state transitions and simulated route advancement."""

from __future__ import annotations

import math
from dataclasses import dataclass

from pyproj import Geod

GEOD = Geod(ellps="WGS84")
TERMINAL = {"LANDED", "GROUNDED", "ABORTED", "EMERGENCY_LANDING"}
TRANSITIONS = {
    "PLANNED": {"ENROUTE", "GROUNDED", "ABORTED"},
    "ENROUTE": {"SWEEPING", "RETURNING", "ABORTED", "EMERGENCY_LANDING"},
    "SWEEPING": {"RETURNING", "ABORTED", "EMERGENCY_LANDING"},
    "RETURNING": {"LANDED", "EMERGENCY_LANDING", "ABORTED"},
    "HOLDING": {"PLANNED", "GROUNDED", "ABORTED"},
}


def transition(state: str, target: str) -> str:
    if target not in TRANSITIONS.get(state, set()):
        raise ValueError(f"Illegal mission transition {state} -> {target}")
    return target


@dataclass(frozen=True)
class SimulationStep:
    state: str
    state_changes: tuple[str, ...]
    current_waypoint: int
    leg_progress_seconds: float
    position: tuple[float, float]
    ground_speed_kmh: float
    heading_deg: float
    battery_remaining_wh: float
    elapsed_simulation_seconds: float


def advance_route(
    *,
    coordinates: list[tuple[float, float]],
    legs: list[dict],
    waypoints: list[dict],
    state: str,
    current_waypoint: int,
    leg_progress_seconds: float,
    battery_remaining_wh: float,
    seconds: float,
    speed_multiplier: float,
) -> SimulationStep:
    """Advance a route deterministically; inputs are simulation seconds, not wall time."""
    if seconds <= 0 or not math.isfinite(seconds):
        raise ValueError("seconds must be finite and positive")
    if not 0.25 <= speed_multiplier <= 20:
        raise ValueError("speed_multiplier must be in [0.25, 20]")
    if len(coordinates) != len(legs) + 1 or len(waypoints) != len(coordinates):
        raise ValueError("Route coordinates, legs and waypoints do not align")
    delta = seconds * speed_multiplier
    elapsed = 0.0
    position = coordinates[min(current_waypoint, len(coordinates) - 1)]
    ground_speed = 0.0
    heading = 0.0
    changes: list[str] = []
    while delta > 0 and current_waypoint < len(legs):
        leg = legs[current_waypoint]
        duration = max(float(leg["duration_seconds"]), 0.001)
        consumed = min(delta, duration - leg_progress_seconds)
        leg_progress_seconds += consumed
        delta -= consumed
        elapsed += consumed
        fraction = min(1.0, leg_progress_seconds / duration)
        lon1, lat1 = coordinates[current_waypoint]
        lon2, lat2 = coordinates[current_waypoint + 1]
        distance = float(leg["distance_m"])
        lon, lat, _ = GEOD.fwd(
            lon1, lat1, float(leg["course_bearing_deg"]), distance * fraction
        )
        position = (lon, lat)
        ground_speed = float(leg["ground_speed_kmh"])
        heading = float(leg["heading_deg"])
        battery_remaining_wh = max(
            0.0,
            battery_remaining_wh - float(leg["energy_wh"]) * consumed / duration,
        )
        if fraction < 1:
            continue
        current_waypoint += 1
        leg_progress_seconds = 0.0
        if current_waypoint == len(legs):
            state = transition(state, "LANDED")
            changes.append(state)
            position = coordinates[-1]
            ground_speed = 0.0
            break
        next_phase = waypoints[current_waypoint + 1].get("phase")
        target = (
            "RETURNING"
            if next_phase == "RETURN"
            else "SWEEPING"
            if next_phase == "SWEEP"
            else "ENROUTE"
        )
        if target != state:
            state = transition(state, target)
            changes.append(state)
    return SimulationStep(
        state=state,
        state_changes=tuple(changes),
        current_waypoint=current_waypoint,
        leg_progress_seconds=leg_progress_seconds,
        position=position,
        ground_speed_kmh=ground_speed,
        heading_deg=heading,
        battery_remaining_wh=battery_remaining_wh,
        elapsed_simulation_seconds=elapsed,
    )
