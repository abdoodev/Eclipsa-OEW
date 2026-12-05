"""Replan a simulated mission from its last persisted position and remaining charge."""

from dataclasses import asdict

from geoalchemy2.shape import to_shape
from shapely.geometry import mapping, shape
from sqlalchemy import select

from app.db.models import ReconTelemetry
from app.recon.physics import leg_performance, wind_vector_from_meteorological
from app.recon.planner import FlightConfig, plan_sweep
from app.recon.spread import WindSnapshot, project_spread


def revise(db, mission, depot, wind, reason, extent=None, force_return=False):
    energy = mission.energy_plan
    profile = energy["profile"]
    cfg = FlightConfig(
        **{k: v for k, v in profile.items() if k in FlightConfig.__dataclass_fields__}
    )
    base = tuple(to_shape(depot.geom).coords[0])
    latest = db.scalar(
        select(ReconTelemetry)
        .where(ReconTelemetry.mission_id == mission.mission_id)
        .order_by(ReconTelemetry.telemetry_id.desc())
        .limit(1)
    )
    position = tuple(to_shape(latest.geom).coords[0]) if latest else base
    remaining = energy.get("battery_remaining_wh", cfg.battery_capacity_wh)
    vector = wind_vector_from_meteorological(
        wind["wind_speed_kmh"], wind["wind_from_deg"]
    )
    unsafe = (
        not depot.active
        or wind["wind_speed_kmh"] > depot.max_sustained_wind_kmh
        or wind["gust_kmh"] > depot.max_gust_kmh
    )
    extent = extent or energy["extent"]
    mission.energy_plan = {
        **energy,
        "wind": wind,
        "extent": extent,
        "last_replan": mission.simulation_time.isoformat(),
    }
    snapshot = {
        "reason": reason,
        "wind": wind,
        "depot_version": depot.version,
        "battery_wh": remaining,
        "position": position,
        "extent": extent,
    }
    if mission.state == "PLANNED" and (unsafe or force_return):
        mission.state = "GROUNDED"
    else:
        if not unsafe and not force_return and mission.state != "RETURNING":
            snapshot_wind = WindSnapshot(
                wind["source"],
                mission.simulation_time,
                wind["wind_speed_kmh"],
                wind["wind_from_deg"],
                wind["gust_kmh"],
            )
            hazard = project_spread(
                extent, snapshot_wind, slope_deg=0, fuel_dryness_index=0.5
            )[0]
            try:
                plan = plan_sweep(
                    mapping(shape(extent).union(shape(hazard.geometry))),
                    base,
                    vector,
                    cfg,
                    start=None if mission.state == "PLANNED" else position,
                    remaining_wh=remaining,
                    spread_bearing_deg=snapshot_wind.downwind_bearing_deg,
                )
            except ValueError:
                force_return = True
            else:
                mission.route = {
                    "type": "Feature",
                    "geometry": plan["route"],
                    "coordinates": plan["route"]["coordinates"],
                    "waypoints": plan["waypoints"],
                }
                mission.route_legs = plan["legs"]
                mission.coverage_pct = plan["coverage_pct"]
                mission.energy_plan = {
                    **mission.energy_plan,
                    "skipped_zones": plan["skipped_zones"],
                    "battery_at_return_wh": plan["battery_at_return_wh"],
                    "planned_energy_wh": plan["energy_used_wh"],
                }
                mission.current_waypoint = 0
                mission.leg_progress_seconds = 0
                if mission.state != "PLANNED":
                    mission.state = "ENROUTE"
                return {
                    **snapshot,
                    "state": mission.state,
                    "skipped_zones": plan["skipped_zones"],
                }
        leg = leg_performance(
            position,
            base,
            airspeed_kmh=cfg.cruise_airspeed_kmh,
            wind=vector,
            cruise_power_w=cfg.cruise_power_w,
            minimum_ground_speed_kmh=cfg.minimum_ground_speed_kmh,
        )
        if mission.state == "PLANNED":
            mission.state = "GROUNDED"
        elif (
            not leg.feasible
            or leg.energy_wh * cfg.return_safety_factor + energy["reserve_wh"]
            > remaining
        ):
            mission.state = "EMERGENCY_LANDING"
        else:
            mission.state = "RETURNING"
            coords = [position, base]
            mission.route = {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": coords},
                "coordinates": coords,
                "waypoints": [
                    {"lon": p[0], "lat": p[1], "seq": i, "phase": phase}
                    for i, (p, phase) in enumerate(
                        zip(coords, ("TRANSIT", "RETURN"), strict=True)
                    )
                ],
            }
            mission.route_legs = [asdict(leg)]
            mission.energy_plan = {
                **mission.energy_plan,
                "battery_at_return_wh": remaining - leg.energy_wh,
                "skipped_zones": ["remaining_sweep"],
                "planned_energy_wh": leg.energy_wh,
            }
            mission.current_waypoint = 0
            mission.leg_progress_seconds = 0
    mission.paused = False
    if mission.state in {"GROUNDED", "EMERGENCY_LANDING"}:
        mission.completed_at = mission.simulation_time
    return {**snapshot, "state": mission.state}
