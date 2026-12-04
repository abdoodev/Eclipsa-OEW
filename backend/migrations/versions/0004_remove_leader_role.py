"""Remove the Team Leader development role and accounts."""

from pathlib import Path

from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade() -> None:
    for statement in Path(__file__).with_suffix(".sql").read_text().split(";"):
        if statement.strip():
            op.execute(statement)


def downgrade() -> None:
    op.drop_constraint("ck_user_accounts_role", "user_accounts", type_="check")
    op.create_check_constraint(
        "ck_user_accounts_role",
        "user_accounts",
        "role IN ('citizen','rescue','leader','admin')",
    )
