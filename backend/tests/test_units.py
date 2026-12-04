import secrets
from datetime import UTC, date, datetime
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.api.auth import current_user
from app.core.config import Settings
from app.ingestion.normalize import detection, event, zone
from app.ingestion.remote import Eonet, Firms
from app.ingestion.sources import SourceError, csv_rows, json_rows
from app.ingestion.validation import Invalid, confidence, geometry, number, timestamp
from app.main import app


@pytest.mark.parametrize(
    "value",
    [
        "1970-01-01T00:00:00Z",
        "1970-01-01T01:00:00+01:00",
        "1970-01-01 00:00",
        "1970/01/01 00:00:00",
        "1970-01-01",
        0,
        "0.0",
    ],
)
def test_time(value):
    assert timestamp(value) == datetime(1970, 1, 1, tzinfo=UTC)


@pytest.mark.parametrize(
    "v", ["2026-02-30", "01/02/2026", "BAD_TS", None, "9999999999999999"]
)
def test_bad_time(v):
    with pytest.raises(Invalid):
        timestamp(v)


@pytest.mark.parametrize("v", ["NaN", "inf", True, None, ""])
def test_bad_number(v):
    with pytest.raises(Invalid):
        number(v, "test")


@pytest.mark.parametrize("p", [[181, 0], [20, -91], ["NaN", 4], [1], [0, 1, 2]])
def test_bad_point(p):
    with pytest.raises(Invalid):
        geometry("Point", p)


def test_shapes():
    assert geometry("Point", [4, 36]).x == 4
    ring = [[0, 0], [5, 0], [5, 5], [0, 5], [0, 0]]
    hole = [[1, 1], [2, 1], [2, 2], [1, 1]]
    assert geometry("Polygon", [ring, hole]).area == 24.5
    for bad in [ring[:-1], [[0, 0], [1, 1], [0, 1], [1, 0], [0, 0]]]:
        with pytest.raises(Invalid):
            geometry("Polygon", [bad])
    z = zone(
        dict(
            zone_id="z",
            category="c",
            priority="p",
            name="n",
            polygon=[[36, 4], [37, 4], [37, 5], [36, 4]],
        ),
        [],
    )
    from geoalchemy2.shape import to_shape

    assert to_shape(z["geom"]).bounds == (4, 36, 5, 37)


def test_confidence_and_missing():
    assert confidence(" HIGH ") == (None, "high")
    assert confidence("n") == (None, "nominal")
    assert confidence("40") == (40, None)
    with pytest.raises(Invalid):
        confidence(101)
    with pytest.raises(Invalid):
        detection({}, [])
    w = []
    row = detection(
        dict(detection_id="a", latitude=1, longitude=2, acq_time=0, frp_mw="-999"), w
    )
    assert row["frp_mw"] is None and len(w) == 4


def test_readers():
    assert list(csv_rows('x,y\n"a,b",\n')) == [dict(x="a,b", y="")]
    with pytest.raises(SourceError):
        list(csv_rows("x,x\n1,2"))
    meta = {}
    assert list(
        json_rows('{"title":"t","events":[{"other":1}]}', {"events": "event"}, meta)
    )[0].payload == {"other": 1}
    assert meta == {"title": "t"}
    with pytest.raises(SourceError):
        list(json_rows('{"events":[],"events":[]}', {}, {}))
    with pytest.raises(Invalid):
        event(dict(categories=[dict(id="x", title="y")], geometry=[]), [])


def test_api_without_database(admin_auth):
    c = TestClient(app)
    assert c.get("/api/v1/health").status_code == 200
    assert c.get("/openapi.json").json()["paths"]["/api/v1/detections"]
    assert c.post("/api/v1/ingestion/import/mentor-dataset").status_code == 403
    for query in (
        "limit=201",
        "offset=-1",
        "bbox=4,36,2,35",
        "frp_min=5&frp_max=1",
        "start=2026-01-01",
        "confidence=90",
        "unknown=x",
    ):
        assert c.get("/api/v1/detections?" + query).status_code == 422
    for origin, allowed in [
        ("http://localhost:3000", True),
        ("https://unrelated.invalid", False),
    ]:
        r = c.get("/api/v1/health", headers={"Origin": origin})
        assert ("access-control-allow-origin" in r.headers) == allowed


def test_catalog_requires_authentication():
    c = TestClient(app)
    assert c.get("/api/v1/detections").status_code == 401


def test_catalog_rejects_non_admin_users():
    app.dependency_overrides[current_user] = lambda: SimpleNamespace(role="rescue")
    try:
        c = TestClient(app)
        assert c.get("/api/v1/detections").status_code == 403
    finally:
        app.dependency_overrides.pop(current_user, None)


def test_remote(monkeypatch, caplog):
    cfg = Settings(
        _env_file=None,
        firms_api_key="",
        retries=1,
        firms_base_url="https://example.invalid",
        eonet_base_url="https://example.invalid",
    )
    today = date(2026, 1, 1)
    with pytest.raises(SourceError, match="unset"):
        list(Firms(cfg, "VIIRS", "world", today).records())
    key = secrets.token_hex(16)
    from pydantic import SecretStr

    cfg.firms_api_key = SecretStr(key)
    calls = []

    def handler(req):
        calls.append(req)
        if len(calls) == 1:
            return httpx.Response(429, headers={"Retry-After": "2"})
        if req.url.path == "/events":
            return httpx.Response(200, json={"events": []})
        return httpx.Response(
            200, text="latitude,longitude,acq_date,acq_time,frp\n36,4,2026-01-01,0050,2"
        )

    waits = []
    monkeypatch.setattr("app.ingestion.remote.time.sleep", waits.append)
    transport = httpx.MockTransport(handler)
    row = list(Firms(cfg, "VIIRS", "world", today, transport=transport).records())[0]
    assert (
        row.fields["acq_time"].endswith("00:50Z") and row.payload["acq_time"] == "0050"
    )
    assert waits == [2] and key not in caplog.text
    assert not list(Eonet(cfg, today, date(2026, 1, 8), transport).records())
    assert calls[-1].url.params["start"] == "2026-01-08"
