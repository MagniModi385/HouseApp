"""Cleanup after a project is deleted (plan P2.4).

Stored files (photos, renders, reports) arrive in Phase 3 onwards; this handler will
delete them. Until then there is nothing to remove, but the job already runs, so the
delete flow is complete and tested.
"""

from sqlalchemy.orm import Session

from app.models.job import Job


def cleanup_project_handler(_session: Session, job: Job) -> dict:
    return {"project_id": str(job.project_id), "files_deleted": 0}
