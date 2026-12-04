"""Append-only persistence for repeatable image-estimate versions."""

from uuid import UUID

from geoalchemy2.shape import from_shape
from shapely.geometry import shape
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import BurnedAreaEstimate
from app.imagery.burned_area import Estimate


def save_estimate(
    db: Session, run_id: UUID, cluster_id: UUID, estimate: Estimate
) -> BurnedAreaEstimate:
    """Return an existing identical-input version or append a new version."""
    if estimate.input_fingerprint is None:
        raise ValueError("Estimate needs an input fingerprint before persistence")
    existing = db.scalar(
        select(BurnedAreaEstimate).where(
            BurnedAreaEstimate.run_id == run_id,
            BurnedAreaEstimate.cluster_id == cluster_id,
            BurnedAreaEstimate.input_fingerprint == estimate.input_fingerprint,
        )
    )
    if existing is not None:
        return existing
    version = (
        db.scalar(
            select(func.max(BurnedAreaEstimate.version)).where(
                BurnedAreaEstimate.run_id == run_id,
                BurnedAreaEstimate.cluster_id == cluster_id,
            )
        )
        or 0
    ) + 1
    geom = (
        from_shape(shape(estimate.geometry), srid=4326) if estimate.geometry else None
    )
    row = BurnedAreaEstimate(
        run_id=run_id,
        cluster_id=cluster_id,
        input_fingerprint=estimate.input_fingerprint,
        version=version,
        method_version=estimate.method_version,
        burned_area_ha=estimate.burned_area_ha,
        burned_area_geom=geom,
        reason=estimate.reason,
        pre_scene=estimate.pre_scene,
        post_scene=estimate.post_scene,
        resolution_m=estimate.resolution_m,
        valid_pixel_coverage=estimate.valid_pixel_coverage,
        quality_flags=estimate.quality_flags,
        provenance=estimate.provenance or {},
    )
    db.add(row)
    db.flush()
    return row
