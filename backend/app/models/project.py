import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Project(Base):
    """A renovation project (plan §5.1). `version` is for optimistic locking (§5.7)."""

    __tablename__ = "projects"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    storeys: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    region_code: Mapped[str] = mapped_column(
        String(16), nullable=False, default="IN", server_default="IN"
    )
    currency: Mapped[str] = mapped_column(
        String(3), nullable=False, default="INR", server_default="INR"
    )
    # imperial = sq ft and feet first (D1: India); metric = m2 and m first
    display_units: Mapped[str] = mapped_column(
        String(16), nullable=False, default="imperial", server_default="imperial"
    )
    surface_condition: Mapped[str] = mapped_column(
        String(24), nullable=False, default="painted_good", server_default="painted_good"
    )
    # none (not chosen) | coastal | heavy_rain | hot_dry | cold: drives the material guidance (P11)
    climate: Mapped[str] = mapped_column(
        String(16), nullable=False, default="none", server_default="none"
    )
    contingency_pct: Mapped[float] = mapped_column(
        Float, nullable=False, default=5.0, server_default="5"
    )
    # Sample GST values (D1, D2): to confirm with an accountant
    tax_pct_material: Mapped[float] = mapped_column(
        Float, nullable=False, default=18.0, server_default="18"
    )
    tax_pct_labour: Mapped[float] = mapped_column(
        Float, nullable=False, default=18.0, server_default="18"
    )
    scaffolding_mode: Mapped[str] = mapped_column(
        String(16), nullable=False, default="none", server_default="none"
    )
    # Money is stored in minor units (paise)
    scaffolding_rate_minor: Mapped[int] = mapped_column(
        BigInteger, nullable=False, default=0, server_default="0"
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default="1")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
