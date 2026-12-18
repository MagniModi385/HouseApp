"""materials, variants, assignments

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-18

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _now() -> sa.TextClause:
    return sa.text("now()")


def _stamps() -> list[sa.Column]:
    return [
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=_now()),
    ]


def _json_list(name: str) -> sa.Column:
    return sa.Column(name, postgresql.JSONB, nullable=False, server_default=sa.text("'[]'::jsonb"))


def upgrade() -> None:
    op.create_table(
        "materials",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("slug", sa.String(64), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("category", sa.String(24), nullable=False),
        _json_list("applicable_labels"),
        sa.Column("calc_method", sa.String(12), nullable=False),
        sa.Column("unit", sa.String(16), nullable=False),
        sa.Column("coverage_m2_per_unit_per_coat", sa.Float),
        sa.Column("default_coats", sa.Integer, nullable=False, server_default="1"),
        sa.Column("piece_w_m", sa.Float),
        sa.Column("piece_h_m", sa.Float),
        sa.Column("pieces_per_box", sa.Integer),
        _json_list("tile_sizes"),
        sa.Column("sheet_area_m2", sa.Float),
        _json_list("pack_sizes"),
        sa.Column("rate_per_unit_minor", sa.BigInteger, nullable=False, server_default="0"),
        sa.Column("wastage_pct", sa.Float, nullable=False, server_default="10"),
        sa.Column("labour_unit", sa.String(8), nullable=False, server_default="m2"),
        sa.Column("labour_rate_minor", sa.BigInteger, nullable=False, server_default="0"),
        _json_list("accessories"),
        sa.Column("durability_years", sa.Integer),
        sa.Column("maintenance", sa.Text),
        sa.Column("suitability", sa.Text),
        sa.Column("weight_kg_m2", sa.Float),
        sa.Column("texture_key", sa.String(64)),
        sa.Column("texture_size_m", sa.Float),
        sa.Column("swatch_hex", sa.String(7)),
        _json_list("colours"),
        sa.Column("region_code", sa.String(16), nullable=False, server_default="IN"),
        sa.Column("rates_updated_at", sa.DateTime(timezone=True)),
        sa.Column("rates_source", sa.String(64), nullable=False, server_default="sample"),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.text("true")),
        *_stamps(),
    )
    op.create_index("ix_materials_category", "materials", ["category"])

    op.create_table(
        "variants",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "project_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("projects.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column(
            "copied_from_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("variants.id", ondelete="SET NULL"),
        ),
        *_stamps(),
    )
    op.create_index("ix_variants_project_id", "variants", ["project_id"])

    op.create_table(
        "assignments",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "variant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("variants.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "region_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("regions.id", ondelete="CASCADE"),
        ),
        sa.Column(
            "side_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("sides.id", ondelete="CASCADE"),
        ),
        sa.Column(
            "material_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("materials.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "options", postgresql.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")
        ),
        *_stamps(),
        sa.CheckConstraint(
            "(region_id IS NULL) <> (side_id IS NULL)", name="ck_assignments_one_target"
        ),
    )
    op.create_index("ix_assignments_variant_id", "assignments", ["variant_id"])
    op.create_index("ix_assignments_region_id", "assignments", ["region_id"])
    op.create_index("ix_assignments_side_id", "assignments", ["side_id"])
    op.create_index(
        "uq_assignments_variant_region",
        "assignments",
        ["variant_id", "region_id"],
        unique=True,
        postgresql_where=sa.text("region_id IS NOT NULL"),
    )
    op.create_index(
        "uq_assignments_variant_side",
        "assignments",
        ["variant_id", "side_id"],
        unique=True,
        postgresql_where=sa.text("side_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_table("assignments")
    op.drop_table("variants")
    op.drop_table("materials")
