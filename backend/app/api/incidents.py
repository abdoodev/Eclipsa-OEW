"""Stable frontend incident contract assembled from versioned DBSCAN snapshots."""

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from geoalchemy2.shape import to_shape
from shapely.geometry import MultiPoint, mapping
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.db.models import (
    BurnedAreaEstimate,
    Candidate,
    ClusterAssignment,
    ClusterRun,
    Detection,
    IndustrialHeatSource,
)
from app.ml.features import (
    SCHEMA_VERSION,
    EnvironmentFeatures,
    Geography,
    Member,
    Thermal,
    extract_thermal,
)
from app.schemas import DTO, Page, Point

from .catalog import DB, Paging
from .clusters import find_run

router = APIRouter()


class IncidentQuery(Paging):
    status: Literal["candidate", "watch"] | None = None
    run_id: UUID | None = None


class ClassificationOut(DTO):
    status: Literal["not_trained", "model_output"] = "not_trained"
    label: str | None = None
    probabilities: dict[str, float] | None = None
    model_version: str | None = None


class IncidentFeatures(DTO):
    schema_version: Literal[SCHEMA_VERSION] = SCHEMA_VERSION
    thermal: Thermal
    environment: EnvironmentFeatures
    geography: Geography


class IndustrialSourceContext(DTO):
    source_id: str
    name: str
    source_type: str
    country: str
    distance_km: float


class IndustrialContext(DTO):
    nearest_source: IndustrialSourceContext | None


class AssessmentOut(DTO):
    mode: Literal["prototype"] = "prototype"
    reference_status: Literal[
        "not_evaluated", "reference_match", "no_verified_match"
    ] = "not_evaluated"
    score: float
    score_kind: Literal["rule_based_observation_support_0_100"]
    score_components: dict[str, float]
    explanation: str
    uncertainty: list[str]


class FireEvidenceOut(DTO):
    evidence_score: float
    score_kind: Literal["unvalidated_evidence_heuristic_0_100"] = (
        "unvalidated_evidence_heuristic_0_100"
    )
    tier: Literal["limited", "supporting", "independently_corroborated"]
    confidence_reasons: list[str]
    missing_evidence: list[str]


class CauseOut(DTO):
    status: Literal["insufficient_evidence"] = "insufficient_evidence"
    label: None = None
    reasons: list[str]


class BurnedAreaOut(DTO):
    estimate_version: int | None
    burned_area_ha: float | None
    burned_area_geojson: dict[str, Any] | None
    reason: str | None
    pre_scene: dict[str, Any] | None
    post_scene: dict[str, Any] | None
    resolution_m: float | None
    method_version: str | None
    valid_pixel_coverage: float | None
    quality_flags: list[str]
    provenance: dict[str, Any] | None
    last_updated: datetime | None


class FireEvidenceData(DTO):
    """Always separate fire-existence support from incident cause."""

    evidence: FireEvidenceOut
    cause: CauseOut


class IncidentOut(DTO):
    incident_id: str
    source: str
    run_id: UUID | None
    cluster_id: UUID | None
    status: Literal["candidate", "watch"]
    center: Point
    bbox: tuple[float, float, float, float]
    first_at: datetime
    last_at: datetime
    detection_count: int
    candidate_boundary_geojson: dict[str, Any]
    candidate_boundary_role: Literal["active_fire_observation_extent"] = (
        "active_fire_observation_extent"
    )
    fire_evidence: FireEvidenceData
    burned_area: BurnedAreaOut
    classification: ClassificationOut
    feature_schema_version: Literal[SCHEMA_VERSION] = SCHEMA_VERSION
    features: IncidentFeatures
    industrial_context: IndustrialContext
    assessment: AssessmentOut


def nearest_industrial_source(db: Session, lon: float, lat: float):
    model = IndustrialHeatSource
    point = func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326)
    distance = func.ST_DistanceSphere(model.geom, point)
    row = db.execute(
        select(
            model.source_id,
            model.name,
            model.source_type,
            model.country,
            distance.label("distance_m"),
        )
        .order_by(model.geom.op("<->")(point))
        .limit(1)
    ).first()
    if row is None:
        return None, None
    distance_km = float(row.distance_m) / 1000
    return (
        IndustrialSourceContext(
            source_id=row.source_id,
            name=row.name,
            source_type=row.source_type,
            country=row.country,
            distance_km=distance_km,
        ),
        distance_km,
    )


