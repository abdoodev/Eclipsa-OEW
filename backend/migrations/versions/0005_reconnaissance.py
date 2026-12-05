"""Persist transparent UAV reconnaissance assessments and simulations."""

from pathlib import Path

from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade() -> None:
    for statement in Path(__file__).with_suffix(".sql").read_text().split(";"):
        if statement.strip():
            op.get_bind().exec_driver_sql(statement)


def downgrade() -> None:
    for table in (
        "recon_telemetry",
        "recon_events",
        "recon_missions",
        "recon_assessments",
        "recon_profiles",
        "recon_depots",
    ):
        op.drop_table(table)
