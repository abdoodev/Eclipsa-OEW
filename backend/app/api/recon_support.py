"""Versioned recon settings, isolated scenario inputs and ground-support screens."""

from datetime import timedelta
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from geoalchemy2.shape import from_shape, to_shape
from pydantic import BaseModel, ConfigDict, Field
from shapely.geometry import Point, mapping, shape
from sqlalchemy import select

from app.api import recon
from app.api.catalog import DB
from app.api.operations import admin
from app.core.config import settings
from app.db.models import ReconDepot, ReconMission, ReconProfile
from app.recon.scenario import demo_enabled

router = APIRouter()
REPLAY = Path(__file__).resolve().parents[1] / "imagery/replay_data"


@router.get("/demo/soberanes")
def soberanes():
    return FileResponse(REPLAY / "soberanes.json", media_type="application/json")


@router.get("/demo/soberanes/evaluation")
def evaluation():
    return FileResponse(REPLAY / "evaluation.json", media_type="application/json")


class Create(BaseModel):
    assessment_id: UUID


@router.post("/recon/missions", response_model=recon.MissionOut, status_code=201)
def create(db: DB, body: Create):
    return recon.create_mission(db, body.assessment_id)


@router.get("/incidents/{cluster_id}/ground-support")
def ground_support(db: DB, cluster_id: UUID, run_id: UUID | None = None):
    result = recon.incident_spread(db, cluster_id, run_id)
    from datetime import datetime

    stamp = datetime.fromisoformat(result.wind["observed_at"])
    travel = settings().crew_travel_minutes
    threats = []
    for item in result.threats:
        if not (item["intersects_now"] or any(item["intersects_by_horizon"].values())):
            continue
        eti = item["eti_hours"]
        threats.append(
            {
                **item,
                "latest_start": stamp + timedelta(hours=eti, minutes=-travel)
                if eti is not None and travel is not None
                else None,
                "latest_start_reason": "crew_travel_time_unavailable"
                if travel is None
                else "eti_unavailable"
                if eti is None
                else None,
            }
        )
    hull = shape(result.horizons[-1]["geometry"])
    center = hull.centroid
    _, _, radius = recon.WGS84.inv(center.x, center.y, hull.bounds[2], hull.bounds[3])
    x, y, _ = recon.WGS84.fwd(
        center.x, center.y, result.wind["wind_from_deg"], radius + 1000
    )
    staging = Point(x, y)
    return {
        "role": "modeled decision support",
        "wind": result.wind,
        "threats": threats,
        "staging_candidate": mapping(staging)
        if threats and not hull.covers(staging)
        else None,
        "limitation": "Geometric screening only. Road access, terrain and local conditions require independent assessment.",
    }


class DepotIn(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    depot_id: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=180)
    longitude: float = Field(ge=-180, le=180)
    latitude: float = Field(ge=-90, le=90)
    max_sustained_wind_kmh: float = Field(ge=0, le=200)
    max_gust_kmh: float = Field(ge=0, le=250)
    active: bool = True
    version: int = Field(ge=0)


@router.get("/recon/depots")
def depots(db: DB):
    profile, _ = recon._profile(db)
    return {
        "items": [
            {
                "depot_id": d.depot_id,
                "name": d.name,
                "geometry": mapping(to_shape(d.geom)),
                "version": d.version,
                "synthetic": d.synthetic,
                "simulated": True,
                "active": d.active,
                "max_sustained_wind_kmh": d.max_sustained_wind_kmh,
                "max_gust_kmh": d.max_gust_kmh,
                "max_safe_wind_kmh": d.max_sustained_wind_kmh,
                "uav_model": "Simulated profile",
                "cruise_airspeed_kmh": profile["cruise_airspeed_kmh"],
                "sensor_swath_m": profile["sensor_swath_m"],
                "max_battery_min": 60
                * profile["battery_capacity_wh"]
                / profile["cruise_power_w"],
                "mandatory_rtb_reserve_pct": 100 * profile["rtb_reserve_pct"],
            }
            for d in db.scalars(select(ReconDepot).order_by(ReconDepot.depot_id))
        ]
    }


@router.put("/recon/depots", dependencies=[Depends(admin)])
def configure_depot(db: DB, body: DepotIn):
    row = db.get(ReconDepot, body.depot_id, with_for_update=True)
    if (row.version if row else 0) != body.version:
        raise HTTPException(409, "Depot version changed")
    if row is None:
        row = ReconDepot(depot_id=body.depot_id, synthetic=demo_enabled())
        db.add(row)
    row.geom = from_shape(Point(body.longitude, body.latitude), srid=4326)
    row.name, row.active = body.name, body.active
    row.max_gust_kmh, row.max_sustained_wind_kmh = (
        body.max_gust_kmh,
        body.max_sustained_wind_kmh,
    )
    row.version = body.version + 1
    for mission in db.scalars(
        select(ReconMission)
        .where(
            ReconMission.depot_id == row.depot_id,
            ReconMission.state.in_(recon.ACTIVE_STATES),
        )
        .with_for_update()
    ):
        recon.apply_revision(
            db, mission, row, mission.energy_plan["wind"], "depot_configuration_changed"
        )
    db.commit()
    return {"depot_id": row.depot_id, "version": row.version, "simulated": True}


