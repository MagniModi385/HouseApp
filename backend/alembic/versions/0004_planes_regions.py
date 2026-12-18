"""planes and regions

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-18

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _now() -> sa.TextClause:
    return sa.text("now()")


def upgrade() -> None:
    op.create_table(
        "planes",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("image_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("side_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("name", sa.String(length=60), nullable=False),
        sa.Column("corners", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("homography", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("rect_w", sa.Float(), nullable=False),
        sa.Column("rect_h", sa.Float(), nullable=False),
        sa.Column("calibration", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("scale_x", sa.Float(), nullable=True),
        sa.Column("scale_y", sa.Float(), nullable=True),
        sa.Column("uncertainty_x", sa.Float(), nullable=True),
        sa.Column("uncertainty_y", sa.Float(), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="uncalibrated"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.ForeignKeyConstraint(["image_id"], ["images.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["side_id"], ["sides.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_planes_image_id", "planes", ["image_id"])
    op.create_index("ix_planes_side_id", "planes", ["side_id"])

    op.create_table(
        "regions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("image_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("plane_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("label", sa.String(length=24), nullable=False),
        sa.Column("geometry_type", sa.String(length=12), nullable=False),
        sa.Column("points", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("z_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("source", sa.String(length=12), nullable=False, server_default="user"),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column(
            "attributes",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.ForeignKeyConstraint(["image_id"], ["images.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["plane_id"], ["planes.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_regions_image_id", "regions", ["image_id"])
    op.create_index("ix_regions_plane_id", "regions", ["plane_id"])


def downgrade() -> None:
    op.drop_index("ix_regions_plane_id", table_name="regions")
    op.drop_index("ix_regions_image_id", table_name="regions")
    op.drop_table("regions")
    op.drop_index("ix_planes_side_id", table_name="planes")
    op.drop_index("ix_planes_image_id", table_name="planes")
    op.drop_table("planes")