def assessment(thermal: Thermal) -> AssessmentOut:
    components = {
        "detections": 40 * min(thermal.detection_count / 25, 1),
        "observation_times": 30 * min(thermal.unique_observation_times / 4, 1),
        "observed_duration": 30 * min(thermal.duration_hours, 1),
    }
    return AssessmentOut(
        score=round(sum(components.values()), 2),
        score_kind="rule_based_observation_support_0_100",
        score_components=components,
        explanation=(
            "Observation support adds up to 40 points for 25 detections, "
            "30 points for four distinct acquisition times, and 30 points "
            "for an observed span of one hour. Contributions are capped. "
            "This prototype score is not a validated ML probability."
        ),
        uncertainty=[
            "An incident cause has not been independently verified.",
            "Satellite sampling is intermittent; observations may share an incident.",
            "Observed extent describes detections, not future spread or impact.",
            "Industrial proximity is contextual evidence, not proof of cause.",
        ],
    )


def fire_evidence(
    thermal: Thermal, *, status: str, burned_area_ha: float | None
) -> FireEvidenceOut:
    """Transparent support score; weights are unvalidated and never change status."""
    coherence = (20.0 if status == "candidate" else 0.0) + 20.0 * min(
        thermal.unique_observation_times / 3, 1
    )
    sensor = (
        20.0 * (thermal.confidence_high_fraction or 0.0)
        if thermal.categorical_confidence_count
        else 0.0
    )
    imagery = 20.0 if burned_area_ha is not None else 0.0
    components = {
        "spatial_temporal_coherence": coherence,
        "native_categorical_sensor_confidence": sensor,
        "burned_vegetation_imagery_consistency": imagery,
        "independent_agency_evidence": 0.0,
    }
    score = round(sum(components.values()), 1)
    reasons = []
    if status == "candidate":
        reasons.append(
            "Detections were grouped by the existing spatial-temporal clustering run."
        )
    if thermal.unique_observation_times > 1:
        reasons.append(
            f"The cluster has {thermal.unique_observation_times} distinct acquisition times."
        )
    if thermal.categorical_confidence_count:
        reasons.append(
            "Native categorical sensor-confidence labels are present; the score uses only the high-label fraction."
        )
    if burned_area_ha is not None:
        reasons.append(
            "A screened pre/post image change estimate is available for this candidate."
        )
    missing = [
        "Independent agency evidence is not linked to this live candidate.",
        "Cause-specific evidence is unavailable; cause remains insufficient_evidence.",
        "This heuristic has not been calibrated or validated as a probability.",
    ]
    if not thermal.categorical_confidence_count:
        missing.append(
            "Native categorical sensor confidence is unavailable or not comparable."
        )
    if burned_area_ha is None:
        missing.append(
            "No usable burned-area image estimate is available for this candidate."
        )
    tier = "limited" if score < 35 else "supporting"
    return FireEvidenceOut(
        evidence_score=score,
        tier=tier,
        confidence_reasons=reasons,
        missing_evidence=missing,
    )


def latest_burned_area(db: Session, run_id: UUID, cluster_ids: list[UUID]):
    if not cluster_ids:
        return {}
    rows = db.scalars(
        select(BurnedAreaEstimate)
        .where(
            BurnedAreaEstimate.run_id == run_id,
            BurnedAreaEstimate.cluster_id.in_(cluster_ids),
        )
        .order_by(BurnedAreaEstimate.version.desc())
    ).all()
    result = {}
    for row in rows:
        result.setdefault(row.cluster_id, row)
    return result


def burned_area_dto(row: BurnedAreaEstimate | None) -> BurnedAreaOut:
    if row is None:
        return BurnedAreaOut(
            burned_area_ha=None,
            estimate_version=None,
            burned_area_geojson=None,
            reason="imagery_not_processed",
            pre_scene=None,
            post_scene=None,
            resolution_m=None,
            method_version=None,
            valid_pixel_coverage=None,
            quality_flags=[],
            provenance=None,
            last_updated=None,
        )
    geometry = mapping(to_shape(row.burned_area_geom)) if row.burned_area_geom else None
    return BurnedAreaOut(
        burned_area_ha=row.burned_area_ha,
        estimate_version=row.version,
        burned_area_geojson=geometry,
        reason=row.reason,
        pre_scene=row.pre_scene,
        post_scene=row.post_scene,
        resolution_m=row.resolution_m,
        method_version=row.method_version,
        valid_pixel_coverage=row.valid_pixel_coverage,
        quality_flags=row.quality_flags,
        provenance=row.provenance,
        last_updated=row.processed_at,
    )


