"""Seed the physically separate demo database through the normal ingestion and clustering services."""

from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy.orm import Session

from app.clustering.algorithm import Parameters
from app.clustering.service import execute
from app.core.config import settings
from app.db.session import engine
from app.ingestion.service import ingest
from app.ingestion.sources import Local

DEMO_SOURCE = "synthetic-recon-demo"


def demo_enabled():
    cfg = settings()
    return cfg.recon_demo_enabled and cfg.postgres_db == "oew_recon_demo"


def seed(db):
    if not demo_enabled():
        raise ValueError(
            "The synthetic scenario requires the isolated oew_recon_demo database and RECON_DEMO_ENABLED"
        )
    with TemporaryDirectory() as folder:
        root = Path(folder)
        path = root / "synthetic-recon.csv"
        path.write_text(
            "detection_id,latitude,longitude,acq_time,frp_mw\n"
            "synthetic-A,36.251,-121.646,1700000000,12\n"
            "synthetic-B,36.252,-121.644,1700000100,14\n"
            "synthetic-C,36.250,-121.645,1700000200,16\n"
        )
        ingest(
            db,
            Local(root, path.name, DEMO_SOURCE, "detection"),
            settings().model_copy(update={"report_dir": root}),
        )
        run, _ = execute(db, DEMO_SOURCE, Parameters(min_samples=3))
        db.commit()
        return run.run_id


if __name__ == "__main__":
    with Session(engine()) as db:
        print(seed(db))
