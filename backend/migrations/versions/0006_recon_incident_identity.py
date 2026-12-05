"""Use the stable cluster identity across repeated source snapshots."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
predicate = sa.text("state IN ('PLANNED','ENROUTE','SWEEPING','RETURNING','HOLDING')")


def replace(columns):
    name = "uq_recon_one_active_mission_per_incident"
    op.drop_index(name, table_name="recon_missions")
    op.create_index(
        name, "recon_missions", columns, unique=True, postgresql_where=predicate
    )


def upgrade():
    replace(["cluster_id"])


def downgrade():
    replace(["run_id", "cluster_id"])
