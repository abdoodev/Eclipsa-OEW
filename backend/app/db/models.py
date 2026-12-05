from datetime import datetime
from uuid import UUID, uuid4

from geoalchemy2 import Geometry
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, relationship
from sqlalchemy.orm import mapped_column as col


class Base(DeclarativeBase):
    type_annotation_map = {datetime: DateTime(timezone=True), dict: JSONB, list: JSONB}


class Run(Base):
    __tablename__ = "ingestion_runs"
    run_id: Mapped[UUID] = col(primary_key=True, default=uuid4)
    source_name: Mapped[str]
    source_type: Mapped[str]
    source_file: Mapped[str]
    started_at: Mapped[datetime] = col(server_default=func.now(), index=True)
    completed_at: Mapped[datetime | None]
    status: Mapped[str] = col(default="running")
    total_records: Mapped[int] = col(default=0)
    accepted_records: Mapped[int] = col(default=0)
    rejected_records: Mapped[int] = col(default=0)
    duplicate_records: Mapped[int] = col(default=0)
    warning_count: Mapped[int] = col(default=0)
    error_count: Mapped[int] = col(default=0)
    summary: Mapped[dict] = col(default=dict)


class Raw(Base):
    __tablename__ = "raw_source_records"
    __table_args__ = (UniqueConstraint("run_id", "position"),)
    id: Mapped[UUID] = col(primary_key=True)
    run_id: Mapped[UUID] = col(ForeignKey("ingestion_runs.run_id"))
    position: Mapped[int]
    kind: Mapped[str]
    payload: Mapped[dict] = col(JSONB(none_as_null=False))
    outcome: Mapped[str]
    issues: Mapped[list]


class Provenance:
    id: Mapped[int] = col(primary_key=True)
    raw_id: Mapped[UUID] = col(ForeignKey("raw_source_records.id"), index=True)
    created_at: Mapped[datetime] = col(server_default=func.now())


class Entity(Provenance):
    source: Mapped[str]


def spatial(kind):
    return col(Geometry(kind, srid=4326), nullable=False)


class Detection(Entity, Base):
    __tablename__ = "thermal_detections"
    __table_args__ = (
        UniqueConstraint("source", "detection_id"),
        CheckConstraint("frp_mw >= 0"),
        CheckConstraint("confidence_numeric IS NULL OR confidence_label IS NULL"),
    )
    detection_id: Mapped[str] = col(index=True)
    geom = spatial("POINT")
    acq_time: Mapped[datetime] = col(index=True)
    frp_mw: Mapped[float | None]
    confidence_numeric: Mapped[float | None]
    confidence_label: Mapped[str | None]
    satellite: Mapped[str | None]
    daynight: Mapped[str | None]


class Event(Entity, Base):
    __tablename__ = "natural_events"
    __table_args__ = (
        UniqueConstraint("source", "event_id"),
        Index("ix_category", "categories", postgresql_using="gin"),
    )
    event_id: Mapped[str] = col(index=True)
    title: Mapped[str]
    categories: Mapped[list]
    observations: Mapped[list["Observation"]] = relationship(
        order_by="Observation.observed_at, Observation.id"
    )


class Observation(Provenance, Base):
    __tablename__ = "event_geometries"
    __table_args__ = (
        UniqueConstraint("event_fk", "fingerprint"),
        CheckConstraint(
            "GeometryType(geom) IN ('POINT','POLYGON') AND ST_IsValid(geom)"
        ),
    )
    event_fk: Mapped[int] = col(ForeignKey("natural_events.id"))
    observed_at: Mapped[datetime] = col(index=True)
    fingerprint: Mapped[str]
    geom = spatial("GEOMETRY")


