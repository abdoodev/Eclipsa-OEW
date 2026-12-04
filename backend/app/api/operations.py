from secrets import compare_digest
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import APIKeyHeader
from sqlalchemy import select, text

from app.api.auth import require_roles
from app.core.config import settings
from app.db.models import Run
from app.ingestion.service import ingest
from app.ingestion.sources import mentor
from app.schemas import Page, RunOut

from .catalog import DB, Paging, page

router = APIRouter()
token = APIKeyHeader(name="X-Import-Token", auto_error=False)


def admin(value: str | None = Depends(token)):
    expected = settings().admin_import_token.get_secret_value()
    if not expected:
        raise HTTPException(403, "HTTP import is disabled")
    if not compare_digest((value or "").encode(), expected.encode()):
        raise HTTPException(403, "Invalid import token")


@router.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "firms": "configured"
        if settings().firms_api_key.get_secret_value()
        else "key_missing",
        "eonet": "optional",
    }


@router.get("/health/database")
def database(db: DB) -> dict[str, str]:
    db.execute(text("SELECT postgis_version() FROM ingestion_runs LIMIT 1"))
    return {"status": "ok"}


@router.get("/ingestion/runs", dependencies=[Depends(require_roles("admin"))])
def runs(db: DB, q: Annotated[Paging, Query()]) -> Page[RunOut]:
    stmt = select(Run).order_by(Run.started_at.desc(), Run.run_id)
    if q.source:
        stmt = stmt.where(Run.source_name == q.source)
    return page(db, stmt, q, RunOut)


@router.get(
    "/ingestion/runs/{run_id}", dependencies=[Depends(require_roles("admin"))]
)
def run(db: DB, run_id: UUID) -> RunOut:
    row = db.get(Run, run_id)
    if not row:
        raise HTTPException(404, "Run not found")
    return RunOut.model_validate(row)


@router.post(
    "/ingestion/import/mentor-dataset",
    dependencies=[Depends(admin), Depends(require_roles("admin"))],
)
def load(db: DB) -> list[RunOut]:
    cfg = settings()
    results = [RunOut.model_validate(ingest(db, a, cfg)) for a in mentor(cfg.data_dir)]
    if any(r.status == "failed" for r in results):
        raise HTTPException(
            503,
            {
                "message": "One or more sources failed",
                "runs": [str(r.run_id) for r in results],
            },
        )
    return results
