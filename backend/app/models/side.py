import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

SIDE_NAMES = ("front", "left", "right", "rear")


class Side(Base):
    """One side of the house (plan 5.1). Phase 5 uses `mode` and the manual sizes."""

    __tablename__ = "sides"
    __table_args__ = (UniqueConstraint("project_id", "name", name="uq_sides_project_name"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(16), nullable=False)
    # photo | copy | manual | excluded
    mode: Mapped[str] = mapped_column(
        String(16), nullable=False, default="photo", server_default="photo"
    )
    copy_of_side_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sides.id", ondelete="SET NULL"), nullable=True
    )
    manual_width_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    manual_height_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    manual_openings_m2: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
