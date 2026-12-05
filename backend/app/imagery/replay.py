"""Export lightweight historical display layers from a completed imagery evaluation."""

import argparse
import json
from pathlib import Path

from shapely import to_geojson
from shapely.geometry import shape

from app.api.incidents import assessment, fire_evidence
from app.ml.features import Member, extract_thermal


def display_geometry(value):
    # WGS84 simplification is only for display. All metrics come from the full-resolution run.
    return json.loads(
        to_geojson(shape(value).simplify(0.00035, preserve_topology=True))
    )


def export(folder, output):
    from datetime import datetime

    report = json.loads((folder / "soberanes-evaluation.json").read_text())
    rows = report["detections"]
    members = [
        Member(
            i,
            r["detection_id"],
            *r["geometry"]["coordinates"],
            datetime.fromisoformat(r["acq_time"]),
            r["frp_mw"],
            r["confidence_numeric"],
            r["confidence_label"],
            r["daynight"],
            r["satellite"],
        )
        for i, r in enumerate(rows)
    ]
    thermal = extract_thermal(members)
    estimate = dict(report["estimate"])
    polygon = estimate.pop("geometry")
    extent = shape(report["aoi_geojson"])
    area = estimate["burned_area_ha"]
    evidence = fire_evidence(thermal, status="candidate", burned_area_ha=area)
    record = {
        "incident_id": report["official_incident_id"],
        "run_id": None,
        "cluster_id": None,
        "status": "historical",
        "source": "NASA FIRMS ? Soberanes 2016",
        "first_at": rows[0]["acq_time"],
        "last_at": rows[-1]["acq_time"],
        "detection_count": len(rows),
        "center": {"type": "Point", "coordinates": list(extent.centroid.coords[0])},
        "bbox": list(extent.bounds),
        "candidate_boundary_geojson": report["aoi_geojson"],
        "candidate_boundary_role": "active_fire_observation_extent",
        "features": {"thermal": thermal.model_dump(mode="json")},
        "classification": {"status": "not_trained"},
        "assessment": {
            **assessment(thermal).model_dump(mode="json"),
            "reference_status": "reference_match",
        },
        "fire_evidence": {
            "evidence": evidence.model_dump(mode="json"),
            "cause": {"status": "insufficient_evidence", "label": None, "reasons": []},
        },
        "burned_area": {
            **estimate,
            "estimate_version": 1,
            "last_updated": None,
            "burned_area_geojson": display_geometry(polygon) if polygon else None,
        },
    }
    reference = json.loads(
        (folder / "soberanes-reference-evaluation.geojson").read_text()
    )["features"][0]["geometry"]
    output.mkdir(exist_ok=True, parents=True)
    for name, data in [
        ("soberanes.json", {"incident": record, "detections": rows}),
        (
            "evaluation.json",
            {
                "id": report["evaluation"]["reference_id"],
                "title": "Soberanes final perimeter",
                "source": "CAL FIRE FRAP ? evaluation only",
                "geometry": display_geometry(reference),
                "metrics": report["evaluation"],
            },
        ),
    ]:
        (output / name).write_text(
            json.dumps(data, separators=(",", ":"), allow_nan=False), encoding="utf-8"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export(args.folder, args.output)
