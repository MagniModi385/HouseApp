"""project climate (material guidance, Phase 11)

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-18

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # "none" means the user has not chosen a climate yet
    op.add_column(
        "projects",
        sa.Column("climate", sa.String(16), nullable=False, server_default="none"),
    )


def downgrade() -> None:
    op.drop_column("projects", "climate")
