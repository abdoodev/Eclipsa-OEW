"""Wind screening and deterministic simulated UAV reconnaissance API."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import StreamingResponse
from geoalchemy2.shape import from_shape, to_shape
from pydantic import BaseModel, ConfigDict, Field
from pyproj import Geod
from shapely.geometry import MultiPoint, Point, mapping
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.catalog import DB
from app.api.clusters import find_run
from app.api.incidents import fire_evidence, latest_burned_area
from app.db.models import (
    Candidate,
    ClusterAssignment,
    Detection,
    ReconAssessment,
    ReconDepot,
    ReconEvent,
    ReconMission,
    ReconProfile,
    ReconTelemetry,
    Zone,
)
from app.ml.features import Member, extract_thermal
from app.recon.decision import DepotOption, ReconDecision, decide_recon
from app.recon.physics import wind_vector_from_meteorological
from app.recon.simulator import advance_route, transition
from app.recon.spread import WindSnapshot, assess_geofences, project_spread
from app.recon.weather import OpenMeteoWindProvider, WindUnavailable

router = APIRouter()
ACTIVE_STATES = ("PLANNED", "ENROUTE", "SWEEPING", "RETURNING", "HOLDING")
TERMINAL_STATES = ("LANDED", "GROUNDED", "ABORTED", "EMERGENCY_LANDING")
WGS84 = Geod(ellps="WGS84")


class AssessmentOut(BaseModel):
    assessment_id: UUID
    run_id: UUID
    cluster_id: UUID
    decision: Literal["GO", "GO_REDUCED", "HOLD", "NO_GO"]
    reasons: list[str]
    priority_score: float
    priority_components: dict[str, float]
    mission_type: str | None
    selected_depot: str | None
    plan: dict[str, Any] | None
    wind: dict[str, Any] | None
    threats: list[dict[str, Any]]
    hold_until: datetime | None = None
    created_at: datetime


class MissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    mission_id: UUID
    run_id: UUID
    cluster_id: UUID
    depot_id: str
    state: str
    mission_type: str
    route: dict[str, Any]
    route_legs: list[dict[str, Any]]
    coverage_pct: float
    energy_plan: dict[str, Any]
    simulated: Literal[True]
    synthetic_input: bool
    simulation_time: datetime | None
    current_waypoint: int
    paused: bool
    speed_multiplier: float
    created_at: datetime


class SpreadOut(BaseModel):
    incident_id: str
    run_id: UUID
    wind: dict[str, Any]
    bearing_convention: str
    model_disclaimer: str
    horizons: list[dict[str, Any]]
    threats: list[dict[str, Any]]


@lru_cache
def wind_provider() -> OpenMeteoWindProvider:
    return OpenMeteoWindProvider()


def _candidate(db: Session, cluster_id: UUID, run_id: UUID | None):
    run = find_run(db, run_id, None)
    row = db.get(Candidate, (run.run_id, cluster_id))
    if row is None:
        raise HTTPException(404, "Candidate absent from the selected clustering run")
    points = db.execute(
        select(
            Detection.detection_id,
            Detection.id,
            Detection.geom,
            Detection.acq_time,
            Detection.frp_mw,
            Detection.confidence_numeric,
            Detection.confidence_label,
            Detection.daynight,
            Detection.satellite,
        )
        .join(ClusterAssignment, ClusterAssignment.detection_fk == Detection.id)
        .where(
            ClusterAssignment.run_id == run.run_id,
            ClusterAssignment.cluster_id == cluster_id,
            ClusterAssignment.role.in_(("core", "border")),
        )
    ).all()
    if not points:
        raise HTTPException(404, "Candidate has no linked thermal observations")
    members = []
    coords = []
    for item in points:
        point = to_shape(item[2])
        coords.append((point.x, point.y))
        members.append(
            Member(
                item[1],
                item[0],
                point.x,
                point.y,
                item[3],
                item[4],
                item[5],
                item[6],
                item[7],
                item[8],
            )
        )
    extent = MultiPoint(coords).convex_hull
    estimate = latest_burned_area(db, run.run_id, [cluster_id]).get(cluster_id)
    evidence = fire_evidence(
        extract_thermal(members),
        status="candidate",
        burned_area_ha=estimate.burned_area_ha if estimate else None,
    )
    return run, row, extent, members, evidence


def _depot_options(db: Session):
    rows = db.scalars(
        select(ReconDepot)
        .where(ReconDepot.active.is_(True))
        .order_by(ReconDepot.depot_id)
    ).all()
    return [
        (
            DepotOption(
                depot_id=row.depot_id,
                name=row.name,
                location=(to_shape(row.geom).x, to_shape(row.geom).y),
                max_sustained_wind_kmh=row.max_sustained_wind_kmh,
                max_gust_kmh=row.max_gust_kmh,
                synthetic=row.synthetic,
            ),
            row,
        )
        for row in rows
    ]


def _profile(db: Session) -> tuple[dict[str, Any], int]:
    row = db.get(ReconProfile, "default-sim-v1")
    if row is None:
        raise HTTPException(
            503, "Reconnaissance profile is missing; apply database migrations"
        )
    return dict(row.config), row.version


def _get_winds(
    db: Session, lon: float, lat: float, depots
) -> tuple[WindSnapshot, float, dict[str, Any]]:
    provider = wind_provider()
    incident_wind = provider.current(lat, lon)
    now = datetime.now(timezone.utc)
    profile, _ = _profile(db)
    max_age = timedelta(minutes=float(profile.get("wind_max_age_minutes", 90)))
    if now - incident_wind.observed_at > max_age:
        raise WindUnavailable("Current wind observation is stale")
    snapshots = [("incident", incident_wind)]
    for depot, _ in depots:
        try:
            local = provider.current(depot.location[1], depot.location[0])
            if now - local.observed_at <= max_age:
                snapshots.append((depot.depot_id, local))
        except WindUnavailable:
            # Keep a valid incident snapshot; the API reports that depot wind was unavailable.
            continue
    worst_name, worst = max(
        snapshots, key=lambda pair: (pair[1].wind_speed_kmh, pair[1].gust_kmh or 0)
    )
    gust = max((item.gust_kmh or item.wind_speed_kmh) for _, item in snapshots)
    snapshot = WindSnapshot(
        source="Open-Meteo current 10 m wind; conservative max at sampled incident/depot points",
        observed_at=min(item.observed_at for _, item in snapshots),
        wind_speed_kmh=worst.wind_speed_kmh,
        wind_from_deg=worst.wind_from_deg,
        gust_kmh=gust,
    )
    return (
        snapshot,
        gust,
        {
            "source": snapshot.source,
            "observed_at": snapshot.observed_at.isoformat(),
            "wind_speed_kmh": snapshot.wind_speed_kmh,
            "wind_from_deg": snapshot.wind_from_deg,
            "gust_kmh": gust,
            "worst_speed_at": worst_name,
            "sampled_locations": [name for name, _ in snapshots],
            "limitations": "Worst sampled speed/gust is used; no wind-field interpolation or forecast is available.",
        },
    )


def _zones(db: Session) -> list[dict[str, Any]]:
    return [
        {
            "zone_id": row.zone_id,
            "name": row.name,
            "priority": row.priority,
            "geometry": mapping(to_shape(row.geom)),
        }
        for row in db.scalars(select(Zone)).all()
    ]


def _wind_values(snapshot: WindSnapshot) -> dict[str, Any]:
    return {
        "source": snapshot.source,
        "observed_at": snapshot.observed_at.isoformat(),
        "wind_speed_kmh": snapshot.wind_speed_kmh,
        "wind_from_deg": snapshot.wind_from_deg,
        "wind_to_deg": snapshot.downwind_bearing_deg,
        "gust_kmh": snapshot.gust_kmh,
        "synthetic": snapshot.synthetic,
    }


def _assessment_result(
    db: Session, cluster_id: UUID, run_id: UUID | None
) -> tuple[ReconAssessment, dict[str, Any]]:
    run, candidate, extent, members, evidence = _candidate(db, cluster_id, run_id)
    depot_rows = _depot_options(db)
    depots = [item[0] for item in depot_rows]
    profile, profile_version = _profile(db)
    point = extent.centroid
    threats: list[dict[str, Any]] = []
    wind_data = None
    plan = None
    if not depots:
        decision = ReconDecision(
            "NO_GO",
            ("no_active_depot_available",),
            0.0,
            {
                "threat": 0.0,
                "uncertainty": 1.0,
                "growth_observation_volume_proxy": min(
                    1, candidate.detection_count / 25
                ),
                "staleness": 0.0,
            },
            None,
            None,
            None,
        )
        wind_snapshot = None
        gust = 0.0
    else:
        try:
            wind_snapshot, gust, wind_data = _get_winds(
                db, point.x, point.y, depot_rows
            )
            vector = wind_vector_from_meteorological(
                wind_snapshot.wind_speed_kmh, wind_snapshot.wind_from_deg
            )
            spread = project_spread(
                mapping(extent), wind_snapshot, slope_deg=0, fuel_dryness_index=0.5
            )
            threats = (
                assess_geofences(
                    mapping(extent),
                    _zones(db),
                    spread,
                    wind_snapshot,
                    rate_kmh=spread[0].rate_kmh,
                )
                if spread
                else []
            )
            estimates = [
                item["eti_hours"] for item in threats if item["eti_hours"] is not None
            ]
            active_mission = (
                db.scalar(
                    select(ReconMission.mission_id)
                    .where(
                        ReconMission.run_id == run.run_id,
                        ReconMission.cluster_id == cluster_id,
                        ReconMission.state.in_(ACTIVE_STATES),
                    )
                    .limit(1)
                )
                is not None
            )
            decision = decide_recon(
                geometry=mapping(extent),
                depots=depots,
                wind=vector,
                gust_kmh=gust,
                profile=profile,
                evidence_score=evidence.evidence_score,
                detection_count=candidate.detection_count,
                last_detection_at=candidate.last_at,
                threatened_eti_hours=estimates,
                active_mission=active_mission,
                spread_bearing_deg=wind_snapshot.downwind_bearing_deg,
            )
            plan = decision.plan
        except WindUnavailable:
            decision = ReconDecision(
                "HOLD",
                ("current_wind_unavailable_or_stale_recheck_before_launch",),
                0.0,
                {
                    "threat": 0.0,
                    "uncertainty": 1.0,
                    "growth_observation_volume_proxy": min(
                        1, candidate.detection_count / 25
                    ),
                    "staleness": 0.0,
                },
                None,
                None,
                None,
                datetime.now(timezone.utc) + timedelta(minutes=15),
            )
            wind_snapshot = None
            gust = 0.0
    if (
        decision.decision == "NO_GO"
        and "wind_or_gust_exceeds_depot_limit_forecast_unavailable" in decision.reasons
    ):
        now = datetime.now(timezone.utc)
        forecast_windows = []
        for option in depots:
            try:
                depot_safe = wind_provider().first_safe_after(
                    option.location[1],
                    option.location[0],
                    max_sustained_kmh=option.max_sustained_wind_kmh,
                    max_gust_kmh=option.max_gust_kmh,
                    now=now,
                    horizon_hours=int(profile.get("wind_forecast_lookahead_hours", 12)),
                )
                incident_safe = wind_provider().first_safe_after(
                    point.y,
                    point.x,
                    max_sustained_kmh=option.max_sustained_wind_kmh,
                    max_gust_kmh=option.max_gust_kmh,
                    now=now,
                    horizon_hours=int(profile.get("wind_forecast_lookahead_hours", 12)),
                )
            except WindUnavailable:
                continue
            if depot_safe is None or incident_safe is None:
                continue
            safe_at = max(depot_safe, incident_safe)
            _, _, distance_m = WGS84.inv(
                point.x, point.y, option.location[0], option.location[1]
            )
            arrival_seconds = distance_m / max(
                float(profile["cruise_airspeed_kmh"]) * 1000 / 3600, 0.1
            )
            margin_seconds = float(profile.get("arrival_safety_margin_min", 15)) * 60
            if estimates and (safe_at - now).total_seconds() + arrival_seconds + margin_seconds >= min(estimates) * 3600:
                continue
            forecast_windows.append((safe_at, option.depot_id))
        if forecast_windows:
            hold_until, selected_depot = min(forecast_windows)
            decision = ReconDecision(
                "HOLD",
                tuple([*decision.reasons, "forecast_safe_window_identified_reassess_before_launch"]),
                decision.priority_score,
                decision.components,
                None,
                selected_depot,
                None,
                hold_until,
            )
    snapshot = {
        "run_id": str(run.run_id),
        "cluster_id": str(cluster_id),
        "profile_version": profile_version,
        "profile": profile,
        "candidate_boundary_role": "active_fire_observation_extent",
        "candidate_boundary_geojson": mapping(extent),
        "evidence_score": evidence.evidence_score,
        "detection_count": candidate.detection_count,
        "last_detection_at": candidate.last_at.isoformat(),
        "wind": wind_data,
        "threats": threats,
        "plan": plan,
        "selected_depot": decision.selected_depot,
        "hold_until": decision.hold_until.isoformat() if decision.hold_until else None,
    }
    row = ReconAssessment(
        assessment_id=uuid4(),
        run_id=run.run_id,
        cluster_id=cluster_id,
        decision=decision.decision,
        reasons=list(decision.reasons),
        priority_score=round(decision.priority_score, 4),
        mission_type=decision.mission_type,
        input_snapshot=snapshot,
    )
    db.add(row)
    db.flush()
    return row, {
        "components": decision.components,
        "wind": wind_data,
        "threats": threats,
        "plan": plan,
    }


def _assessment_out(row: ReconAssessment, extra: dict[str, Any]) -> AssessmentOut:
    return AssessmentOut(
        assessment_id=row.assessment_id,
        run_id=row.run_id,
        cluster_id=row.cluster_id,
        decision=row.decision,
        reasons=row.reasons,
        priority_score=row.priority_score,
        priority_components=extra["components"],
        mission_type=row.mission_type,
        selected_depot=row.input_snapshot.get("selected_depot"),
        plan=extra["plan"],
        wind=extra["wind"],
        threats=extra["threats"],
        hold_until=(
            datetime.fromisoformat(row.input_snapshot["hold_until"])
            if row.input_snapshot.get("hold_until")
            else None
        ),
        created_at=row.created_at or datetime.now(timezone.utc),
    )


@router.get("/incidents/{cluster_id}/spread", response_model=SpreadOut)
def incident_spread(
    db: DB,
    cluster_id: UUID,
    run_id: UUID | None = None,
) -> SpreadOut:
    run, candidate, extent, _, _ = _candidate(db, cluster_id, run_id)
    depot_rows = _depot_options(db)
    try:
        wind, _, wind_data = _get_winds(
            db, extent.centroid.x, extent.centroid.y, depot_rows
        )
    except WindUnavailable as exc:
        raise HTTPException(503, str(exc)) from None
    horizons = project_spread(
        mapping(extent), wind, slope_deg=0, fuel_dryness_index=0.5
    )
    threats = assess_geofences(
        mapping(extent), _zones(db), horizons, wind, rate_kmh=horizons[0].rate_kmh
    )
    return SpreadOut(
        incident_id=f"cluster:{cluster_id}",
        run_id=run.run_id,
        wind=wind_data,
        bearing_convention="meteorological wind-from converted to downwind bearing",
        model_disclaimer="Bounded wind ellipse screening only; slope and fuel dryness are fixed explicit placeholders, and ETI is an approximate centerline screen.",
        horizons=[
            {
                "horizon_hours": item.horizon_hours,
                "geometry": item.geometry,
                "area_km2": item.area_km2,
                "head_distance_km": item.head_distance_km,
                "spread_rate_kmh": item.rate_kmh,
                "downwind_bearing_deg": item.downwind_bearing_deg,
                "method_version": item.method_version,
            }
            for item in horizons
        ],
        threats=threats,
    )


@router.post("/incidents/{cluster_id}/recon/assess", response_model=AssessmentOut)
def assess_incident(
    db: DB,
    cluster_id: UUID,
    run_id: UUID | None = None,
) -> AssessmentOut:
    row, extra = _assessment_result(db, cluster_id, run_id)
    db.commit()
    db.refresh(row)
    return _assessment_out(row, extra)


@router.post(
    "/recon/assessments/{assessment_id}/mission",
    response_model=MissionOut,
    status_code=201,
)
def create_mission(db: DB, assessment_id: UUID) -> MissionOut:
    assessment = db.get(ReconAssessment, assessment_id)
    if assessment is None:
        raise HTTPException(404, "Recon assessment not found")
    if assessment.decision not in {"GO", "GO_REDUCED"}:
        raise HTTPException(409, "Assessment does not permit a mission")
    active = db.scalar(
        select(ReconMission.mission_id)
        .where(
            ReconMission.run_id == assessment.run_id,
            ReconMission.cluster_id == assessment.cluster_id,
            ReconMission.state.in_(ACTIVE_STATES),
        )
        .limit(1)
    )
    if active:
        raise HTTPException(
            409, "An active simulated mission already exists for this incident"
        )
    plan = assessment.input_snapshot.get("plan")
    depot_id = assessment.input_snapshot.get("selected_depot")
    if plan is None or depot_id is None:
        raise HTTPException(409, "Assessment is missing its validated route plan")
    depot = db.get(ReconDepot, depot_id)
    if depot is None:
        raise HTTPException(409, "Assessment depot is no longer configured")
    profile = assessment.input_snapshot["profile"]
    energy = {
        "battery_capacity_wh": profile["battery_capacity_wh"],
        "planned_energy_wh": plan["energy_used_wh"],
        "battery_at_return_wh": plan["battery_at_return_wh"],
        "reserve_wh": plan["reserve_wh"],
        "wind": assessment.input_snapshot["wind"],
        "profile": profile,
    }
    mission = ReconMission(
        mission_id=uuid4(),
        run_id=assessment.run_id,
        cluster_id=assessment.cluster_id,
        depot_id=depot_id,
        state="PLANNED",
        mission_type=assessment.mission_type,
        route={
            "type": "Feature",
            "geometry": plan["route"],
            "coordinates": plan["route"]["coordinates"],
            "waypoints": plan["waypoints"],
        },
        route_legs=plan["legs"],
        coverage_pct=plan["coverage_pct"],
        energy_plan=energy,
        simulated=True,
        synthetic_input=bool(assessment.input_snapshot["wind"].get("synthetic"))
        or depot.synthetic,
        simulation_time=datetime.now(timezone.utc),
    )
    db.add(mission)
    db.flush()
    _event(db, mission, "mission_planned", {"coverage_pct": mission.coverage_pct})
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            409, "An active simulated mission already exists for this incident"
        ) from None
    db.refresh(mission)
    return mission


@router.get("/recon/missions/{mission_id}", response_model=MissionOut)
def get_mission(db: DB, mission_id: UUID) -> ReconMission:
    row = db.get(ReconMission, mission_id)
    if row is None:
        raise HTTPException(404, "Mission not found")
    return row


@router.get("/incidents/{cluster_id}/recon/mission", response_model=MissionOut | None)
def incident_mission(
    db: DB,
    cluster_id: UUID,
    run_id: UUID | None = None,
) -> ReconMission | None:
    run = find_run(db, run_id, None)
    return db.scalar(
        select(ReconMission)
        .where(ReconMission.run_id == run.run_id, ReconMission.cluster_id == cluster_id)
        .order_by(ReconMission.created_at.desc())
        .limit(1)
    )


def _event(
    db: Session, mission: ReconMission, event_type: str, payload: dict[str, Any]
):
    stamp = mission.simulation_time or datetime.now(timezone.utc)
    db.add(
        ReconEvent(
            mission_id=mission.mission_id,
            event_type=event_type,
            payload={**payload, "simulated": True},
            simulation_time=stamp,
            simulated=True,
        )
    )


def _transition(mission: ReconMission, state: str):
    try:
        mission.state = transition(mission.state, state)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None
    if state == "LANDED" or state in TERMINAL_STATES:
        mission.completed_at = mission.simulation_time or datetime.now(timezone.utc)


@router.post("/recon/missions/{mission_id}/start", response_model=MissionOut)
def start_mission(db: DB, mission_id: UUID) -> ReconMission:
    mission = db.get(ReconMission, mission_id)
    if mission is None:
        raise HTTPException(404, "Mission not found")
    depot = db.get(ReconDepot, mission.depot_id)
    if depot is None:
        raise HTTPException(409, "Mission depot is no longer configured")
    _transition(mission, "ENROUTE")
    mission.started_at = mission.simulation_time or datetime.now(timezone.utc)
    profile = mission.energy_plan["profile"]
    mission.energy_plan = {
        **mission.energy_plan,
        "battery_remaining_wh": max(
            0.0,
            float(profile["battery_capacity_wh"])
            - float(profile["takeoff_landing_overhead_wh"]),
        ),
    }
    _event(db, mission, "state_change", {"state": mission.state})
    position = to_shape(depot.geom)
    _record_telemetry(db, mission, position.x, position.y, 0, 0)
    db.commit()
    db.refresh(mission)
    return mission


@router.post("/recon/missions/{mission_id}/pause", response_model=MissionOut)
def pause_mission(db: DB, mission_id: UUID) -> ReconMission:
    mission = _mission(db, mission_id)
    if mission.state not in {"ENROUTE", "SWEEPING", "RETURNING"} or mission.paused:
        raise HTTPException(409, "Mission cannot be paused in its current state")
    mission.paused = True
    _event(db, mission, "state_change", {"state": mission.state, "paused": True})
    db.commit()
    db.refresh(mission)
    return mission


@router.post("/recon/missions/{mission_id}/resume", response_model=MissionOut)
def resume_mission(db: DB, mission_id: UUID) -> ReconMission:
    mission = _mission(db, mission_id)
    if not mission.paused:
        raise HTTPException(409, "Mission is not paused")
    mission.paused = False
    _event(db, mission, "state_change", {"state": mission.state, "paused": False})
    db.commit()
    db.refresh(mission)
    return mission


@router.post("/recon/missions/{mission_id}/abort", response_model=MissionOut)
def abort_mission(db: DB, mission_id: UUID) -> ReconMission:
    mission = _mission(db, mission_id)
    _transition(mission, "ABORTED")
    _event(db, mission, "mission_aborted", {"reason": "operator_simulation_control"})
    db.commit()
    db.refresh(mission)
    return mission


class SpeedIn(BaseModel):
    multiplier: float = Field(1, ge=0.25, le=20)


@router.post("/recon/missions/{mission_id}/speed", response_model=MissionOut)
def set_speed(db: DB, mission_id: UUID, body: SpeedIn) -> ReconMission:
    mission = _mission(db, mission_id)
    mission.speed_multiplier = body.multiplier
    _event(db, mission, "simulation_speed_changed", {"multiplier": body.multiplier})
    db.commit()
    db.refresh(mission)
    return mission


def _mission(db: Session, mission_id: UUID) -> ReconMission:
    mission = db.get(ReconMission, mission_id)
    if mission is None:
        raise HTTPException(404, "Mission not found")
    return mission


def _record_telemetry(db, mission, lon, lat, ground_speed, heading):
    profile = mission.energy_plan["profile"]
    battery = mission.energy_plan.get(
        "battery_remaining_wh", profile["battery_capacity_wh"]
    )
    db.add(
        ReconTelemetry(
            mission_id=mission.mission_id,
            simulation_time=mission.simulation_time or datetime.now(timezone.utc),
            geom=from_shape(Point(lon, lat), srid=4326, extended=True),
            altitude_m=80,
            airspeed_kmh=profile["cruise_airspeed_kmh"],
            ground_speed_kmh=max(0, ground_speed),
            heading_deg=heading % 360,
            battery_wh=max(0, battery),
            state=mission.state,
            simulated=True,
        )
    )


@router.post("/recon/missions/{mission_id}/tick", response_model=MissionOut)
def tick_mission(
    db: DB,
    mission_id: UUID,
    seconds: int = Query(60, ge=1, le=3600),
) -> ReconMission:
    mission = _mission(db, mission_id)
    if mission.state not in {"ENROUTE", "SWEEPING", "RETURNING"} or mission.paused:
        raise HTTPException(409, "Mission is not advancing; start or resume it first")
    if mission.simulation_time is None:
        mission.simulation_time = datetime.now(timezone.utc)
    simulation_start = mission.simulation_time
    profile = mission.energy_plan["profile"]
    step = advance_route(
        coordinates=[tuple(point) for point in mission.route["coordinates"]],
        legs=mission.route_legs,
        waypoints=mission.route["waypoints"],
        state=mission.state,
        current_waypoint=mission.current_waypoint,
        leg_progress_seconds=mission.leg_progress_seconds,
        battery_remaining_wh=float(
            mission.energy_plan.get(
                "battery_remaining_wh", profile["battery_capacity_wh"]
            )
        ),
        seconds=seconds,
        speed_multiplier=mission.speed_multiplier,
    )
    mission.state = step.state
    mission.current_waypoint = step.current_waypoint
    mission.leg_progress_seconds = step.leg_progress_seconds
    mission.energy_plan = {
        **mission.energy_plan,
        "battery_remaining_wh": step.battery_remaining_wh,
    }
    mission.simulation_time = simulation_start + timedelta(
        seconds=step.elapsed_simulation_seconds
    )
    for state in step.state_changes:
        _event(db, mission, "state_change", {"state": state})
    if mission.state == "LANDED":
        mission.completed_at = mission.simulation_time
        _event(
            db, mission, "mission_completed", {"battery_wh": step.battery_remaining_wh}
        )
    _record_telemetry(
        db,
        mission,
        step.position[0],
        step.position[1],
        step.ground_speed_kmh,
        step.heading_deg,
    )
    _event(
        db,
        mission,
        "telemetry",
        {
            "position": list(step.position),
            "battery_wh": step.battery_remaining_wh,
            "state": mission.state,
            "waypoint": mission.current_waypoint,
        },
    )
    db.commit()
    db.refresh(mission)
    return mission


@router.get("/recon/missions/{mission_id}/telemetry")
def mission_telemetry(
    db: DB,
    mission_id: UUID,
    since: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=2000),
) -> dict[str, Any]:
    if db.get(ReconMission, mission_id) is None:
        raise HTTPException(404, "Mission not found")
    rows = db.scalars(
        select(ReconTelemetry)
        .where(
            ReconTelemetry.mission_id == mission_id, ReconTelemetry.telemetry_id > since
        )
        .order_by(ReconTelemetry.telemetry_id)
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": row.telemetry_id,
                "simulation_time": row.simulation_time,
                "position": mapping(to_shape(row.geom)),
                "altitude_m": row.altitude_m,
                "airspeed_kmh": row.airspeed_kmh,
                "ground_speed_kmh": row.ground_speed_kmh,
                "heading_deg": row.heading_deg,
                "battery_wh": row.battery_wh,
                "state": row.state,
                "simulated": True,
            }
            for row in rows
        ],
        "next_cursor": rows[-1].telemetry_id if rows else since,
    }


@router.get("/recon/missions/{mission_id}/events")
def mission_events(
    db: DB,
    mission_id: UUID,
    since: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=2000),
) -> dict[str, Any]:
    if db.get(ReconMission, mission_id) is None:
        raise HTTPException(404, "Mission not found")
    rows = db.scalars(
        select(ReconEvent)
        .where(ReconEvent.mission_id == mission_id, ReconEvent.event_id > since)
        .order_by(ReconEvent.event_id)
        .limit(limit)
    ).all()
    return {
        "items": [
            {
                "id": row.event_id,
                "event": row.event_type,
                "data": row.payload,
                "simulation_time": row.simulation_time,
                "simulated": True,
            }
            for row in rows
        ],
        "next_cursor": rows[-1].event_id if rows else since,
    }


@router.get("/recon/missions/{mission_id}/stream")
def mission_stream(
    db: DB,
    mission_id: UUID,
    since: int = Query(0, ge=0),
    last_event_id: Annotated[str | None, Header(alias="Last-Event-ID")] = None,
):
    if db.get(ReconMission, mission_id) is None:
        raise HTTPException(404, "Mission not found")
    try:
        cursor = max(since, int(last_event_id or 0))
    except ValueError:
        raise HTTPException(
            400, "Last-Event-ID must be a non-negative integer"
        ) from None
    rows = db.scalars(
        select(ReconEvent)
        .where(ReconEvent.mission_id == mission_id, ReconEvent.event_id > cursor)
        .order_by(ReconEvent.event_id)
        .limit(500)
    ).all()
    body = "".join(
        f"id: {row.event_id}\nevent: {row.event_type}\ndata: {json.dumps({**row.payload, 'simulated': True}, separators=(',', ':'))}\n\n"
        for row in rows
    )
    if not rows:
        body = ": heartbeat\n\n"
    return StreamingResponse(
        iter((body,)),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
