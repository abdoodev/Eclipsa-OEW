import secrets

from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select, text

from app.api import operations
from app.core.config import settings
from app.db.models import Detection, Raw
from app.db.session import session
from app.ingestion.service import ingest
from app.ingestion.sources import Local
from app.main import app


def test_guard_and_conflict(db, tmp_path, monkeypatch, admin_auth):
    token = secrets.token_hex(24)
    cfg = settings().model_copy(
        update={"admin_import_token": SecretStr(token), "report_dir": tmp_path}
    )
    path = tmp_path / "detections.csv"
    header = "detection_id,latitude,longitude,acq_time,frp_mw\n"
    path.write_text(header + "x,36,4,0,10\nx,36,4,0,20\n")
    adapter = Local(tmp_path, path.name, "fixture", "detection")
    monkeypatch.setattr(operations, "settings", lambda: cfg)
    monkeypatch.setattr(operations, "mentor", lambda directory: [adapter])
    app.dependency_overrides[session] = lambda: db
    try:
        client = TestClient(app)
        url = "/api/v1/ingestion/import/mentor-dataset"
        assert client.post(url).status_code == 403
        response = client.post(url, headers={"X-Import-Token": token})
        assert response.status_code == 200 and token not in response.text
        result = response.json()[0]
        assert result["duplicate_records"] == 1
        assert db.scalar(select(Detection.frp_mw)) == 10
        assert (
            "different raw payload"
            in db.scalar(select(Raw.issues).where(Raw.position == 2))[-1]
        )
    finally:
        app.dependency_overrides.pop(session)


def test_database_failure_rolls_back(db, tmp_path):
    cfg = settings().model_copy(update={"report_dir": tmp_path, "batch_size": 1})
    db.execute(
        text("ALTER TABLE thermal_detections ADD CHECK (detection_id <> 'fail')")
    )
    db.commit()
    path = tmp_path / "detections.csv"
    path.write_text("detection_id,latitude,longitude,acq_time\nx,36,4,0\nfail,36,4,1\n")
    run = ingest(db, Local(tmp_path, path.name, "fixture", "detection"), cfg)
    assert (
        run.status == "failed" and run.summary["failure"] == "Database operation failed"
    )
    assert db.scalar(select(Detection)) is None and db.scalar(select(Raw)) is None
