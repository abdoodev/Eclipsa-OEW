"""Build a snapshot in memory, then publish a complete, immutable directory."""

import csv
import hashlib
import io
import json
from collections import Counter, defaultdict
from pathlib import Path
from statistics import fmean, median
from tempfile import TemporaryDirectory

from sqlalchemy import func, select

from app.clustering.algorithm import extent
from app.db.models import Candidate, ClusterRun, Event, Observation, Run, Zone

from .catalog import (
    EVENT_HOURS,
    EVENT_KM,
    EVENT_SOURCES,
    WIND_HOURS,
    WIND_KM,
    event_matches,
    geofences,
    load_grid,
    match_grid,
    members_by_cluster,
)
from .features import (
    SCHEMA_VERSION,
    EnvironmentFeatures,
    Geography,
    Thermal,
    extract_thermal,
    observed_span_km,
)
from .labels import class_support, holdout_inventory, load_reviews

QUALITY_COLUMNS = (
    "cluster_id detection_count first_at last_at duration_hours west south east north "
    "bbox_width_km bbox_height_km extent_diagonal_km observed_span_lower_bound_km "
    "density_per_bbox_km2 mean_frp_mw max_frp_mw unique_observation_times satellite_count "
    "spatial_chain_review temporal_chain_review"
).split()


