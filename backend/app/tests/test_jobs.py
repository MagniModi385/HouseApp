import uuid

from app.models.job import Job


def _add_job(db_session, **overrides) -> Job:
    job = Job(type=overrides.pop("type", "noop"), **overrides)
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)
    return job


def test_get_job(client, db_session):
    job = _add_job(db_session)
    response = client.get(f"/api/v1/jobs/{job.id}")
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == str(job.id)
    assert body["type"] == "noop"
    assert body["status"] == "queued"
    assert body["attempts"] == 0


def test_get_missing_job_returns_404(client):
    response = client.get(f"/api/v1/jobs/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json()["error_code"] == "JOB_NOT_FOUND"


def test_cancel_queued_job(client, db_session):
    job = _add_job(db_session)
    response = client.post(f"/api/v1/jobs/{job.id}/cancel")
    assert response.status_code == 200
    assert response.json()["status"] == "cancelled"


def test_cancel_finished_job_returns_409(client, db_session):
    job = _add_job(db_session, status="succeeded")
    response = client.post(f"/api/v1/jobs/{job.id}/cancel")
    assert response.status_code == 409
    assert response.json()["error_code"] == "JOB_NOT_CANCELLABLE"
