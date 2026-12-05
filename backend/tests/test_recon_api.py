from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.api import recon, recon_support
from app.db.models import Detection, ReconEvent
from app.db.session import session
from app.main import app
from app.recon import scenario
from app.recon.demo import demonstrate


def test_full_synthetic_api(db, monkeypatch):
    for module in (scenario, recon, recon_support):
        monkeypatch.setattr(module, "demo_enabled", lambda: True)
    scenario.seed(db)
    app.dependency_overrides[session] = lambda: db
    client = TestClient(app, base_url="http://test/api/v1/")
    try:
        result = demonstrate(client)
        assert result["final_state"] == "LANDED"
        assert db.scalar(select(func.count()).select_from(Detection)) == 3
        assert (
            client.get("incidents").json()["items"][0]["assessment"]["reference_status"]
            == "not_evaluated"
        )
        assert client.put("recon/profile", json={}).status_code in (403, 422)
        assert client.get("recon/profile").json()["config"]["lane_overlap"] == 0.2
        assert client.get("recon/depots").json()["items"][0]["synthetic"]
        item = client.get("incidents").json()["items"][0]
        assert (
            client.get(f"incidents/{item['cluster_id']}/ground-support").status_code
            == 200
        )
        assert (
            db.scalar(select(func.count()).select_from(ReconEvent)) == result["events"]
        )
        monkeypatch.setattr(recon_support, "demo_enabled", lambda: False)
        assert (
            client.post(
                f"recon/missions/{result['mission_id']}/demo-input",
                json={"kind": "wind"},
            ).status_code
            == 403
        )
    finally:
        app.dependency_overrides.pop(session)


def test_round_trip_recon_migrations(db):
    cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    cfg.attributes["connection"] = db.connection()
    command.downgrade(cfg, "0004")
    command.upgrade(cfg, "head")
    command.check(cfg)


def test_historical_layers_are_separate():
    c = TestClient(app, base_url="http://test/api/v1/")
    data = c.get("demo/soberanes").json()
    ref = c.get("demo/soberanes/evaluation").json()
    assert len(data["detections"]) == 20
    assert data["incident"]["burned_area"]["burned_area_ha"] > 0
    assert ref["metrics"]["reference_used_for_detection_or_mask"] is False
    assert ref["id"] not in str(data)
