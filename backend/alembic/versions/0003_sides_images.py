"""sides and images

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-18

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _now() -> sa.TextClause:
    return sa.text("now()")


def upgrade() -> None:
    op.create_table(
        "sides",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=16), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False, server_default="photo"),
        sa.Column("copy_of_side_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("manual_width_m", sa.Float(), nullable=True),
        sa.Column("manual_height_m", sa.Float(), nullable=True),
        sa.Column("manual_openings_m2", sa.Float(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["copy_of_side_id"], ["sides.id"], ondelete="SET NULL"),
        sa.UniqueConstraint("project_id", "name", name="uq_sides_project_name"),
    )
    op.create_index("ix_sides_project_id", "sides", ["project_id"])

    op.create_table(
        "images",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("project_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("side_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("original_key", sa.String(length=512), nullable=False),
        sa.Column("working_key", sa.String(length=512), nullable=False),
        sa.Column("thumb_key", sa.String(length=512), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("original_width", sa.Integer(), nullable=False),
        sa.Column("original_height", sa.Integer(), nullable=False),
        sa.Column("focal_35mm", sa.Float(), nullable=True),
        sa.Column("phash", sa.String(length=16), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="checking"),
        sa.Column(
            "check_result",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["side_id"], ["sides.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_images_project_id", "images", ["project_id"])
    op.create_index("ix_images_side_id", "images", ["side_id"])


def downgrade() -> None:
    op.drop_index("ix_images_side_id", table_name="images")
    op.drop_index("ix_images_project_id", table_name="images")
    op.drop_table("images")
    op.drop_index("ix_sides_project_id", table_name="sides")
    op.drop_table("sides")
