import uuid

from app.models.job import Job


def _add_job(db_session, owner_id=None, **overrides) -> Job:
    job = Job(type=overrides.pop("type", "noop"), owner_id=owner_id, **overrides)
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)
    return job


def _owner_id(account) -> uuid.UUID:
    return uuid.UUID(account["user"]["id"])


def test_get_job(client, db_session, register):
    me = register()
    job = _add_job(db_session, _owner_id(me))
    response = client.get(f"/api/v1/jobs/{job.id}", headers=me["headers"])
    assert response.status_code == 200
    body = response.json()
    assert body["id"] == str(job.id)
    assert body["type"] == "noop"
    assert body["status"] == "queued"
    assert body["attempts"] == 0


def test_get_missing_job_returns_404(client, register):
    me = register()
    response = client.get(f"/api/v1/jobs/{uuid.uuid4()}", headers=me["headers"])
    assert response.status_code == 404
    assert response.json()["error_code"] == "JOB_NOT_FOUND"


def test_jobs_need_a_signed_in_user(client, db_session, register):
    me = register()
    job = _add_job(db_session, _owner_id(me))
    response = client.get(f"/api/v1/jobs/{job.id}")
    assert response.status_code == 401
    assert response.json()["error_code"] == "NOT_AUTHENTICATED"


def test_another_users_job_is_not_found(client, db_session, register):
    owner, other = register(), register()
    job = _add_job(db_session, _owner_id(owner))
    assert client.get(f"/api/v1/jobs/{job.id}", headers=other["headers"]).status_code == 404
    assert client.post(f"/api/v1/jobs/{job.id}/cancel", headers=other["headers"]).status_code == 404
    db_session.refresh(job)
    assert job.status == "queued"


def test_a_job_without_an_owner_is_not_visible_to_users(client, db_session, register):
    me = register()
    job = _add_job(db_session)
    assert client.get(f"/api/v1/jobs/{job.id}", headers=me["headers"]).status_code == 404


def test_cancel_queued_job(client, db_session, register):
    me = register()
    job = _add_job(db_session, _owner_id(me))
    response = client.post(f"/api/v1/jobs/{job.id}/cancel", headers=me["headers"])
    assert response.status_code == 200
    assert response.json()["status"] == "cancelled"


def test_cancel_finished_job_returns_409(client, db_session, register):
    me = register()
    job = _add_job(db_session, _owner_id(me), status="succeeded")
    response = client.post(f"/api/v1/jobs/{job.id}/cancel", headers=me["headers"])
    assert response.status_code == 409
    assert response.json()["error_code"] == "JOB_NOT_CANCELLABLE"
