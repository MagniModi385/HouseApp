import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import CurrentUser
from app.errors import AppError
from app.models.job import Job
from app.schemas.job import JobRead

router = APIRouter(prefix="/jobs", tags=["jobs"])

DbSession = Annotated[Session, Depends(get_db)]
CANCELLABLE_STATUSES = ("queued", "running")


def _own_job(db: Session, job_id: uuid.UUID, user: CurrentUser) -> Job:
    """The job, or 404 when it doesn't exist or belongs to someone else."""
    job = db.get(Job, job_id)
    if job is None or job.owner_id != user.id:
        raise AppError(404, "JOB_NOT_FOUND", "Job not found")
    return job


@router.get("/{job_id}", response_model=JobRead)
def get_job(job_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Job:
    return _own_job(db, job_id, user)


@router.post("/{job_id}/cancel", response_model=JobRead)
def cancel_job(job_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Job:
    job = _own_job(db, job_id, user)
    if job.status not in CANCELLABLE_STATUSES:
        raise AppError(409, "JOB_NOT_CANCELLABLE", "Job has already finished")
    job.status = "cancelled"
    job.locked_by = None
    job.heartbeat_at = None
    db.commit()
    db.refresh(job)
    return job
