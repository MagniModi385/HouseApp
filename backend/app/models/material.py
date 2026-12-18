import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Float, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Material(Base):
    """A catalogue entry (plan 5.1). Money is in minor units (paise).

    The seed rates are sample values (D2): `rates_source` says so until real ones are loaded.
    """

    __tablename__ = "materials"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    slug: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    applicable_labels: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    # coverage | area | pieces | length | count   (plan 5.5)
    calc_method: Mapped[str] = mapped_column(String(12), nullable=False)
    unit: Mapped[str] = mapped_column(String(16), nullable=False)  # what is bought: L, kg, m2, box
    coverage_m2_per_unit_per_coat: Mapped[float | None] = mapped_column(Float, nullable=True)
    default_coats: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    piece_w_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    piece_h_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    pieces_per_box: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # extra tile sizes a user may pick: [{key, label, piece_w_m, piece_h_m, pieces_per_box}]
    tile_sizes: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    sheet_area_m2: Mapped[float | None] = mapped_column(Float, nullable=True)
    # [{size, price_minor}] in `unit`
    pack_sizes: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    rate_per_unit_minor: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    wastage_pct: Mapped[float] = mapped_column(
        Float, nullable=False, default=10.0, server_default="10"
    )
    labour_unit: Mapped[str] = mapped_column(
        String(8), nullable=False, default="m2", server_default="m2"
    )  # m2 | m | piece
    labour_rate_minor: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    accessories: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )  # slugs
    durability_years: Mapped[int | None] = mapped_column(Integer, nullable=True)
    maintenance: Mapped[str | None] = mapped_column(Text, nullable=True)
    suitability: Mapped[str | None] = mapped_column(Text, nullable=True)
    weight_kg_m2: Mapped[float | None] = mapped_column(Float, nullable=True)
    texture_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    texture_size_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    swatch_hex: Mapped[str | None] = mapped_column(String(7), nullable=True)
    # named shades a user can pick: [{name, hex}]
    colours: Mapped[list] = mapped_column(
        JSONB, nullable=False, default=list, server_default=text("'[]'::jsonb")
    )
    region_code: Mapped[str] = mapped_column(
        String(16), nullable=False, default="IN", server_default="IN"
    )
    rates_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    rates_source: Mapped[str] = mapped_column(
        String(64), nullable=False, default="sample", server_default="sample"
    )
    active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default="true"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
