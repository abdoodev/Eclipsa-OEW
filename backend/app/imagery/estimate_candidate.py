"""Estimate imagery change for one stored candidate and append its result."""

import argparse
import json
from datetime import date
from uuid import UUID

from geoalchemy2.shape import to_shape
from shapely.geometry import MultiPoint, mapping
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import Candidate, ClusterAssignment, Detection
from app.db.session import engine
from app.imagery.burned_area import PlanetaryComputerProvider, estimate_burned_area
from app.imagery.store import save_estimate


def estimate_candidate(
    db: Session,
    run_id: UUID,
    cluster_id: UUID,
    event_start: date,
    event_end: date,
):
    if event_end < event_start:
        raise ValueError("event end must be on or after event start")
    candidate = db.get(Candidate, (run_id, cluster_id))
    if candidate is None:
        raise ValueError("candidate was not found for the requested run")
    rows = db.execute(
        select(Detection.geom)
        .join(ClusterAssignment, ClusterAssignment.detection_fk == Detection.id)
        .where(
            ClusterAssignment.run_id == run_id,
            ClusterAssignment.cluster_id == cluster_id,
            ClusterAssignment.role.in_(("core", "border")),
        )
    ).all()
    if not rows:
        raise ValueError("candidate has no active-fire member detections")
    points = [to_shape(row.geom) for row in rows]
    # The AOI comes only from member detection centers; the imagery polygon is
    # produced separately and never substituted by this observation hull.
    aoi = MultiPoint(points).convex_hull
    provider = PlanetaryComputerProvider()
    try:
        estimate = estimate_burned_area(
            provider,
            mapping(aoi),
            event_start,
            event_end,
        )
    finally:
        provider.close()
    row = save_estimate(db, run_id, cluster_id, estimate)
    db.commit()
    return row, estimate


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-id", required=True, type=UUID)
    parser.add_argument("--cluster-id", required=True, type=UUID)
    parser.add_argument("--event-start", required=True, type=date.fromisoformat)
    parser.add_argument("--event-end", required=True, type=date.fromisoformat)
    args = parser.parse_args()
    with Session(engine()) as db:
        row, estimate = estimate_candidate(
            db,
            args.run_id,
            args.cluster_id,
            args.event_start,
            args.event_end,
        )
    print(
        json.dumps(
            {
                "estimate_id": str(row.estimate_id),
                "version": row.version,
                "processed_at": row.processed_at.isoformat(),
                **estimate.payload(),
            },
            sort_keys=True,
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
