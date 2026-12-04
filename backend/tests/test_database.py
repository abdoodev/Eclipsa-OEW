import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text

from app.core.config import settings
from app.db import models as m
from app.db.session import session
from app.ingestion.service import ingest
from app.ingestion.sources import Local, mentor
from app.main import app


def count(db, table):
    return db.scalar(select(func.count()).select_from(table))


def test_import_api_and_rollback(db, tmp_path, admin_auth):
    cfg = settings().model_copy(update={"report_dir": tmp_path, "batch_size": 1})
    path = tmp_path / "test.csv"
    path.write_text(
        "detection_id,latitude,longitude,acq_time,confidence,extra\na,36,4,0,high,keep\nb,36,5,0,50,other\nc,99,4,0,low,bad\n"
    )
    adapter = Local(tmp_path, path.name, "fixture", "detection")
    first = ingest(db, adapter, cfg)
    assert (first.accepted_records, first.rejected_records) == (2, 1)
    assert ingest(db, adapter, cfg).duplicate_records == 2
    assert count(db, m.Detection) == 2 and count(db, m.Raw) == 6
    assert (
        db.scalar(select(m.Raw.payload).where(m.Raw.position == 1))["extra"] == "keep"
    )
    assert (
        json.loads((tmp_path / f"{first.run_id}.json").read_text())["records"][-1][
            "outcome"
        ]
        == "rejected"
    )
    path.write_text('detection_id,latitude,longitude,acq_time\nd,36,4,0\n"broken')
    failed = ingest(db, adapter, cfg)
    assert (
        failed.status == "failed"
        and count(db, m.Detection) == 2
        and count(db, m.Raw) == 6
    )
    app.dependency_overrides[session] = lambda: db
    try:
        c = TestClient(app, base_url="http://testserver/api/v1/")
        assert c.get("health/database").status_code == 200
        assert (
            c.get("ingestion/runs/" + str(first.run_id)).json()["accepted_records"] == 2
        )
        assert (
            c.get("detections?limit=1&offset=1").json()["items"][0]["detection_id"]
            == "b"
        )
        assert c.get("detections/a").json()["geometry"]["coordinates"] == [4, 36]
        assert c.get("detections?bbox=3,35,4.5,37&confidence=high").json()["total"] == 1
        assert c.get("detections/missing").status_code == 404
    finally:
        app.dependency_overrides.pop(session)


def test_evolving_event(db, tmp_path):
    cfg = settings().model_copy(update={"report_dir": tmp_path})
    path = tmp_path / "events.json"
    adapter = Local(tmp_path, path.name, "fixture", {"events": "event"})
    row = dict(
        id="e",
        title="event",
        categories=[dict(id="fire", title="Fire")],
        geometry=[dict(date=0, type="Point", coordinates=[4, 36]), {}],
    )
    path.write_text(json.dumps(dict(events=[row])))
    assert ingest(db, adapter, cfg).warning_count == 1
    row["geometry"].append(dict(date=0, type="Point", coordinates=[5, 36]))
    path.write_text(json.dumps(dict(events=[row])))
    assert ingest(db, adapter, cfg).accepted_records == 1
    assert ingest(db, adapter, cfg).duplicate_records == 1
    assert count(db, m.Observation) == 2 and count(db, m.Event) == 1


def test_mentor(db, tmp_path):
    cfg = settings().model_copy(update={"report_dir": tmp_path})
    sources = mentor(cfg.data_dir)
    if not (cfg.data_dir / "track2_earthwatch.zip").exists() and not all(
        (cfg.data_dir / a.filename).exists() for a in sources
    ):
        pytest.skip("Mentor files unavailable")
    first = [ingest(db, a, cfg) for a in sources]
    assert all(
        r.status == "completed"
        and r.accepted_records > 0
        and r.total_records
        == r.accepted_records + r.rejected_records + r.duplicate_records
        for r in first
    )
    tables = [m.Detection, m.Event, m.Observation, m.Environment, m.Zone, m.Depot]
    before = [count(db, t) for t in tables]
    assert all(before)
    assert db.scalar(
        text(
            "select bool_and(ST_SRID(geom)=4326 and ST_IsValid(geom)) from event_geometries"
        )
    )
    second = [ingest(db, a, cfg) for a in mentor(cfg.data_dir)]
    assert all(
        r.status == "completed" and r.accepted_records == 0 and r.duplicate_records > 0
        for r in second
    )
    assert before == [count(db, t) for t in tables]
    assert count(db, m.Raw) == 2 * sum(r.total_records for r in first)
