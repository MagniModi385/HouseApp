import hashlib
from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from app.routers.auth import COOKIE_PATH, REFRESH_COOKIE
from app.services import auth_service

PASSWORD = "correct horse battery"


def _cookie(client) -> str | None:
    return client.cookies.get(REFRESH_COOKIE, path=COOKIE_PATH)


def _refresh_with(client, raw: str):
    """Call /auth/refresh with exactly this cookie value (not whatever the jar holds)."""
    client.cookies.clear()
    return client.post("/api/v1/auth/refresh", headers={"Cookie": f"{REFRESH_COOKIE}={raw}"})


def _token_hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def test_register_returns_a_token_and_sets_a_safe_cookie(client):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "Alice@Example.com", "password": PASSWORD, "name": " Alice "},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 15 * 60
    assert body["user"]["email"] == "alice@example.com"
    assert body["user"]["name"] == "Alice"
    assert body["user"]["is_admin"] is False
    assert PASSWORD not in response.text
    assert "password" not in body["user"]

    cookie = response.headers["set-cookie"].lower()
    assert f"{REFRESH_COOKIE}=" in cookie
    assert "httponly" in cookie
    assert "samesite=strict" in cookie
    assert f"path={COOKIE_PATH}" in cookie


def test_register_twice_with_the_same_email_is_refused(client, register):
    register(email="same@example.com")
    response = client.post(
        "/api/v1/auth/register",
        json={"email": "SAME@example.com", "password": PASSWORD, "name": "Other"},
    )
    assert response.status_code == 409
    assert response.json()["error_code"] == "EMAIL_ALREADY_REGISTERED"


def test_register_validates_the_input(client):
    short = client.post(
        "/api/v1/auth/register", json={"email": "a@example.com", "password": "short", "name": "A"}
    )
    assert short.status_code == 422
    assert short.json()["error_code"] == "VALIDATION_ERROR"
    bad_email = client.post(
        "/api/v1/auth/register", json={"email": "nope", "password": PASSWORD, "name": "A"}
    )
    assert bad_email.status_code == 422


def test_login_with_the_right_password(client, register):
    account = register()
    response = client.post(
        "/api/v1/auth/login", json={"email": account["email"].upper(), "password": PASSWORD}
    )
    assert response.status_code == 200
    assert response.json()["user"]["id"] == account["user"]["id"]


def test_wrong_password_and_unknown_email_look_the_same(client, register):
    account = register()
    wrong = client.post(
        "/api/v1/auth/login", json={"email": account["email"], "password": "not the password"}
    )
    unknown = client.post(
        "/api/v1/auth/login", json={"email": "nobody@example.com", "password": PASSWORD}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert wrong.json()["error_code"] == "INVALID_CREDENTIALS"


def test_login_is_limited_per_address_and_email(client, register):
    account = register()
    payload = {"email": account["email"], "password": "wrong password"}
    codes = [client.post("/api/v1/auth/login", json=payload).status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429
    other = client.post(
        "/api/v1/auth/login", json={"email": "someone@example.com", "password": "wrong password"}
    )
    assert other.status_code == 401


def test_me_needs_a_valid_token(client, register):
    account = register()
    ok = client.get("/api/v1/users/me", headers=account["headers"])
    assert ok.status_code == 200
    assert ok.json()["email"] == account["email"]

    missing = client.get("/api/v1/users/me")
    assert missing.status_code == 401
    assert missing.json()["error_code"] == "NOT_AUTHENTICATED"

    garbage = client.get("/api/v1/users/me", headers={"Authorization": "Bearer nonsense"})
    assert garbage.status_code == 401
    assert garbage.json()["error_code"] == "TOKEN_INVALID"


def test_an_expired_access_token_is_refused(client, register):
    from app.config import get_settings

    account = register()
    expired = auth_service.create_access_token(
        account["user"]["id"], get_settings(), now=datetime.now(UTC) - timedelta(hours=1)
    )
    response = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {expired}"})
    assert response.status_code == 401
    assert response.json()["error_code"] == "TOKEN_EXPIRED"


def test_refresh_rotates_the_cookie_and_returns_a_new_token(client, register):
    account = register()
    first_cookie = _cookie(client)
    assert first_cookie

    response = client.post("/api/v1/auth/refresh")
    assert response.status_code == 200
    assert response.json()["user"]["id"] == account["user"]["id"]
    second_cookie = _cookie(client)
    assert second_cookie and second_cookie != first_cookie


def test_refresh_without_a_cookie_is_refused(client):
    response = client.post("/api/v1/auth/refresh")
    assert response.status_code == 401
    assert response.json()["error_code"] == "NOT_AUTHENTICATED"


def test_using_an_old_refresh_token_twice_revokes_the_whole_sign_in(client, db_session, register):
    register()
    old = _cookie(client)
    assert client.post("/api/v1/auth/refresh").status_code == 200

    # Make the first rotation older than the grace period, as if the token was stolen later
    db_session.execute(
        text(
            "UPDATE refresh_tokens SET revoked_at = now() - interval '1 hour' WHERE token_hash = :h"
        ),
        {"h": _token_hash(old)},
    )
    db_session.commit()

    response = _refresh_with(client, old)
    assert response.status_code == 401
    assert response.json()["error_code"] == "REFRESH_REUSED"
    open_tokens = db_session.execute(
        text("SELECT count(*) FROM refresh_tokens WHERE revoked_at IS NULL")
    ).scalar()
    assert open_tokens == 0


def test_a_refresh_race_between_two_windows_does_not_sign_everyone_out(
    client, db_session, register
):
    register()
    old = _cookie(client)
    assert client.post("/api/v1/auth/refresh").status_code == 200
    newest = _cookie(client)

    race = _refresh_with(client, old)
    assert race.status_code == 401
    assert race.json()["error_code"] == "REFRESH_RACE"

    assert _refresh_with(client, newest).status_code == 200


def test_logout_revokes_the_token_and_clears_the_cookie(client, register):
    register()
    cookie = _cookie(client)
    response = client.post("/api/v1/auth/logout")
    assert response.status_code == 204
    assert REFRESH_COOKIE in response.headers["set-cookie"]

    assert _refresh_with(client, cookie).status_code == 401


def test_logout_works_without_a_cookie(client):
    assert client.post("/api/v1/auth/logout").status_code == 204