class Environment(Entity, Base):
    __tablename__ = "environmental_observations"
    __table_args__ = (
        UniqueConstraint("source", "grid_id", "timestamp"),
        Index("ix_grid_time", "grid_id", "timestamp"),
    )
    grid_id: Mapped[str]
    timestamp: Mapped[datetime] = col(index=True)
    geom = spatial("POINT")
    wind_speed_kmh: Mapped[float]
    wind_bearing_deg: Mapped[float]
    terrain_slope_deg: Mapped[float]
    fuel_dryness_index: Mapped[float]


class Zone(Entity, Base):
    __tablename__ = "protected_geofences"
    __table_args__ = (
        UniqueConstraint("source", "zone_id"),
        CheckConstraint("ST_IsValid(geom)"),
    )
    zone_id: Mapped[str]
    name: Mapped[str]
    category: Mapped[str]
    priority: Mapped[str]
    geom = spatial("POLYGON")


class Depot(Entity, Base):
    __tablename__ = "uav_depots"
    __table_args__ = (UniqueConstraint("source", "depot_id"),)
    depot_id: Mapped[str]
    name: Mapped[str]
    geom = spatial("POINT")
    uav_model: Mapped[str]
    max_battery_min: Mapped[float]
    cruise_airspeed_kmh: Mapped[float]
    sensor_swath_m: Mapped[float]
    max_safe_wind_kmh: Mapped[float]
    mandatory_rtb_reserve_pct: Mapped[float]


class IndustrialHeatSource(Entity, Base):
    """Known persistent industrial thermal emitters, separate from detections."""

    __tablename__ = "industrial_heat_sources"
    __table_args__ = (
        UniqueConstraint("source", "source_id"),
        Index(
            "ix_industrial_heat_sources_years",
            "active_years",
            postgresql_using="gin",
        ),
    )
    source_id: Mapped[str] = col(index=True)
    name: Mapped[str]
    source_type: Mapped[str]
    country: Mapped[str]
    geom = spatial("POINT")
    active_years: Mapped[list]
    annual_data: Mapped[dict]
    source_url: Mapped[str]
    release: Mapped[str]
    attribution: Mapped[str]


class ClusterRun(Base):
    """Immutable result for one source, parameter set and normalized input snapshot."""

    __tablename__ = "cluster_runs"
    __table_args__ = (Index("ix_cluster_source_created", "source", "created_at"),)
    run_id: Mapped[UUID] = col(primary_key=True)
    source: Mapped[str]
    algorithm: Mapped[str]
    parameters: Mapped[dict]
    created_at: Mapped[datetime] = col(server_default=func.now())
    summary: Mapped[dict]


class Candidate(Base):
    __tablename__ = "candidate_clusters"
    __table_args__ = (CheckConstraint("detection_count > 0 AND last_at >= first_at"),)
    run_id: Mapped[UUID] = col(ForeignKey("cluster_runs.run_id"), primary_key=True)
    cluster_id: Mapped[UUID] = col(primary_key=True)
    geom = spatial("POINT")
    bbox: Mapped[list]
    detection_count: Mapped[int]
    first_at: Mapped[datetime]
    last_at: Mapped[datetime]
    duration_seconds: Mapped[float]
    frp_count: Mapped[int]
    mean_frp_mw: Mapped[float | None]
    max_frp_mw: Mapped[float | None]


class BurnedAreaEstimate(Base):
    """Append-only image-derived estimate versions for an incident candidate."""

    __tablename__ = "burned_area_estimates"
    __table_args__ = (
        UniqueConstraint("run_id", "cluster_id", "input_fingerprint"),
        UniqueConstraint("run_id", "cluster_id", "version"),
        ForeignKeyConstraint(
            ["run_id", "cluster_id"],
            ["candidate_clusters.run_id", "candidate_clusters.cluster_id"],
        ),
        Index("ix_burned_area_latest", "run_id", "cluster_id", "processed_at"),
        CheckConstraint("burned_area_ha IS NULL OR burned_area_ha >= 0"),
        CheckConstraint("version > 0"),
        CheckConstraint(
            "valid_pixel_coverage IS NULL OR (valid_pixel_coverage >= 0 AND valid_pixel_coverage <= 1)"
        ),
    )
    estimate_id: Mapped[UUID] = col(primary_key=True, default=uuid4)
    run_id: Mapped[UUID]
    cluster_id: Mapped[UUID]
    input_fingerprint: Mapped[str]
    version: Mapped[int]
    processed_at: Mapped[datetime] = col(server_default=func.now())
    method_version: Mapped[str]
    burned_area_ha: Mapped[float | None]
    burned_area_geom = col(Geometry("GEOMETRY", srid=4326), nullable=True)
    reason: Mapped[str | None]
    pre_scene: Mapped[dict | None]
    post_scene: Mapped[dict | None]
    resolution_m: Mapped[float | None]
    valid_pixel_coverage: Mapped[float | None]
    quality_flags: Mapped[list]
    provenance: Mapped[dict]


class ClusterAssignment(Base):
    __tablename__ = "cluster_assignments"
    __table_args__ = (
        ForeignKeyConstraint(
            ["run_id", "cluster_id"],
            ["candidate_clusters.run_id", "candidate_clusters.cluster_id"],
        ),
        Index("ix_assignment_cluster", "run_id", "cluster_id"),
        CheckConstraint(
            "(role IN ('core','border') AND cluster_id IS NOT NULL) OR (role IN ('noise','skipped') AND cluster_id IS NULL)"
        ),
    )
    run_id: Mapped[UUID] = col(ForeignKey("cluster_runs.run_id"), primary_key=True)
    detection_fk: Mapped[int] = col(
        ForeignKey("thermal_detections.id"), primary_key=True
    )
    cluster_id: Mapped[UUID | None]
    role: Mapped[str]
    reason: Mapped[str | None]


class ReconDepot(Base):
    """Operational recon depot; demo rows are explicitly synthetic."""

    __tablename__ = "recon_depots"
    __table_args__ = (
        CheckConstraint("max_sustained_wind_kmh >= 0"),
        CheckConstraint("max_gust_kmh >= 0"),
        CheckConstraint("version > 0"),
        CheckConstraint("ST_IsValid(geom)"),
    )
    depot_id: Mapped[str] = col(primary_key=True)
    name: Mapped[str]
    geom = col(Geometry("POINT", srid=4326), nullable=False)
    max_sustained_wind_kmh: Mapped[float] = col(default=35)
    max_gust_kmh: Mapped[float] = col(default=45)
    active: Mapped[bool] = col(default=True)
    synthetic: Mapped[bool] = col(default=False)
    version: Mapped[int] = col(default=1)
    created_at: Mapped[datetime] = col(server_default=func.now())
    updated_at: Mapped[datetime] = col(server_default=func.now(), onupdate=func.now())


class ReconProfile(Base):
    __tablename__ = "recon_profiles"
    __table_args__ = (CheckConstraint("version > 0"),)
    profile_id: Mapped[str] = col(primary_key=True)
    version: Mapped[int] = col(default=1)
    config: Mapped[dict]
    updated_at: Mapped[datetime] = col(server_default=func.now(), onupdate=func.now())


class ReconAssessment(Base):
    __tablename__ = "recon_assessments"
    __table_args__ = (
        ForeignKeyConstraint(
            ["run_id", "cluster_id"],
            ["candidate_clusters.run_id", "candidate_clusters.cluster_id"],
        ),
        Index("ix_recon_assessment_incident", "run_id", "cluster_id", "created_at"),
        CheckConstraint("decision IN ('GO','GO_REDUCED','HOLD','NO_GO')"),
        CheckConstraint("priority_score BETWEEN 0 AND 1"),
    )
    assessment_id: Mapped[UUID] = col(primary_key=True, default=uuid4)
    run_id: Mapped[UUID]
    cluster_id: Mapped[UUID]
    decision: Mapped[str]
    reasons: Mapped[list]
    priority_score: Mapped[float]
    mission_type: Mapped[str | None]
    input_snapshot: Mapped[dict]
    created_at: Mapped[datetime] = col(server_default=func.now())


