import copy
import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest
from shapely.geometry import Point, Polygon

from app.ml.features import Member
from app.ml.history.acquire import ASSETS, acquire, snapshot, validate
from app.ml.history.dataset import (
    PREDICTOR_FIELDS,
    apply_decisions,
    build,
    coverage,
    partition,
)
from app.ml.history.records import Reference, match


def test_match_same_member_and_date_precision():
    t = datetime(2016, 8, 1, tzinfo=UTC)
    p = Member(1, "a", 4, 36, t)
    ref = Reference(
        "fpa", "fire1", t.date(), t.date(), Point(4, 36), "wildfire_associated", "DZ"
    )
    assert match([p], [ref])[0]["confidence"] == "weak"
    assert match([replace(p, time=t + timedelta(days=1, hours=23))], [ref])
    assert not match([replace(p, time=t + timedelta(days=2))], [ref])
    assert not match([replace(p, lon=5), replace(p, time=t + timedelta(days=3))], [ref])
    polygon = Polygon([(3.9, 35.9), (4.1, 35.9), (4.1, 36.1), (3.9, 36.1)])
    assert match([p], [replace(ref, geometry=polygon)])[0]["distance_km"] == 0


def test_repeatable_export_dedup_and_source_integrity(tmp_path):
    root = tmp_path / "history"
    body = "latitude,longitude,acq_date,acq_time,version,satellite,instrument,frp,confidence,daynight\n"
    data = [
        f"36.2,{4 + i * 0.001},2015-08-05,1000,6.1,Terra,MODIS,10,80,D\n"
        for i in range(5)
    ]
    original = tmp_path / "firms.csv"
    original.write_text(body + "".join(data + [data[0]]))
    delivery = dict(
        source_url="https://example.test",
        release="fixture",
        license="fixture",
        attribution="fixture",
    )
    acquire(root, ASSETS["firms-DZ-2015"], local=original, delivery=delivery)
    event = tmp_path / "fpa.json"
    event.write_text(
        json.dumps(
            dict(
                type="FeatureCollection",
                features=[
                    dict(
                        type="Feature",
                        geometry=dict(type="Point", coordinates=[4, 36.2]),
                        properties=dict(
                            fod_id=1, discovery_date="2015-08-05", cont_date=None
                        ),
                    )
                ],
            )
        )
    )
    # The real manifest's US reference asset is intentionally elsewhere.
    acquire(root, ASSETS["fpa-US-2015"], local=event, delivery=delivery)
    directory = build(root)
    report = json.loads((directory / "coverage.json").read_bytes())
    assert report["clusters"] == 1 and report["slices"][0]["duplicates"] == 1
    assert report["evaluation"] == "blocked"
    assert report["independent_verified_incidents"] == dict(
        wildfire_associated=0, verified_non_fire=0
    )
    row = json.loads((directory / "features.jsonl").read_text())
    assert row["annotation"]["label"] is None
    assert build(root) == directory
    (directory / "coverage.json").write_text("damage")
    with pytest.raises(ValueError, match="immutable"):
        build(root)
    folder, _ = snapshot(root, ASSETS["firms-DZ-2015"])
    (folder / ASSETS["firms-DZ-2015"]["file"]).write_text("damage")
    with pytest.raises(ValueError, match="checksum"):
        build(root)
    with pytest.raises(ValueError):
        validate(ASSETS["fpa-US-2015"], b'{"error":"unauthorized"}')
    with pytest.raises(ValueError):
        validate(ASSETS["mcd64-DZ-2015"], b"<html>login</html>")


