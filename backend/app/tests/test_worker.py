from datetime import UTC, datetime, timedelta

from app.job_errors import JobError, NonRetryableJobError
from app.models.job import Job
from app.worker import (
    claim_job,
    noop_handler,
    reap_stale_jobs,
    run_once,
)


def _add_job(session_factory, **overrides) -> Job:
    with session_factory() as session:
        job = Job(type=overrides.pop("type", "noop"), **overrides)
        session.add(job)
        session.commit()
        session.refresh(job)
        return job


def _fetch(session_factory, job_id) -> Job:
    with session_factory() as session:
        job = session.get(Job, job_id)
        assert job is not None
        return job


def _make_ready_now(session_factory, job_id) -> None:
    with session_factory() as session:
        job = session.get(Job, job_id)
        assert job is not None
        job.run_after = datetime.now(UTC) - timedelta(seconds=1)
        session.commit()


def test_claim_job_marks_running_and_skips_future_jobs(session_factory):
    future = _add_job(session_factory, run_after=datetime.now(UTC) + timedelta(minutes=5))
    ready = _add_job(session_factory)

    with session_factory() as session:
        job = claim_job(session, "worker-1")

    assert job is not None
    assert job.id == ready.id
    assert job.status == "running"
    assert job.attempts == 1
    assert job.locked_by == "worker-1"
    assert job.heartbeat_at is not None
    assert _fetch(session_factory, future.id).status == "queued"


def test_noop_job_succeeds(session_factory):
    job = _add_job(session_factory)
    done = run_once(session_factory, "worker-1", {"noop": noop_handler})
    assert done is not None and done.id == job.id

    stored = _fetch(session_factory, job.id)
    assert stored.status == "succeeded"
    assert stored.result == {"ok": True}
    assert stored.attempts == 1
    assert stored.locked_by is None


def test_run_once_returns_none_when_queue_empty(session_factory):
    assert run_once(session_factory, "worker-1", {"noop": noop_handler}) is None


def test_unknown_type_fails_without_retry(session_factory):
    job = _add_job(session_factory, type="does-not-exist")
    run_once(session_factory, "worker-1", {"noop": noop_handler})

    stored = _fetch(session_factory, job.id)
    assert stored.status == "failed"
    assert stored.error_code == "UNKNOWN_JOB_TYPE"
    assert stored.attempts == 1


def test_retryable_failure_requeues_then_succeeds(session_factory):
    attempts_seen: list[int] = []

    def flaky(_session, job):
        attempts_seen.append(job.attempts)
        if len(attempts_seen) == 1:
            raise JobError("transient")
        return {"ok": True}

    job = _add_job(session_factory)
    run_once(session_factory, "worker-1", {"noop": flaky})

    stored = _fetch(session_factory, job.id)
    assert stored.status == "queued"
    assert stored.error_code == "JOB_FAILED"
    assert stored.attempts == 1

    _make_ready_now(session_factory, job.id)
    run_once(session_factory, "worker-1", {"noop": flaky})

    stored = _fetch(session_factory, job.id)
    assert stored.status == "succeeded"
    assert stored.attempts == 2
    assert stored.error_code is None
    assert attempts_seen == [1, 2]


def test_failure_after_max_attempts_is_final(session_factory):
    def always_fails(_session, _job):
        raise NonRetryableJobError("bad payload")

    job = _add_job(session_factory, max_attempts=3)
    run_once(session_factory, "worker-1", {"noop": always_fails})

    stored = _fetch(session_factory, job.id)
    assert stored.status == "failed"
    assert stored.error_code == "JOB_FAILED"
    assert stored.error_message == "bad payload"


def test_reaper_requeues_stale_running_jobs_only(session_factory):
    stale = _add_job(
        session_factory,
        status="running",
        locked_by="dead-worker",
        heartbeat_at=datetime.now(UTC) - timedelta(minutes=10),
        attempts=1,
    )
    fresh = _add_job(
        session_factory,
        status="running",
        locked_by="live-worker",
        heartbeat_at=datetime.now(UTC),
        attempts=1,
    )

    with session_factory() as session:
        requeued = reap_stale_jobs(session, stale_after_seconds=120)

    assert requeued == 1
    stale_after = _fetch(session_factory, stale.id)
    assert stale_after.status == "queued"
    assert stale_after.locked_by is None
    assert stale_after.heartbeat_at is None
    assert _fetch(session_factory, fresh.id).status == "running"


def test_reaper_fails_a_stale_job_that_has_no_attempts_left(session_factory):
    job = _add_job(
        session_factory,
        status="running",
        locked_by="dead-worker",
        heartbeat_at=datetime.now(UTC) - timedelta(minutes=10),
        attempts=3,
        max_attempts=3,
    )

    with session_factory() as session:
        handled = reap_stale_jobs(session, stale_after_seconds=120)

    assert handled == 1
    stored = _fetch(session_factory, job.id)
    assert stored.status == "failed"
    assert stored.error_code == "WORKER_LOST"
    assert stored.locked_by is None


def test_cancelled_running_job_is_not_overwritten_by_the_worker(session_factory):
    def cancelled_midway(_session, job):
        with session_factory() as other:
            other_job = other.get(Job, job.id)
            other_job.status = "cancelled"
            other_job.locked_by = None
            other_job.heartbeat_at = None
            other.commit()
        return {"ok": True}

    job = _add_job(session_factory)
    run_once(session_factory, "worker-1", {"noop": cancelled_midway})

    stored = _fetch(session_factory, job.id)
    assert stored.status == "cancelled"
    assert stored.result is None


def test_job_cancelled_helper_sees_a_cancel(session_factory):
    from app.worker import job_cancelled

    seen: list[bool] = []

    def checks_for_cancel(session, job):
        seen.append(job_cancelled(session, job))
        with session_factory() as other:
            other_job = other.get(Job, job.id)
            other_job.status = "cancelled"
            other.commit()
        seen.append(job_cancelled(session, job))
        return {}

    _add_job(session_factory)
    run_once(session_factory, "worker-1", {"noop": checks_for_cancel})
    assert seen == [False, True]
