"""reports

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-18

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    now = sa.text("now()")
    op.create_table(
        "reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "variant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("variants.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("estimate_id", postgresql.UUID(as_uuid=True)),
        sa.Column(
            "render_ids", postgresql.JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column("job_id", postgresql.UUID(as_uuid=True)),
        sa.Column("status", sa.String(12), nullable=False, server_default="queued"),
        sa.Column("key", sa.String(512)),
        sa.Column("size_bytes", sa.BigInteger),
        sa.Column("error_code", sa.String(64)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=now),
    )
    op.create_index("ix_reports_variant_id", "reports", ["variant_id"])


def downgrade() -> None:
    op.drop_table("reports")
