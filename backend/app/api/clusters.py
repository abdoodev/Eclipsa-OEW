"""Read-only access to completed candidate snapshots."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from geoalchemy2.shape import to_shape
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import require_roles
from app.clustering.schemas import CandidateOut, Detail, Member, RunInfo, RunOut
from app.db.models import Candidate, ClusterAssignment, ClusterRun, Detection
from app.schemas import Page, Point

from .catalog import DB, Paging, page


router = APIRouter(dependencies=[Depends(require_roles("admin"))])


class ClusterQuery(Paging):
    run_id: UUID | None = None


@router.get("/clustering/runs")
def runs(db: DB, q: Annotated[Paging, Query()]) -> Page[RunOut]:
    stmt = select(ClusterRun).order_by(ClusterRun.created_at.desc(), ClusterRun.run_id)
    if q.source:
        stmt = stmt.where(ClusterRun.source == q.source)
    return page(db, stmt, q, RunOut)


def find_run(db: Session, run_id: UUID | None, source: str | None) -> ClusterRun:
    stmt = select(ClusterRun)
    if run_id:
        stmt = stmt.where(ClusterRun.run_id == run_id)
    if source:
        stmt = stmt.where(ClusterRun.source == source)
    run = db.scalar(
        stmt.order_by(ClusterRun.created_at.desc(), ClusterRun.run_id).limit(1)
    )
    if run is None:
        raise HTTPException(
            404, "No matching clustering run. Run the cluster CLI first."
        )
    return run


def present(row: Candidate, run: ClusterRun) -> CandidateOut:
    point = to_shape(row.geom)
    return CandidateOut(
        cluster_id=row.cluster_id,
        run=RunInfo.model_validate(run),
        detection_count=row.detection_count,
        center=Point(type="Point", coordinates=(point.x, point.y)),
        bbox=row.bbox,
        first_at=row.first_at,
        last_at=row.last_at,
        duration_seconds=row.duration_seconds,
        frp_count=row.frp_count,
        mean_frp_mw=row.mean_frp_mw,
        max_frp_mw=row.max_frp_mw,
    )


@router.get("/clusters")
def candidates(db: DB, q: Annotated[ClusterQuery, Query()]) -> Page[CandidateOut]:
    """Select one snapshot. Without run_id the newest matching snapshot is used."""
    run = find_run(db, q.run_id, q.source)
    stmt = (
        select(Candidate)
        .where(Candidate.run_id == run.run_id)
        .order_by(Candidate.detection_count.desc(), Candidate.cluster_id)
    )
    rows = db.scalars(stmt.limit(q.limit).offset(q.offset))
    return Page[CandidateOut](
        items=[present(row, run) for row in rows],
        total=run.summary["cluster_count"],
        limit=q.limit,
        offset=q.offset,
    )


@router.get("/clusters/{cluster_id}")
def detail(
    db: DB, cluster_id: UUID, run_id: UUID | None = None, source: str | None = None
) -> Detail:
    """Return the candidate and its source-scoped detection IDs with DBSCAN roles."""
    run = find_run(db, run_id, source)
    row = db.get(Candidate, (run.run_id, cluster_id))
    if row is None:
        raise HTTPException(404, "Candidate absent from this snapshot")
    a = ClusterAssignment
    stmt = (
        select(Detection.detection_id, a.role)
        .join(a, a.detection_fk == Detection.id)
        .where(a.run_id == run.run_id, a.cluster_id == cluster_id)
        .order_by(Detection.detection_id)
    )
    return Detail(
        **present(row, run).model_dump(),
        members=[Member(detection_id=k, role=r) for k, r in db.execute(stmt)],
    )
