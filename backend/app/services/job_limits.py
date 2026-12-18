"""A cap on waiting work, so a stuck screen or a script cannot fill the queue (plan 12)."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import AppError
from app.models.job import Job

HEAVY_TYPES = ("render", "report")


def check_room(db: Session, owner_id: uuid.UUID, wanted: int = 1) -> None:
    """Refuse (429) when the user already has too many preview or report jobs open."""
    open_jobs = db.scalar(
        select(func.count())
        .select_from(Job)
        .where(
            Job.owner_id == owner_id,
            Job.type.in_(HEAVY_TYPES),
            Job.status.in_(("queued", "running")),
        )
    )
    if (open_jobs or 0) + wanted > get_settings().max_open_jobs_per_user:
        raise AppError(
            429,
            "TOO_MANY_OPEN_JOBS",
            "Too many previews or reports are being made. Wait for them to finish",
        )