class ReconMission(Base):
    __tablename__ = "recon_missions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["run_id", "cluster_id"],
            ["candidate_clusters.run_id", "candidate_clusters.cluster_id"],
        ),
        Index(
            "uq_recon_one_active_mission_per_incident",
            "cluster_id",
            unique=True,
            postgresql_where=(
                # Keep terminal missions as history; only one live simulation.
                text("state IN ('PLANNED','ENROUTE','SWEEPING','RETURNING','HOLDING')")
            ),
        ),
        CheckConstraint("simulated = true"),
        CheckConstraint(
            "state IN ('PLANNED','ENROUTE','SWEEPING','RETURNING','LANDED','HOLDING','GROUNDED','ABORTED','EMERGENCY_LANDING')"
        ),
        CheckConstraint("mission_type IN ('VERIFY','FRONT_TRACKING')"),
        CheckConstraint("coverage_pct BETWEEN 0 AND 100"),
        CheckConstraint("current_waypoint >= 0"),
        CheckConstraint("leg_progress_seconds >= 0"),
        CheckConstraint("speed_multiplier BETWEEN 0.25 AND 20"),
        Index("ix_recon_mission_state", "state", "created_at"),
    )
    mission_id: Mapped[UUID] = col(primary_key=True, default=uuid4)
    run_id: Mapped[UUID]
    cluster_id: Mapped[UUID]
    depot_id: Mapped[str] = col(ForeignKey("recon_depots.depot_id"))
    state: Mapped[str] = col(default="PLANNED")
    mission_type: Mapped[str]
    route: Mapped[dict]
    route_legs: Mapped[list]
    coverage_pct: Mapped[float]
    energy_plan: Mapped[dict]
    simulated: Mapped[bool] = col(default=True)
    synthetic_input: Mapped[bool] = col(default=False)
    simulation_time: Mapped[datetime | None]
    current_waypoint: Mapped[int] = col(default=0)
    leg_progress_seconds: Mapped[float] = col(default=0)
    paused: Mapped[bool] = col(default=False)
    speed_multiplier: Mapped[float] = col(default=1)
    created_at: Mapped[datetime] = col(server_default=func.now())
    started_at: Mapped[datetime | None]
    completed_at: Mapped[datetime | None]


class ReconEvent(Base):
    __tablename__ = "recon_events"
    __table_args__ = (CheckConstraint("simulated = true"),)
    event_id: Mapped[int] = col(BigInteger, primary_key=True, autoincrement=True)
    mission_id: Mapped[UUID] = col(ForeignKey("recon_missions.mission_id"), index=True)
    event_type: Mapped[str]
    payload: Mapped[dict]
    simulation_time: Mapped[datetime]
    simulated: Mapped[bool] = col(default=True)


class ReconTelemetry(Base):
    __tablename__ = "recon_telemetry"
    __table_args__ = (
        CheckConstraint("altitude_m >= 0"),
        CheckConstraint("airspeed_kmh >= 0"),
        CheckConstraint("ground_speed_kmh >= 0"),
        CheckConstraint("battery_wh >= 0"),
        CheckConstraint("simulated = true"),
        CheckConstraint("ST_IsValid(geom)"),
    )
    telemetry_id: Mapped[int] = col(BigInteger, primary_key=True, autoincrement=True)
    mission_id: Mapped[UUID] = col(ForeignKey("recon_missions.mission_id"), index=True)
    simulation_time: Mapped[datetime]
    geom = col(Geometry("POINT", srid=4326), nullable=False)
    altitude_m: Mapped[float]
    airspeed_kmh: Mapped[float]
    ground_speed_kmh: Mapped[float]
    heading_deg: Mapped[float]
    battery_wh: Mapped[float]
    state: Mapped[str]
    simulated: Mapped[bool] = col(default=True)
