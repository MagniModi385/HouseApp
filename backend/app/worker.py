"""Background worker over the Postgres job queue (ADR-004).

Run with: python -m app.worker
"""

from __future__ import annotations

import argparse
import logging
import os
import signal
import socket
import threading
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from app.config import get_settings
from app.db.session import SessionLocal, engine
from app.logging import configure_logging
from app.models.job import Job
from app.services.cleanup import cleanup_project_handler

logger = logging.getLogger("houseapp.worker")

POLL_INTERVAL_SECONDS = 2.0
HEARTBEAT_INTERVAL_SECONDS = 10.0
REAPER_INTERVAL_SECONDS = 30.0
STALE_HEARTBEAT_SECONDS = 120
MAX_BACKOFF_SECONDS = 60

JobHandler = Callable[[Session, Job], dict | None]
SessionFactory = Callable[[], Session]


class JobError(Exception):
    """A failed job; the worker retries it until `max_attempts`."""

    error_code = "JOB_FAILED"
    retryable = True


class NonRetryableJobError(JobError):
    """A failure that retrying cannot fix (bad payload, unknown type, ...)."""

    retryable = False


class UnknownJobTypeError(NonRetryableJobError):
    error_code = "UNKNOWN_JOB_TYPE"


def _now() -> datetime:
    return datetime.now(UTC)


