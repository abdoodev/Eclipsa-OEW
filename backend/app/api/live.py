import sqlite3
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from shapely.geometry import Point as ShapePoint
from shapely.geometry import box, mapping

from app.api.incidents import (
    AssessmentOut,
    CauseOut,
    ClassificationOut,
    FireEvidenceData,
    IncidentFeatures,
    IncidentOut,
    IndustrialContext,
    burned_area_dto,
    fire_evidence,
)
from app.core.config import settings
from app.ml.features import EnvironmentFeatures, Geography, Thermal
from app.ml.live.store import updates
from app.schemas import Point

router = APIRouter()


class LiveAlertOut(BaseModel):
    model_config = ConfigDict(extra="allow")
    seq: int
    incident: IncidentOut | None


class LiveAlertsOut(BaseModel):
    items: list[LiveAlertOut]
    next_cursor: int


def common_incident(item):
    """Project a live alert into the same incident schema used by batch DBSCAN."""
    if item.get("stage") == "merged":
        return None
    values = item["features"]
    thermal = Thermal.model_validate({key: values[key] for key in Thermal.model_fields})
    environment = EnvironmentFeatures.model_validate(
        {key: values.get(key) for key in EnvironmentFeatures.model_fields}
    )
    geography = Geography()
    center = Point(
        type="Point",
        coordinates=(thermal.centroid_lon, thermal.centroid_lat),
    )
    prototype = item.get("prototype", {})
    ref_status = {
        "reference match": "reference_match",
        "no verified match": "no_verified_match",
    }.get(prototype.get("reference_status"), "not_evaluated")
    status = item.get("status", "candidate")
    probabilities = item.get("probabilities")
    bbox = item.get("bbox", [center.coordinates[0], center.coordinates[1]] * 2)
    west, south, east, north = bbox
    observation_extent = (
        box(west, south, east, north)
        if west < east and south < north
        else ShapePoint(center.coordinates)
    )
    burned_area = burned_area_dto(None)
    return IncidentOut(
        incident_id=f"live:{item['cluster_id']}",
        source="live.satellite",
        run_id=None,
        cluster_id=UUID(item["cluster_id"]),
        status=status,
        center=center,
        bbox=tuple(bbox),
        first_at=item.get("first_at", item["observation_time"]),
        last_at=item.get("last_at", item["observation_time"]),
        detection_count=thermal.detection_count,
        candidate_boundary_geojson=mapping(observation_extent),
        fire_evidence=FireEvidenceData(
            evidence=fire_evidence(
                thermal, status=status, burned_area_ha=burned_area.burned_area_ha
            ),
            cause=CauseOut(
                reasons=[
                    "The live alert contains active-fire observations only.",
                    "Cause evidence has not been independently linked.",
                ]
            ),
        ),
        burned_area=burned_area,
        classification=ClassificationOut(
            status="model_output" if probabilities is not None else "not_trained",
            probabilities=probabilities,
            model_version=item.get("model_version"),
        ),
        features=IncidentFeatures(
            thermal=thermal,
            environment=environment,
            geography=geography,
        ),
        industrial_context=IndustrialContext(nearest_source=None),
        assessment=AssessmentOut(
            reference_status=ref_status,
            score=prototype.get("score", 0),
            score_kind="rule_based_observation_support_0_100",
            score_components=prototype.get("score_components", {}),
            explanation=prototype.get(
                "explanation", "Prototype assessment is unavailable."
            ),
            uncertainty=prototype.get("uncertainty", []),
        ),
    )


@router.get("/live/alerts", response_model=LiveAlertsOut)
def live_alerts(after: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=500)):
    try:
        items = updates(settings().report_dir / "live" / "state.sqlite", after, limit)
    except sqlite3.OperationalError:
        raise HTTPException(503, "Live alert store temporarily unavailable") from None
    return dict(
        items=[dict(**item, incident=common_incident(item)) for item in items],
        next_cursor=items[-1]["seq"] if items else after,
    )
