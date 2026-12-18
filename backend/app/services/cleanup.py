"""Cleanup after a project is deleted (plan P2.4): remove every stored file of the project.

Photos, previews and reports are removed from storage. The rows stay (the project is only
soft-deleted), so the files are the part that must not be left behind.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.image import Image
from app.models.job import Job
from app.models.render import Render
from app.models.report import Report
from app.models.variant import Variant
from app.storage import get_storage

logger = logging.getLogger("houseapp.cleanup")


def cleanup_project_handler(session: Session, job: Job) -> dict:
    if job.project_id is None:
        return {"files_deleted": 0}
    storage = get_storage()
    keys: list[str] = []
    for image in session.execute(select(Image).where(Image.project_id == job.project_id)).scalars():
        keys += [image.original_key, image.working_key, image.thumb_key]
    variant_ids = list(
        session.execute(select(Variant.id).where(Variant.project_id == job.project_id)).scalars()
    )
    if variant_ids:
        keys += [
            k
            for k in session.execute(
                select(Render.key).where(
                    Render.variant_id.in_(variant_ids), Render.key.is_not(None)
                )
            ).scalars()
        ]
        keys += [
            k
            for k in session.execute(
                select(Report.key).where(
                    Report.variant_id.in_(variant_ids), Report.key.is_not(None)
                )
            ).scalars()
        ]
    deleted = 0
    for key in dict.fromkeys(k for k in keys if k):
        try:
            storage.delete(key)
            deleted += 1
        except Exception:
            logger.warning("could not delete %s", key, exc_info=True)
    return {"project_id": str(job.project_id), "files_deleted": deleted}