def claim_job(session: Session, worker_id: str) -> Job | None:
    """Take the oldest ready job, skipping rows locked by other workers."""
    stmt = (
        select(Job)
        .where(Job.status == "queued", Job.run_after <= _now())
        .order_by(Job.created_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    job = session.execute(stmt).scalar_one_or_none()
    if job is None:
        return None
    job.status = "running"
    job.locked_by = worker_id
    job.attempts += 1
    job.heartbeat_at = _now()
    job.updated_at = _now()
    session.commit()
    return job


def reap_stale_jobs(session: Session, stale_after_seconds: int = STALE_HEARTBEAT_SECONDS) -> int:
    """Handle running jobs whose worker has stopped sending heartbeats.

    A job that still has attempts left goes back to the queue. A job that has used
    all its attempts is marked failed (`WORKER_LOST`): without this, a job that
    kills its worker (for example by running out of memory) would be re-queued
    for ever.
    """
    cutoff = _now() - timedelta(seconds=stale_after_seconds)
    stale = (Job.status == "running", Job.heartbeat_at < cutoff)
    exhausted = session.execute(
        update(Job)
        .where(*stale, Job.attempts >= Job.max_attempts)
        .values(
            status="failed",
            error_code="WORKER_LOST",
            error_message="The worker stopped sending heartbeats and no attempts are left",
            locked_by=None,
            heartbeat_at=None,
            updated_at=_now(),
        )
    )
    requeued = session.execute(
        update(Job)
        .where(*stale)
        .values(
            status="queued",
            locked_by=None,
            heartbeat_at=None,
            updated_at=_now(),
        )
    )
    session.commit()
    return (exhausted.rowcount or 0) + (requeued.rowcount or 0)


def noop_handler(_session: Session, _job: Job) -> dict:
    return {"ok": True}


def job_cancelled(session: Session, job: Job) -> bool:
    """For handlers: True once the job was cancelled, so long work can stop early."""
    session.refresh(job)
    return job.status == "cancelled"


DEFAULT_HANDLERS: dict[str, JobHandler] = {
    "noop": noop_handler,
    "cleanup_project": cleanup_project_handler,
}


def _finish(session: Session, job: Job, worker_id: str, values: dict) -> bool:
    """Write the outcome only if this worker still owns the running job.

    If the job was cancelled, or re-queued by the reaper and picked up by another
    worker while this one was busy, the outcome is discarded instead of
    overwriting the newer state.
    """
    result = session.execute(
        update(Job)
        .where(Job.id == job.id, Job.status == "running", Job.locked_by == worker_id)
        .values(**values)
    )
    applied = result.rowcount == 1
    session.commit()
    session.refresh(job)
    if not applied:
        logger.warning("job %s is no longer owned by this worker; outcome discarded", job.id)
    return applied


def _finish_success(session: Session, job: Job, worker_id: str, result: dict | None) -> None:
    _finish(
        session,
        job,
        worker_id,
        {
            "status": "succeeded",
            "result": result or {},
            "error_code": None,
            "error_message": None,
            "locked_by": None,
            "heartbeat_at": None,
            "updated_at": _now(),
        },
    )


def _finish_failure(session: Session, job: Job, worker_id: str, exc: Exception) -> None:
    retryable = bool(getattr(exc, "retryable", True))
    values: dict = {
        "error_code": getattr(exc, "error_code", "JOB_FAILED"),
        "error_message": str(exc)[:1000] or exc.__class__.__name__,
        "locked_by": None,
        "heartbeat_at": None,
        "updated_at": _now(),
    }
    if not retryable or job.attempts >= job.max_attempts:
        values["status"] = "failed"
    else:
        backoff = min(2 ** (job.attempts - 1), MAX_BACKOFF_SECONDS)
        values["status"] = "queued"
        values["run_after"] = _now() + timedelta(seconds=backoff)
    _finish(session, job, worker_id, values)


def run_once(
    session_factory: SessionFactory,
    worker_id: str,
    handlers: dict[str, JobHandler],
) -> Job | None:
    """Claim and run one job. Returns the job, or None when the queue is empty."""
    session = session_factory()
    stop_heartbeat = threading.Event()
    heartbeat_thread: threading.Thread | None = None
    try:
        job = claim_job(session, worker_id)
        if job is None:
            return None

        def beat() -> None:
            while not stop_heartbeat.wait(HEARTBEAT_INTERVAL_SECONDS):
                hb_session = session_factory()
                try:
                    hb_session.execute(
                        update(Job)
                        .where(Job.id == job.id, Job.status == "running")
                        .values(heartbeat_at=_now())
                    )
                    hb_session.commit()
                except Exception:
                    logger.warning("heartbeat failed", exc_info=True)
                    hb_session.rollback()
                finally:
                    hb_session.close()

        heartbeat_thread = threading.Thread(target=beat, daemon=True)
        heartbeat_thread.start()

        try:
            handler = handlers.get(job.type)
            if handler is None:
                raise UnknownJobTypeError(f"unknown job type: {job.type}")
            result = handler(session, job)
        except Exception as exc:
            session.rollback()
            session.refresh(job)
            _finish_failure(session, job, worker_id, exc)
        else:
            _finish_success(session, job, worker_id, result)
        return job
    finally:
        stop_heartbeat.set()
        if heartbeat_thread is not None:
            heartbeat_thread.join(timeout=1.0)
        session.close()


def run_worker(poll_interval: float = POLL_INTERVAL_SECONDS) -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    worker_id = f"{socket.gethostname()}-{os.getpid()}-{uuid.uuid4().hex[:8]}"
    handlers: dict[str, JobHandler] = dict(DEFAULT_HANDLERS)
    stop = threading.Event()

    def handle_signal(_signum, _frame) -> None:
        logger.info("shutdown signal received; finishing current job")
        stop.set()

    signal.signal(signal.SIGINT, handle_signal)
    signal.signal(signal.SIGTERM, handle_signal)

    session_factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    logger.info("worker started: %s", worker_id)

    last_reap = 0.0
    while not stop.is_set():
        now = time.monotonic()
        if now - last_reap >= REAPER_INTERVAL_SECONDS:
            try:
                with SessionLocal() as reaper_session:
                    requeued = reap_stale_jobs(reaper_session)
                if requeued:
                    logger.info("re-queued %s stale job(s)", requeued)
            except Exception:
                logger.warning("reaper failed", exc_info=True)
            last_reap = now

        try:
            job = run_once(session_factory, worker_id, handlers)
        except Exception:
            logger.warning("worker loop error", exc_info=True)
            job = None

        if job is None:
            stop.wait(poll_interval)

    logger.info("worker stopped")


def main() -> None:
    parser = argparse.ArgumentParser(description="HouseApp background worker")
    parser.add_argument("--once", action="store_true", help="run at most one job then exit")
    args = parser.parse_args()

    if args.once:
        configure_logging(get_settings().log_level)
        session_factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
        job = run_once(session_factory, "once", dict(DEFAULT_HANDLERS))
        print({"job_id": str(job.id), "status": job.status} if job else "no jobs")
        return

    run_worker()


if __name__ == "__main__":
    main()
