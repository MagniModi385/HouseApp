import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.errors import AppError
from app.models.job import Job
from app.schemas.job import JobRead

router = APIRouter(prefix="/jobs", tags=["jobs"])

DbSession = Annotated[Session, Depends(get_db)]
CANCELLABLE_STATUSES = ("queued", "running")


@router.get("/{job_id}", response_model=JobRead)
def get_job(job_id: uuid.UUID, db: DbSession) -> Job:
    job = db.get(Job, job_id)
    if job is None:
        raise AppError(404, "JOB_NOT_FOUND", "Job not found")
    return job


@router.post("/{job_id}/cancel", response_model=JobRead)
def cancel_job(job_id: uuid.UUID, db: DbSession) -> Job:
    job = db.get(Job, job_id)
    if job is None:
        raise AppError(404, "JOB_NOT_FOUND", "Job not found")
    if job.status not in CANCELLABLE_STATUSES:
        raise AppError(409, "JOB_NOT_CANCELLABLE", "Job has already finished")
    job.status = "cancelled"
    job.locked_by = None
    job.heartbeat_at = None
    db.commit()
    db.refresh(job)
    return job
