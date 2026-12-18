import uuid
from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.config import Settings
from app.errors import AppError
from app.ratelimit import SlidingWindowLimiter
from app.services import auth_service

pytestmark = pytest.mark.nodb

USER_ID = uuid.uuid4()


def test_password_hash_verifies_only_the_right_password():
    hashed = auth_service.hash_password("correct horse battery")
    assert hashed != "correct horse battery"
    assert auth_service.verify_password(hashed, "correct horse battery")
    assert not auth_service.verify_password(hashed, "wrong password")


def test_a_broken_hash_never_verifies():
    assert not auth_service.verify_password("not-a-hash", "anything")


def test_access_token_round_trip():
    settings = Settings()
    token = auth_service.create_access_token(USER_ID, settings)
    assert auth_service.decode_access_token(token, settings) == USER_ID


def test_expired_access_token_is_rejected():
    settings = Settings()
    long_ago = datetime.now(UTC) - timedelta(hours=2)
    token = auth_service.create_access_token(USER_ID, settings, now=long_ago)
    with pytest.raises(AppError) as error:
        auth_service.decode_access_token(token, settings)
    assert error.value.error_code == "TOKEN_EXPIRED"


def test_access_token_signed_with_another_secret_is_rejected():
    token = auth_service.create_access_token(USER_ID, Settings(jwt_secret="x" * 40))
    with pytest.raises(AppError) as error:
        auth_service.decode_access_token(token, Settings())
    assert error.value.error_code == "TOKEN_INVALID"


def test_a_token_of_another_type_is_rejected():
    settings = Settings()
    now = int(datetime.now(UTC).timestamp())
    token = jwt.encode(
        {"sub": str(USER_ID), "type": "refresh", "iat": now, "exp": now + 600},
        settings.jwt_secret,
        algorithm="HS256",
    )
    with pytest.raises(AppError) as error:
        auth_service.decode_access_token(token, settings)
    assert error.value.error_code == "TOKEN_INVALID"


def test_limiter_blocks_after_the_limit_and_recovers():
    now = [0.0]
    limiter = SlidingWindowLimiter(limit=3, window_seconds=60, clock=lambda: now[0])
    assert [limiter.hit("a") for _ in range(4)] == [True, True, True, False]
    assert limiter.hit("b")  # other keys are independent
    now[0] = 61.0
    assert limiter.hit("a")


def test_cookies_are_secure_only_in_production_by_default():
    assert Settings(app_env="production").secure_cookies is True
    assert Settings(app_env="development").secure_cookies is False
    assert Settings(app_env="development", cookie_secure=True).secure_cookies is True


def test_production_refuses_the_development_secret():
    with pytest.raises(RuntimeError):
        Settings(app_env="production").check_production()
    Settings(
        app_env="production",
        jwt_secret="a-private-value" * 3,
        ai_vision_provider="openai_compat",
    ).check_production()


def test_admin_emails_are_split_and_lower_cased():
    settings = Settings(admin_emails=" Boss@Example.com , second@example.com ,")
    assert settings.admin_email_set == {"boss@example.com", "second@example.com"}
