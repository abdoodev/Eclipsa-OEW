import json

import pytest
from sqlalchemy import func, select

from app.clustering.algorithm import Parameters
from app.clustering.service import execute
from app.core.config import settings
from app.db.models import Candidate, ClusterAssignment, Detection, Raw
from app.ingestion.service import ingest
from app.ingestion.sources import Local
from app.ml.audit import prepare, publish
from app.ml.features import SCHEMA_VERSION


def test_catalog_matches_and_immutable_export(db, tmp_path):
    cfg = settings().model_copy(update={"report_dir": tmp_path / "imports"})

    def load(filename, source, layout, content):
        (tmp_path / filename).write_text(content)
        result = ingest(db, Local(tmp_path, filename, source, layout), cfg)
        assert result.status == "completed"

    load(
        "thermal.csv",
        "fixture",
        "detection",
        "detection_id,latitude,longitude,acq_time\na,0,0,0\nb,0,1,43200\nc,10,10,0\nd,10,10,10\n",
    )
    run, _ = execute(
        db, "fixture", Parameters(radius_m=120000, window_minutes=720, min_samples=2)
    )
    db.commit()
    assert run.summary["cluster_count"] == 2
    square = [
        [[-0.01, -0.01], [0.01, -0.01], [0.01, 0.01], [-0.01, 0.01], [-0.01, -0.01]]
    ]

    def event(id_, category, t, shape):
        return dict(
            id=id_,
            title=id_,
            categories=[dict(id=category, title=category)],
            geometry=[
                dict(
                    date=t,
                    type="Polygon" if shape == square else "Point",
                    coordinates=shape,
                )
            ],
        )

    events = [
        event("polygon", "wildfires", 0, square),
        event("context", "floods", 21600, [0, 0]),
        event("wrong_member", "wildfires", 43200, [0, 0]),
        event("too_late", "wildfires", 21601, [0, 0]),
        event("too_far", "wildfires", 0, [0.1, 0]),
    ]
    load(
        "events.json",
        "mentor.eonet",
        {"events": "event"},
        json.dumps(dict(events=events)),
    )
    first = prepare(db, run.run_id)
    assert all(row["geography"]["nearest_zone_km"] is None for row in first["rows"])
    assert all(row["grid_reference"] is None for row in first["rows"])

    load(
        "grid.csv",
        "mentor.grid",
        "environment",
        "grid_id,lat,lon,timestamp,wind_speed_kmh,wind_bearing_deg,terrain_slope_deg,fuel_dryness_index\n"
        "bad,0,0.5,43200,4,90,4,0.4\nbad,0,0.5,43200,5,90,4,0.4\n"
        "good,0,0.51,43200,6,90,3,0.5\n",
    )
    zone = dict(
        zone_id="z", name="test", category="Forest", priority="low", polygon=square[0]
    )
    load(
        "zones.json", "mentor.assets", {"zones": "zone"}, json.dumps(dict(zones=[zone]))
    )

    def counts():
        return [
            db.scalar(select(func.count()).select_from(model))
            for model in (Candidate, ClusterAssignment, Detection, Raw)
        ]

    before = counts()
    bundle = prepare(db, run.run_id)
    assert counts() == before
    assert bundle["readiness"]["verified_clusters"] == 0
    assert bundle["readiness"]["decision"] == "blocked"
    assert bundle["readiness"]["clusters_with_any_eonet_match"] == 1
    assert {m["event_id"] for m in bundle["matches"]} == {"polygon", "context"}
    for m in bundle["matches"]:
        assert m["detection_id"] == "a" and m["meters"] == 0
        assert m["match_quality"] == "weak" and not m["verified"]
        if m["event_id"] == "context":
            assert m["proposed_label"] is None and m["delta_seconds"] == 21600
    possible, unmatched = sorted(
        bundle["rows"], key=lambda row: row["features"]["centroid_lat"]
    )
    assert possible["annotation"]["quality"] == "weak_candidate"
    assert possible["annotation"]["label"] is unmatched["annotation"]["label"] is None
    assert unmatched["annotation"]["quality"] == "unlabelled"
    assert possible["grid_reference"]["grid_id"] == "good"
    assert possible["features"]["wind_speed_kmh"] == 6
    assert bundle["provenance"]["catalog"]["conflicting_grid_keys"] == 1
    assert possible["geography"]["intersected_zone_count"] == 1
    assert unmatched["geography"]["nearest_zone_km"] > 0
    assert unmatched["geography"]["intersects_protected_zone"] is False
    assert possible["geography"]["land_cover_class"] is None
    assert "land_cover_class" in possible["missing_fields"]
    diagnostics = {item["cluster_id"]: item for item in bundle["diagnostics"]}
    assert set(diagnostics) == {row["cluster_id"] for row in bundle["rows"]}
    unmatched_diagnostic = diagnostics[unmatched["cluster_id"]]
    assert unmatched_diagnostic["observation_count"] == 2
    assert unmatched_diagnostic["match_attempts"]["matched_geometry_count"] == 0
    assert unmatched_diagnostic["match_attempts"]["available_sources"] == {
        "mentor.eonet": 5
    }
    assert unmatched_diagnostic["match_attempts"]["temporal_tolerance_hours"] == 6
    assert unmatched_diagnostic["match_attempts"]["spatial_tolerance_m"] == 5000
    assert unmatched_diagnostic["verification_status"] == "unverified"
    assert "no independent case review" in unmatched_diagnostic["verification_reason"]
    assert set(possible["features"]) == set(bundle["schema"]["predictor_fields"])
    assert (
        not {
            "cluster_id",
            "incident_id",
            "event_id",
            "label",
            "observation_time",
            "grid_id",
        }
        & possible["features"].keys()
    )
    assert not any("eonet" in k for k in possible["features"])
    output = tmp_path / "ml"
    directory = publish(bundle, output)
    assert publish(prepare(db, run.run_id), output) == directory
    assert publish(first, output) != directory
    rows = [
        json.loads(s) for s in (directory / "features.jsonl").read_text().splitlines()
    ]
    diagnostic_rows = [
        json.loads(s)
        for s in (directory / "candidate-diagnostics.jsonl").read_text().splitlines()
    ]
    assert len(rows) == 2
    assert len(diagnostic_rows) == 2
    assert all(
        r["feature_schema_version"] == SCHEMA_VERSION
        and r["dataset_version"] == directory.name
        for r in rows
    )
    path = directory / "readiness.json"
    path.write_text("damaged test artifact")
    with pytest.raises(ValueError, match="Existing dataset differs"):
        publish(bundle, output)
    assert path.read_text() == "damaged test artifact"

    empty, _ = execute(db, "fixture", Parameters(min_samples=10))
    assert prepare(db, empty.run_id)["rows"] == []
