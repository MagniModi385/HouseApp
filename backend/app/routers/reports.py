"""PDF reports (plan P9.1, P9.3, P9.4)."""

import re
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.dependencies.auth import CurrentUser, DbSession, OwnedProject, OwnedReport, OwnedVariant
from app.errors import AppError
from app.models.job import Job
from app.models.report import Report
from app.models.variant import Variant
from app.schemas.report import DownloadRead, ReportRead
from app.services.job_limits import check_room
from app.storage import Storage, get_storage

router = APIRouter(tags=["reports"])
StorageDep = Annotated[Storage, Depends(get_storage)]
LINK_SECONDS = 900


def _read(report: Report, variant_name: str) -> ReportRead:
    return ReportRead(
        id=report.id,
        variant_id=report.variant_id,
        variant_name=variant_name,
        job_id=report.job_id,
        status=report.status,
        size_bytes=report.size_bytes,
        error_code=report.error_code,
        created_at=report.created_at,
    )


@router.post("/variants/{variant_id}/report", status_code=202, response_model=ReportRead)
def make_report(variant: OwnedVariant, user: CurrentUser, db: DbSession) -> ReportRead:
    """Start a new report. A report still being made for this design is returned instead."""
    waiting = db.execute(
        select(Report)
        .where(Report.variant_id == variant.id, Report.status.in_(("queued", "running")))
        .order_by(Report.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()
    if waiting is not None:
        return _read(waiting, variant.name)
    check_room(db, user.id)
    report = Report(variant_id=variant.id)
    db.add(report)
    db.flush()
    job = Job(
        type="report",
        owner_id=user.id,
        project_id=variant.project_id,
        payload={"report_id": str(report.id)},
    )
    db.add(job)
    db.flush()
    report.job_id = job.id
    db.commit()
    db.refresh(report)
    return _read(report, variant.name)


@router.get("/projects/{project_id}/reports", response_model=list[ReportRead])
def list_reports(project: OwnedProject, db: DbSession) -> list[ReportRead]:
    rows = db.execute(
        select(Report, Variant.name)
        .join(Variant, Variant.id == Report.variant_id)
        .where(Variant.project_id == project.id)
        .order_by(Report.created_at.desc())
    )
    return [_read(report, name) for report, name in rows]


@router.get("/reports/{report_id}/download", response_model=DownloadRead)
def download_report(report: OwnedReport, db: DbSession, storage: StorageDep) -> DownloadRead:
    if report.status != "succeeded" or not report.key:
        raise AppError(409, "REPORT_NOT_READY", "The report is not ready yet")
    variant = db.get_one(Variant, report.variant_id)
    safe = re.sub(r"[^A-Za-z0-9_-]+", "-", variant.name).strip("-") or "design"
    filename = f"houseapp-report-{safe}-{report.created_at:%Y-%m-%d}.pdf"
    return DownloadRead(url=storage.presign_get(report.key, LINK_SECONDS), filename=filename)
