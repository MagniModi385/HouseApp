"""The `report` job (plan P9.1): bring previews and estimate up to date, then make the PDF."""

from __future__ import annotations

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.job_errors import JobError, NonRetryableJobError
from app.models.image import Image
from app.models.job import Job
from app.models.project import Project
from app.models.report import Report
from app.models.variant import Variant
from app.services import estimates
from app.services.render.job import ensure_render
from app.services.report.builder import build_context, render_pdf
from app.storage import get_storage

logger = logging.getLogger("houseapp.report")


def _fail(session: Session, report: Report, code: str) -> None:
    report.status = "failed"
    report.error_code = code
    session.commit()


def report_job_handler(session: Session, job: Job) -> dict:
    report = session.get(Report, uuid.UUID(job.payload["report_id"]))
    if report is None:
        return {"skipped": "report deleted"}
    variant = session.get(Variant, report.variant_id)
    project = session.get(Project, variant.project_id) if variant else None
    if variant is None or project is None or project.deleted_at is not None:
        return {"skipped": "design or project deleted"}

    report.status = "running"
    session.commit()
    try:
        storage = get_storage()
        images = list(
            session.execute(
                select(Image)
                .where(Image.project_id == project.id, Image.status != "rejected")
                .order_by(Image.created_at)
            ).scalars()
        )
        renders = {}
        for image in images:  # a stale or missing preview is made now
            render = ensure_render(session, variant, image, "left")
            if render is not None:
                renders[image.id] = render
        computed = estimates.compute(session, project, variant)
        estimate, _created = estimates.save(session, variant, computed)

        context = build_context(session, storage, project, variant, estimate, renders)
        pdf = render_pdf(context)
        key = f"reports/{project.id}/{variant.id}/{report.id}.pdf"
        storage.put_bytes(key, pdf, "application/pdf")
    except NonRetryableJobError:
        raise
    except Exception as exc:
        session.rollback()
        report = session.get(Report, report.id)
        if report is not None and job.attempts >= job.max_attempts:
            _fail(session, report, "REPORT_FAILED")
        logger.exception("report failed")
        raise JobError(str(exc)[:300] or exc.__class__.__name__) from exc

    report.status = "succeeded"
    report.key = key
    report.size_bytes = len(pdf)
    report.estimate_id = estimate.id
    report.render_ids = [str(r.id) for r in renders.values()]
    report.error_code = None
    session.commit()
    return {"report_id": str(report.id), "bytes": len(pdf), "pages_photos": len(context["photos"])}
