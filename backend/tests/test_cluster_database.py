"""Exercise snapshot persistence, provenance and the read-only contract."""

from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.clustering.algorithm import Parameters
from app.clustering.service import execute
from app.core.config import settings
from app.db.models import Candidate, ClusterAssignment, ClusterRun, Detection, Raw
from app.db.session import session
from app.ingestion.service import ingest
from app.ingestion.sources import Local
from app.main import app


def test_snapshots_and_api(db: Session, tmp_path: Path, admin_auth) -> None:
    cfg = settings().model_copy(update={"report_dir": tmp_path})
    path = tmp_path / "thermal.csv"
    source = Local(tmp_path, path.name, "fixture", "detection")
    header = "detection_id,latitude,longitude,acq_time,frp_mw\n"
    path.write_text(
        header + "a,36,4,0,10\nb,36,4.001,5,\nc,36,4.002,10,20\nd,36,4,86400,1\n"
    )
    assert ingest(db, source, cfg).accepted_records == 4
    params = Parameters(min_samples=3)
    original, reused = execute(db, "fixture", params)
    db.commit()
    assert not reused and original.summary["noise_count"] == 1
    same, reused = execute(db, "fixture", params)
    assert reused and same.run_id == original.run_id
    assert db.scalar(select(func.count()).select_from(Candidate)) == 1
    assert db.scalar(select(func.count()).select_from(ClusterAssignment)) == 4
    assert db.scalar(select(func.count()).select_from(ClusterRun)) == 1
    assert db.scalar(select(func.count()).select_from(Raw)) == 4
    assert db.scalar(select(func.count()).select_from(Detection)) == 4
    assert db.scalar(select(func.ST_SRID(Candidate.geom))) == 4326

    path.write_text(header + "e,36,4,86401,1\nf,36,4,86402,1\n")
    ingest(db, source, cfg)
    refreshed, reused = execute(db, "fixture", params)
    db.commit()
    assert not reused and refreshed.summary["cluster_count"] == 2
    sparse, _ = execute(db, "fixture", Parameters(min_samples=10))
    db.commit()
    assert sparse.summary["noise_count"] == 6 and sparse.summary["cluster_count"] == 0

    app.dependency_overrides[session] = lambda: db
    try:
        client = TestClient(app, base_url="http://testserver/api/v1/")
        assert client.get("clustering/runs?source=fixture").json()["total"] == 3
        assert client.get("clusters").json()["total"] == 0
        assert client.get("clusters?limit=0").status_code == 422
        assert client.get("clusters?source=missing").status_code == 404
        assert client.post("clusters").status_code == 405
        old = client.get(f"clusters?run_id={original.run_id}").json()
        assert old["total"] == 1
        item = old["items"][0]
        assert item["kind"] == "candidate_thermal_cluster"
        assert "wildfire" not in str(item).lower()
        assert item["run"]["parameters"]["min_samples"] == 3
        assert item["mean_frp_mw"] == 15 and item["frp_count"] == 2
        url = f"clusters/{item['cluster_id']}"
        assert client.get(url).status_code == 404
        detail = client.get(url, params={"run_id": str(refreshed.run_id)}).json()
        assert [m["detection_id"] for m in detail["members"]] == ["a", "b", "c"]
        pages = [
            client.get(
                "clusters",
                params={"run_id": str(refreshed.run_id), "limit": 1, "offset": i},
            ).json()
            for i in range(2)
        ]
        assert pages[0]["total"] == 2 and pages[0]["items"] != pages[1]["items"]
    finally:
        app.dependency_overrides.pop(session)