class ProfileIn(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    version: int = Field(ge=1)
    cruise_airspeed_kmh: float = Field(gt=0, le=150)
    battery_capacity_wh: float = Field(gt=0, le=5000)
    cruise_power_w: float = Field(gt=0, le=5000)
    sensor_swath_m: float = Field(ge=50, le=3000)
    rtb_reserve_pct: float = Field(gt=0, lt=1)
    return_safety_factor: float = Field(ge=1, le=3)
    minimum_ground_speed_kmh: float = Field(gt=0, le=100)
    lane_overlap: float = Field(ge=0, le=0.85)
    takeoff_landing_overhead_wh: float = Field(ge=0)
    max_coverage_area_km2: float = Field(gt=0, le=100)
    arrival_safety_margin_min: float = Field(ge=0, le=180)


@router.get("/recon/profile")
def get_profile(db: DB):
    config, version = recon._profile(db)
    return {"config": config, "version": version, "simulated": True}


@router.put("/recon/profile", dependencies=[Depends(admin)])
def put_profile(db: DB, body: ProfileIn):
    row = db.get(ReconProfile, "default-sim-v1", with_for_update=True)
    if row.version != body.version:
        raise HTTPException(409, "Profile version changed")
    row.config = {**row.config, **body.model_dump(exclude={"version"})}
    row.version += 1
    db.commit()
    return get_profile(db)


class ScenarioInput(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    kind: Literal["wind", "detection", "depot_limit", "geofence"]
    wind_speed_kmh: float | None = Field(None, ge=0, le=250)
    wind_from_deg: float | None = Field(None, ge=0, le=360)
    gust_kmh: float | None = Field(None, ge=0, le=300)
    longitude: float | None = Field(None, ge=-180, le=180)
    latitude: float | None = Field(None, ge=-90, le=90)
    sustained_limit_kmh: float | None = Field(None, ge=0, le=200)


@router.post("/recon/missions/{mission_id}/demo-input", response_model=recon.MissionOut)
def inject(db: DB, mission_id: UUID, body: ScenarioInput):
    if not demo_enabled():
        raise HTTPException(403, "Synthetic inputs require the isolated scenario")
    mission = recon._mission(db, mission_id)
    if (
        not mission.energy_plan.get("demo_injection")
        or mission.state not in recon.ACTIVE_STATES
    ):
        raise HTTPException(409, "This mission cannot accept synthetic inputs")
    signature = body.model_dump(exclude_none=True)
    if mission.energy_plan.get("last_input") == signature:
        return recon.MissionOut.from_row(mission)
    wind = dict(mission.energy_plan["wind"])
    depot = db.get(ReconDepot, mission.depot_id)
    extent = shape(mission.energy_plan["extent"])
    if body.kind == "wind":
        if None in (body.wind_speed_kmh, body.wind_from_deg, body.gust_kmh):
            raise HTTPException(422, "Wind requires speed, direction and gust")
        wind.update(
            wind_speed_kmh=body.wind_speed_kmh,
            wind_from_deg=body.wind_from_deg,
            wind_to_deg=(body.wind_from_deg + 180) % 360,
            gust_kmh=body.gust_kmh,
            synthetic=True,
        )
    elif body.kind == "depot_limit":
        if body.sustained_limit_kmh is None:
            raise HTTPException(422, "Supply sustained_limit_kmh")
        depot.max_sustained_wind_kmh = body.sustained_limit_kmh
        depot.version += 1
    else:
        if body.longitude is None or body.latitude is None:
            raise HTTPException(422, "Supply a synthetic point")
        point = Point(body.longitude, body.latitude)
        if extent.centroid.distance(point) > 0.05:
            raise HTTPException(422, "Point outside the isolated scenario")
        if body.kind == "detection":
            extent = extent.union(point).convex_hull
            mission.energy_plan = {
                **mission.energy_plan,
                "members": [
                    *mission.energy_plan.get("members", []),
                    {
                        "id": f"synthetic:{point.x}:{point.y}",
                        "lon": point.x,
                        "lat": point.y,
                    },
                ],
            }
        else:
            mission.energy_plan = {
                **mission.energy_plan,
                "scenario_geofence": mapping(point),
            }
    signature = body.model_dump(exclude_none=True)
    if mission.energy_plan.get("last_input") != signature:
        mission.energy_plan = {**mission.energy_plan, "last_input": signature}
        recon.apply_revision(
            db, mission, depot, wind, "synthetic_" + body.kind, mapping(extent)
        )
    db.commit()
    return recon.MissionOut.from_row(mission)