def incident_rows(db: Session, run: ClusterRun):
    candidates = db.scalars(
        select(Candidate).where(Candidate.run_id == run.run_id)
    ).all()
    noise = db.execute(
        select(
            Detection.detection_id,
            Detection.geom,
            Detection.acq_time,
        )
        .join(ClusterAssignment, ClusterAssignment.detection_fk == Detection.id)
        .where(
            ClusterAssignment.run_id == run.run_id,
            ClusterAssignment.role == "noise",
        )
    ).all()
    items = [
        {
            "status": "candidate",
            "incident_id": f"cluster:{row.cluster_id}",
            "cluster_id": row.cluster_id,
            "geom": row.geom,
            "bbox": row.bbox,
            "detection_count": row.detection_count,
            "first_at": row.first_at,
            "last_at": row.last_at,
        }
        for row in candidates
    ]
    items.extend(
        {
            "status": "watch",
            "incident_id": f"watch:{run.source}:{row.detection_id}",
            "detection_id": row.detection_id,
            "cluster_id": None,
            "geom": row.geom,
            "bbox": None,
            "detection_count": 1,
            "first_at": row.acq_time,
            "last_at": row.acq_time,
        }
        for row in noise
    )
    items.sort(key=lambda row: (row["first_at"], row["status"], row["incident_id"]))
    return items


def incident_members(db: Session, run_id, source, cluster_ids, watch_ids):
    if not cluster_ids and not watch_ids:
        return {}, {}
    d, a = Detection, ClusterAssignment
    selection = select(
        a.cluster_id,
        d.detection_id,
        d.id,
        func.ST_X(d.geom),
        func.ST_Y(d.geom),
        d.acq_time,
        d.frp_mw,
        d.confidence_numeric,
        d.confidence_label,
        d.daynight,
        d.satellite,
    ).join(a, a.detection_fk == d.id)
    clauses = [a.run_id == run_id, d.source == source]
    matching = []
    if cluster_ids:
        matching.append(a.cluster_id.in_(cluster_ids))
    if watch_ids:
        matching.append(and_(a.role == "noise", d.detection_id.in_(watch_ids)))
    selection = selection.where(*clauses, or_(*matching))
    clusters, watches = {}, {}
    for row in db.execute(selection):
        member = Member(row[2], row[1], *row[3:])
        if row[0] is not None:
            clusters.setdefault(row[0], []).append(member)
        else:
            watches[row[1]] = [member]
    return clusters, watches


@router.get("/incidents", response_model=Page[IncidentOut])
def incidents(db: DB, q: Annotated[IncidentQuery, Query()]):
    """Unified candidate/watch feed from the selected immutable DBSCAN snapshot.

    DBSCAN core/border groups are candidates. Every valid DBSCAN noise point is
    returned as a one-detection watch incident rather than being discarded.
    """
    run = find_run(db, q.run_id, q.source)
    rows = incident_rows(db, run)
    if q.status:
        rows = [row for row in rows if row["status"] == q.status]
    total = len(rows)
    selected = rows[q.offset : q.offset + q.limit]
    cluster_ids = [row["cluster_id"] for row in selected if row["cluster_id"]]
    watch_ids = [row["detection_id"] for row in selected if row.get("detection_id")]
    grouped, watches = incident_members(
        db, run.run_id, run.source, cluster_ids, watch_ids
    )
    output = []
    estimates = latest_burned_area(db, run.run_id, cluster_ids)
    for row in selected:
        geom = to_shape(row["geom"])
        lon, lat = geom.x, geom.y
        members = (
            grouped[row["cluster_id"]]
            if row["cluster_id"]
            else watches[row["detection_id"]]
        )
        thermal = extract_thermal(members)
        nearest, distance = nearest_industrial_source(db, lon, lat)
        env = EnvironmentFeatures()
        geography = Geography(nearest_industrial_site_km=distance)
        features = IncidentFeatures(
            thermal=thermal,
            environment=env,
            geography=geography,
        )
        box = row["bbox"] or [lon, lat, lon, lat]
        observation_extent = MultiPoint(
            [(member.lon, member.lat) for member in members]
        )
        burned = burned_area_dto(estimates.get(row["cluster_id"]))
        output.append(
            IncidentOut(
                incident_id=row["incident_id"],
                source=run.source,
                run_id=run.run_id,
                cluster_id=row["cluster_id"],
                status=row["status"],
                center=Point(type="Point", coordinates=(lon, lat)),
                bbox=tuple(box),
                first_at=row["first_at"],
                last_at=row["last_at"],
                detection_count=row["detection_count"],
                candidate_boundary_geojson=mapping(observation_extent.convex_hull),
                fire_evidence=FireEvidenceData(
                    evidence=fire_evidence(
                        thermal,
                        status=row["status"],
                        burned_area_ha=burned.burned_area_ha,
                    ),
                    cause=CauseOut(
                        reasons=[
                            "Thermal detections and vegetation-change screening do not establish fire cause.",
                            "Industrial-source proximity, if present, is contextual and is not cause evidence.",
                        ]
                    ),
                ),
                burned_area=burned,
                classification=ClassificationOut(),
                features=features,
                industrial_context=IndustrialContext(nearest_source=nearest),
                assessment=assessment(thermal),
            )
        )
    return Page[IncidentOut](items=output, limit=q.limit, offset=q.offset, total=total)