def encode(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def source_inventory(db):
    stmt = select(Run.source_name, Run.source_type, Run.source_file, Run.summary).where(
        Run.status == "completed"
    )
    files = set()
    for source, mode, name, summary in db.execute(stmt):
        metadata = summary.get("metadata", {})
        files.add(
            encode(
                dict(source=source, mode=mode, file=name, sha256=metadata.get("sha256"))
            )
        )
    categories = defaultdict(Counter)
    for source, cats, n in db.execute(
        select(Event.source, Event.categories, func.count())
        .where(Event.source.in_(EVENT_SOURCES))
        .group_by(Event.source, Event.categories)
    ):
        for category in {c["id"] for c in cats}:
            categories[source][category] += n
    event_counts = dict(
        db.execute(
            select(Event.source, func.count())
            .where(Event.source.in_(EVENT_SOURCES))
            .group_by(Event.source)
        ).all()
    )
    geometry_counts = dict(
        db.execute(
            select(func.GeometryType(Observation.geom), func.count())
            .join(Event, Observation.event_fk == Event.id)
            .where(Event.source.in_(EVENT_SOURCES))
            .group_by(func.GeometryType(Observation.geom))
        ).all()
    )
    return dict(
        imports=[json.loads(item) for item in sorted(files)],
        event_counts=event_counts,
        events_by_category=dict(categories),
        event_geometry_counts=geometry_counts,
        zone_count=db.scalar(select(func.count()).select_from(Zone)),
    )


def quality_row(c, members, thermal, parameters):
    span = observed_span_km(members)
    spatial_chain = span * 1000 > 3 * parameters["radius_m"]
    temporal_chain = thermal.duration_hours * 60 > 3 * parameters["window_minutes"]
    return dict(
        cluster_id=str(c.cluster_id),
        detection_count=c.detection_count,
        first_at=c.first_at.isoformat(),
        last_at=c.last_at.isoformat(),
        duration_hours=thermal.duration_hours,
        **dict(zip(("west", "south", "east", "north"), extent(members))),
        bbox_width_km=thermal.bbox_width_km,
        bbox_height_km=thermal.bbox_height_km,
        extent_diagonal_km=thermal.extent_diagonal_km,
        observed_span_lower_bound_km=span,
        density_per_bbox_km2=thermal.detections_per_bbox_km2,
        mean_frp_mw=thermal.mean_frp_mw,
        max_frp_mw=thermal.max_frp_mw,
        unique_observation_times=thermal.unique_observation_times,
        satellite_count=thermal.satellite_count,
        spatial_chain_review=spatial_chain,
        temporal_chain_review=temporal_chain,
    )


def candidate_diagnostic(c, members, thermal, matches, source, event_source_counts):
    """Retain the member evidence and exact limits used by the weak event lookup."""
    frp = [p.frp for p in members if p.frp is not None and p.frp >= 0]
    numeric_confidence = [
        p.confidence_numeric for p in members if p.confidence_numeric is not None
    ]
    labels = Counter(p.confidence_label for p in members if p.confidence_label)
    platforms = Counter(p.satellite or "missing_or_unknown" for p in members)
    daynight = Counter(p.daynight or "missing_or_unknown" for p in members)
    bounds = extent(members)
    matched = [
        dict(
            source=item["label_source"],
            event_id=item["event_id"],
            categories=item["categories"],
            observed_at=item["observed_at"],
            witness_detection_id=item["detection_id"],
            distance_m=item["meters"],
            delta_seconds=item["delta_seconds"],
        )
        for item in matches
    ]
    return dict(
        cluster_id=str(c.cluster_id),
        source=source,
        observation_count=len(members),
        first_at=c.first_at.isoformat(),
        last_at=c.last_at.isoformat(),
        center=dict(longitude=thermal.centroid_lon, latitude=thermal.centroid_lat),
        observed_bounds_wgs84=dict(
            west=bounds[0], south=bounds[1], east=bounds[2], north=bounds[3]
        ),
        frp_mw=dict(
            valid_count=len(frp),
            missing_count=len(members) - len(frp),
            minimum=min(frp, default=None),
            median=median(frp) if frp else None,
            mean=fmean(frp) if frp else None,
            maximum=max(frp, default=None),
        ),
        source_evidence=dict(
            platform_or_satellite_counts=dict(sorted(platforms.items())),
            confidence_numeric=dict(
                count=len(numeric_confidence),
                minimum=min(numeric_confidence, default=None),
                median=median(numeric_confidence) if numeric_confidence else None,
                maximum=max(numeric_confidence, default=None),
            ),
            confidence_label_counts=dict(sorted(labels.items())),
            daynight_counts=dict(sorted(daynight.items())),
        ),
        match_attempts=dict(
            searched_sources=list(EVENT_SOURCES),
            available_sources=dict(sorted(event_source_counts.items())),
            spatial_tolerance_m=EVENT_KM * 1000,
            temporal_tolerance_hours=EVENT_HOURS,
            distance_calculation="PostGIS geography, member to event geometry",
            timestamp_basis="timezone-aware UTC; inclusive bounds",
            matched_geometry_count=len(matched),
            matches=matched,
        ),
        verification_status="unverified",
        verification_reason=(
            "No dated event geometry from the available catalog matched both the "
            "inclusive 5 km and 6 hour limits; no independent case review was supplied."
            if not matched
            else "The event geometry match is weak contextual evidence and is not an independent case review."
        ),
    )


def audit_candidate(db, c, members, parameters, grid, review):
    cid = str(c.cluster_id)
    dates = [p.utc for p in members]
    if (len(members), min(dates), max(dates)) != (
        c.detection_count,
        c.first_at,
        c.last_at,
    ):
        raise ValueError(f"Stored candidate and member observations disagree for {cid}")
    thermal = extract_thermal(members)
    env, grid_ref = match_grid(
        grid, thermal.centroid_lon, thermal.centroid_lat, c.last_at
    )
    geography = geofences(db, c.run_id, c.cluster_id).model_dump()
    possible = event_matches(db, c)
    weak_sources = sorted({m["label_source"] for m in possible if m["proposed_label"]})
    annotation = dict(
        label=None,
        quality="weak_candidate" if weak_sources else "unlabelled",
        candidate_sources=weak_sources,
        incident_id=None,
    )
    if review:
        annotation.update(
            review.model_dump(mode="json", exclude={"run_id", "cluster_id"})
        )
    features = {**thermal.model_dump(), **env.model_dump()}
    absent = sorted(k for k, value in (features | geography).items() if value is None)
    row = dict(
        cluster_id=cid,
        feature_schema_version=SCHEMA_VERSION,
        first_at=c.first_at.isoformat(),
        observation_time=c.last_at.isoformat(),
        features=features,
        geography=geography,
        missing_fields=absent,
        grid_reference=grid_ref,
        annotation=annotation,
    )
    return row, quality_row(c, members, thermal, parameters), possible, thermal


def prepare(db, run_id, review_csv=None, holdout_from=None):
    run = db.get(ClusterRun, run_id)
    if run is None:
        raise ValueError("No stored clustering snapshot with this run ID")
    candidates = db.scalars(
        select(Candidate)
        .where(Candidate.run_id == run_id)
        .order_by(Candidate.detection_count.desc(), Candidate.cluster_id)
    ).all()
    groups = members_by_cluster(db, run_id)
    ids = {c.cluster_id for c in candidates}
    if set(groups) != ids or len(ids) != run.summary["cluster_count"]:
        raise ValueError("Incomplete cluster snapshot")
    reviews = load_reviews(review_csv, run_id, ids)
    grid, conflicts = load_grid(db)
    inventory = source_inventory(db)
    inventory.update(usable_grid_keys=len(grid), conflicting_grid_keys=conflicts)
    rows, quality, matches, diagnostics, intervals = [], [], [], [], {}
    missing = Counter()
    for c in candidates:
        cid = str(c.cluster_id)
        intervals[cid] = c.first_at, c.last_at
        row, quality_row_data, possible, thermal = audit_candidate(
            db, c, groups[c.cluster_id], run.parameters, grid, reviews.get(cid)
        )
        rows.append(row)
        quality.append(quality_row_data)
        matches.extend(possible)
        diagnostics.append(
            candidate_diagnostic(
                c,
                groups[c.cluster_id],
                thermal,
                possible,
                run.source,
                inventory["event_counts"],
            )
        )
        missing.update(row["missing_fields"])
    support = class_support(reviews.values())
    reasons = []
    independent_groups = len({r.group_id for r in reviews.values()})
    if independent_groups <= 14:
        reasons.append(
            "At most 14 independently reviewed incident groups are available."
        )
    if not reviews:
        reasons.append("No independently verified cluster-to-incident labels supplied.")
    if any(s["independent_groups"] < 2 for s in support.values()):
        reasons.append(
            "At least one target class cannot occupy two independent partitions."
        )
    holdout = (
        holdout_inventory(reviews, intervals, holdout_from) if holdout_from else None
    )
    if holdout and any(
        s["independent_incidents"] == 0
        for side in ("before", "later")
        for s in holdout[side].values()
    ):
        reasons.append(
            "The proposed chronological holdout lacks a target class on at least one side."
        )
    schema = dict(
        version=SCHEMA_VERSION,
        thermal=Thermal.model_json_schema(),
        environment=EnvironmentFeatures.model_json_schema(),
        geography=Geography.model_json_schema(),
        predictor_fields=sorted(
            Thermal.model_fields.keys() | EnvironmentFeatures.model_fields.keys()
        ),
    )
    evidence_clusters = {m["cluster_id"] for m in matches}
    wildfire_candidates = {
        m["cluster_id"] for m in matches if m["proposed_label"] == "wildfire"
    }
    report = dict(
        decision="blocked"
        if reasons
        else "requires_manual_sample_size_and_diversity_review",
        reasons=reasons,
        candidate_clusters=len(rows),
        verified_clusters=len(reviews),
        independent_verified_incidents=len({r.incident_id for r in reviews.values()}),
        independent_verified_groups=independent_groups,
        by_class=support,
        eonet_geometry_matches=len(matches),
        clusters_with_any_eonet_match=len(evidence_clusters),
        unmatched_clusters=len(rows) - len(evidence_clusters),
        clusters_with_weak_wildfire_candidate=len(wildfire_candidates),
        clusters_over_24h=sum(q["duration_hours"] > 24 for q in quality),
        spatial_chain_flags=sum(q["spatial_chain_review"] for q in quality),
        temporal_chain_flags=sum(q["temporal_chain_review"] for q in quality),
        feature_non_null_counts={
            k: len(rows) - missing[k]
            for k in schema["predictor_fields"] + list(Geography.model_fields)
        },
        first_observation=min((r["first_at"] for r in rows), default=None),
        last_observation=max((r["observation_time"] for r in rows), default=None),
        holdout_support=holdout,
        required_data=[
            "Independently adjudicated, dated and geolocated incidents for every target class with source references and reviewers.",
            "Resolve long chains and recurring sites, record incident IDs and a common split group for related episodes.",
            "Collect separate regions, seasons, sites and sensor regimes, including documented non-fire causes.",
            "Size a later held-out incident cohort for the required per-class uncertainty and reserve separate development incidents.",
        ],
    )
    return dict(
        schema=schema,
        rows=rows,
        quality=quality,
        matches=matches,
        diagnostics=diagnostics,
        readiness=report,
        provenance=dict(
            clustering_run_id=str(run_id),
            source=run.source,
            algorithm=run.algorithm,
            parameters=run.parameters,
            clustering_summary=run.summary,
            catalog=inventory,
            bounds=dict(
                wind_km=WIND_KM,
                wind_hours=WIND_HOURS,
                event_km=EVENT_KM,
                event_hours=EVENT_HOURS,
            ),
        ),
    )


def publish(bundle, root: Path):
    digest = hashlib.sha256(encode(bundle).encode()).hexdigest()
    version = f"{SCHEMA_VERSION}-{digest[:16]}"

    def json_file(value):
        return (
            json.dumps(
                value, ensure_ascii=False, sort_keys=True, indent=2, allow_nan=False
            )
            + "\n"
        )

    def lines(items):
        return "".join(encode(item) + "\n" for item in items)

    csv_buffer = io.StringIO(newline="")
    writer = csv.DictWriter(csv_buffer, fieldnames=QUALITY_COLUMNS, lineterminator="\n")
    writer.writeheader()
    writer.writerows(bundle["quality"])
    files = {
        "features.jsonl": lines(
            dict(**row, dataset_version=version) for row in bundle["rows"]
        ),
        "cluster-quality.csv": csv_buffer.getvalue(),
        "eonet-matches.jsonl": lines(bundle["matches"]),
        "candidate-diagnostics.jsonl": lines(bundle["diagnostics"]),
        "schema.json": json_file(bundle["schema"]),
        "readiness.json": json_file(bundle["readiness"]),
        "manifest.json": json_file(
            dict(dataset_version=version, content_sha256=digest, **bundle["provenance"])
        ),
    }
    root.mkdir(parents=True, exist_ok=True)
    target = root / version
    with TemporaryDirectory(dir=root, prefix=".audit-") as temp:
        stage = Path(temp) / version
        stage.mkdir()
        for name, content in files.items():
            (stage / name).write_bytes(content.encode())
        if not target.exists():
            try:
                stage.rename(target)
                return target
            except OSError:
                if not target.is_dir():
                    raise
        for name, content in files.items():
            path = target / name
            if not path.is_file() or path.read_bytes() != content.encode():
                raise ValueError(f"Existing dataset differs at {path}")
    return target
