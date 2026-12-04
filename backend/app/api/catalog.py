from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, selectinload

from app import schemas as s
from app.api.auth import require_roles
from app.db import models as m
from app.db.session import session
from app.ingestion.validation import bbox as parse_bbox

router = APIRouter(dependencies=[Depends(require_roles("admin"))])
DB = Annotated[Session, Depends(session)]


class Paging(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    limit: int = Field(50, ge=1, le=200)
    offset: int = Field(0, ge=0, le=2147483647)
    source: str | None = Field(None, min_length=1, max_length=128)


class Spatial(Paging):
    bbox: str | None = Field(None, description="west,south,east,north in degrees")

    @field_validator("bbox")
    @classmethod
    def valid_box(cls, v):
        if v is not None:
            parse_bbox(v)
        return v


class Window(Spatial):
    start: AwareDatetime | None = None
    end: AwareDatetime | None = None

    @model_validator(mode="after")
    def ordered(self):
        if self.start and self.end and self.start >= self.end:
            raise ValueError("start must precede end")
        return self


class Thermal(Window):
    satellite: str | None = Field(None, min_length=1)
    confidence: Literal["low", "nominal", "high"] | None = None
    confidence_min: float | None = Field(None, ge=0, le=100)
    confidence_max: float | None = Field(None, ge=0, le=100)
    frp_min: float | None = Field(None, ge=0)
    frp_max: float | None = Field(None, ge=0)

    @model_validator(mode="after")
    def ranges(self):
        for lo, hi in [
            (self.frp_min, self.frp_max),
            (self.confidence_min, self.confidence_max),
        ]:
            if lo is not None and hi is not None and lo > hi:
                raise ValueError("minimum exceeds maximum")
        if self.confidence and (
            self.confidence_min is not None or self.confidence_max is not None
        ):
            raise ValueError("choose categorical or numeric confidence")
        return self


class EventQuery(Window):
    category: str | None = Field(None, min_length=1)


class GridQuery(Window):
    grid_id: str | None = Field(None, min_length=1)


def page(db, stmt, q, schema):
    total = db.scalar(select(func.count()).select_from(stmt.order_by(None).subquery()))
    rows = db.scalars(stmt.limit(q.limit).offset(q.offset))
    return s.Page[schema](
        items=[schema.model_validate(r) for r in rows],
        limit=q.limit,
        offset=q.offset,
        total=total,
    )


def base(model, q):
    stmt = select(model).order_by(model.id)
    return stmt.where(model.source == q.source) if q.source else stmt


def filters(model, q, time=None):
    clauses = []
    if q.bbox:
        clauses.append(
            func.ST_Intersects(
                model.geom, func.ST_MakeEnvelope(*parse_bbox(q.bbox), 4326)
            )
        )
    if time is not None:
        if q.start:
            clauses.append(time >= q.start)
        if q.end:
            clauses.append(time < q.end)
    return clauses


@router.get("/detections")
def detections(db: DB, q: Annotated[Thermal, Query()]) -> s.Page[s.DetectionOut]:
    d = m.Detection
    stmt = base(d, q).where(*filters(d, q, d.acq_time))
    if q.satellite:
        stmt = stmt.where(d.satellite == q.satellite)
    if q.confidence:
        stmt = stmt.where(d.confidence_label == q.confidence)
    for field, lo, hi in [
        (d.frp_mw, q.frp_min, q.frp_max),
        (d.confidence_numeric, q.confidence_min, q.confidence_max),
    ]:
        if lo is not None:
            stmt = stmt.where(field >= lo)
        if hi is not None:
            stmt = stmt.where(field <= hi)
    return page(db, stmt, q, s.DetectionOut)


@router.get("/detections/{detection_id}")
def detection(db: DB, detection_id: str, source: str | None = None) -> s.DetectionOut:
    stmt = select(m.Detection).where(m.Detection.detection_id == detection_id)
    if source:
        stmt = stmt.where(m.Detection.source == source)
    rows = db.scalars(stmt.limit(2)).all()
    if not rows:
        raise HTTPException(404, "Detection not found")
    if len(rows) > 1:
        raise HTTPException(409, "Specify source to resolve this ID")
    return s.DetectionOut.model_validate(rows[0])


@router.get("/events")
def events(db: DB, q: Annotated[EventQuery, Query()]) -> s.Page[s.EventOut]:
    stmt = base(m.Event, q).options(selectinload(m.Event.observations))
    if q.category:
        stmt = stmt.where(m.Event.categories.contains([{"id": q.category}]))
    clauses = filters(m.Observation, q, m.Observation.observed_at)
    if clauses:
        stmt = stmt.where(m.Event.observations.any(and_(*clauses)))
    return page(db, stmt, q, s.EventOut)


@router.get("/environmental-observations")
def environment(db: DB, q: Annotated[GridQuery, Query()]) -> s.Page[s.EnvironmentOut]:
    e = m.Environment
    stmt = base(e, q).where(*filters(e, q, e.timestamp))
    if q.grid_id:
        stmt = stmt.where(e.grid_id == q.grid_id)
    return page(db, stmt, q, s.EnvironmentOut)


@router.get("/geofences")
def zones(db: DB, q: Annotated[Spatial, Query()]) -> s.Page[s.ZoneOut]:
    return page(db, base(m.Zone, q).where(*filters(m.Zone, q)), q, s.ZoneOut)


@router.get("/depots")
def depots(db: DB, q: Annotated[Spatial, Query()]) -> s.Page[s.DepotOut]:
    return page(db, base(m.Depot, q).where(*filters(m.Depot, q)), q, s.DepotOut)
