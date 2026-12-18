def test_health_returns_ok(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_ready_when_dependencies_ok(client):
    response = client.get("/ready")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["checks"] == {"database": "ok", "migrations": "ok", "storage": "ok"}


def test_ready_returns_503_when_storage_is_down(client, storage):
    storage.fail_ping = True
    response = client.get("/ready")
    assert response.status_code == 503
    body = response.json()
    assert body["error_code"] == "NOT_READY"
    assert body["details"]["checks"] == {
        "database": "ok",
        "migrations": "ok",
        "storage": "error",
    }


def test_request_id_is_echoed(client):
    response = client.get("/health", headers={"X-Request-ID": "test-request-123"})
    assert response.headers["X-Request-ID"] == "test-request-123"


def test_request_id_is_generated_when_missing(client):
    response = client.get("/health")
    assert response.headers["X-Request-ID"]


def test_ready_returns_503_when_migrations_are_pending(client, db_session):
    from sqlalchemy import text

    db_session.execute(text("UPDATE alembic_version SET version_num = '0000'"))
    db_session.commit()
    try:
        response = client.get("/ready")
        assert response.status_code == 503
        assert response.json()["details"]["checks"]["migrations"] == "pending"
    finally:
        from app.routers.health import _head_revision

        db_session.execute(
            text("UPDATE alembic_version SET version_num = :head"),
            {"head": _head_revision()},
        )
        db_session.commit()