def test_review_identity_and_time_leakage():
    hit = dict(
        evidence_source="fpa",
        evidence_id="1",
        evidence_sha256="a" * 64,
        proposed_label="wildfire_associated",
        first="2015-08-01",
        last="2015-08-02",
    )
    rows = [
        dict(
            cluster_id=str(i),
            first_at=f"{year}-08-01",
            observation_time=f"{year}-08-02",
            matches=[dict(hit)],
            annotation=dict(review_status="pending"),
        )
        for i, year in enumerate((2015, 2016))
    ]
    verdict = dict(
        evidence_source="fpa",
        evidence_id="1",
        evidence_sha256="a" * 64,
        incident_id="one",
        group_id="same-site",
        label="wildfire_associated",
        reviewer="fixture",
        reviewed_at="2026-01-01T00:00:00Z",
        rationale="fixture only",
        status="verified",
    )
    apply_decisions(rows, [dict(verdict, cluster_id=str(i)) for i in range(2)])
    assert {r["partition"] for r in partition(rows, "2016-01-01")} == {
        "withheld_crossing"
    }
    with pytest.raises(ValueError, match="two independent"):
        apply_decisions(
            copy.deepcopy(rows),
            [
                dict(verdict, cluster_id="0"),
                dict(verdict, cluster_id="1", incident_id="two"),
            ],
        )
    with pytest.raises(ValueError, match="pinned evidence"):
        apply_decisions(
            copy.deepcopy(rows),
            [dict(verdict, cluster_id="0", label="verified_non_fire")],
        )
    with pytest.raises(ValueError, match="pinned evidence"):
        apply_decisions(
            copy.deepcopy(rows),
            [dict(verdict, cluster_id="0", evidence_sha256="b" * 64)],
        )


def test_perimeter_review_uses_actual_members_and_pinned_same_day_map():
    date = datetime(2016, 8, 10, tzinfo=UTC)
    shape = Polygon([(3, 35), (5, 35), (5, 37), (3, 37)])
    p = Member(1, "one", 4, 36, date)
    members = [p, replace(p, key=2, detection_id="two", lon=4.01)]
    final = Reference(
        "frap",
        "polygon",
        date.date() - timedelta(days=20),
        date.date() + timedelta(days=20),
        shape,
        "wildfire_associated",
        "US",
        event_id="fire",
    )
    daily = replace(
        final,
        source="geomac",
        id="2016/map",
        start=date.date(),
        end=date.date(),
        mapping_method="Infrared Image",
    )

    def review_row(perimeter):
        hits = [
            dict(h, evidence_sha256="a" * 64)
            for h in match(members, [final, perimeter])
        ]
        return dict(
            cluster_id="c",
            member_ids=["one", "two"],
            matches=hits,
            annotation=dict(label=None, review_status="pending"),
        )

    pin = dict(
        evidence_source="geomac", evidence_id="2016/map", evidence_sha256="a" * 64
    )
    base = dict(
        cluster_id="c",
        evidence_source="frap",
        evidence_id="polygon",
        evidence_sha256="a" * 64,
        reviewer="fixture",
        reviewed_at=date.isoformat(),
        rationale="test",
        supporting_evidence=[pin],
    )
    decision = dict(
        base,
        incident_id="fire",
        group_id="fire",
        label="wildfire_associated",
        status="verified",
        review_method="same_day_ir_perimeter",
    )
    row = review_row(daily)
    apply_decisions([row], [decision])
    assert row["annotation"]["review_status"] == "verified"
    for partial in (
        replace(daily, event_id="another"),
        replace(daily, mapping_method="Unknown"),
        replace(daily, geometry=Point(4, 36).buffer(0.005)),
        replace(
            daily,
            start=(date + timedelta(days=1)).date(),
            end=(date + timedelta(days=1)).date(),
        ),
    ):
        with pytest.raises(ValueError, match="full member coverage"):
            apply_decisions([review_row(partial)], [decision])
    row = review_row(daily)
    apply_decisions([row], [dict(base, status="uncertain")])
    assert (
        row["annotation"]["review_status"] == "uncertain"
        and row["annotation"]["label"] is None
    )
    with pytest.raises(ValueError, match="Supporting evidence"):
        apply_decisions(
            [review_row(daily)],
            [dict(decision, supporting_evidence=[dict(pin, evidence_id="wrong")])],
        )


def test_readiness_requires_independent_groups_for_each_class():
    samples = [
        dict(
            label=label,
            component=(label, side, i),
            incident_id=f"{label}/{side}/{i}",
            partition=side,
        )
        for label in ("wildfire_associated", "verified_non_fire")
        for side, n in (("development", 40), ("later_test", 20))
        for i in range(n)
    ]
    assert (
        coverage([], samples)["evaluation"]
        == "requires_sample_size_and_diversity_review"
    )
    assert coverage([], samples[:-1] + [samples[0]] * 50)["evaluation"] == "blocked"
    assert {
        "centroid_lat",
        "centroid_lon",
        "incident_id",
        "evidence_id",
        "distance_km",
        "non_wildfire_cause",
        "nearest_industrial_site_km",
        "inside_during_interval",
    }.isdisjoint(PREDICTOR_FIELDS)
