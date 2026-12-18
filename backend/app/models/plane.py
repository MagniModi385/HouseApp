import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Plane(Base):
    """A flat wall in a photo: four corners in working-image pixels (plan 5.1, 5.4)."""

    __tablename__ = "planes"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    image_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("images.id", ondelete="CASCADE"), nullable=False, index=True
    )
    side_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sides.id", ondelete="SET NULL"), nullable=True, index=True
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False, default="Wall")
    # [[x, y] x 4], top-left, top-right, bottom-right, bottom-left
    corners: Mapped[list] = mapped_column(JSONB, nullable=False)
    homography: Mapped[list | None] = mapped_column(JSONB, nullable=True)
    rect_w: Mapped[float] = mapped_column(Float, nullable=False)
    rect_h: Mapped[float] = mapped_column(Float, nullable=False)
    # what the user entered: method, width_m, height_m, references
    calibration: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    scale_x: Mapped[float | None] = mapped_column(Float, nullable=True)  # metres per unit
    scale_y: Mapped[float | None] = mapped_column(Float, nullable=True)
    uncertainty_x: Mapped[float | None] = mapped_column(Float, nullable=True)
    uncertainty_y: Mapped[float | None] = mapped_column(Float, nullable=True)
    # uncalibrated | calibrated
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="uncalibrated", server_default="uncalibrated"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )
