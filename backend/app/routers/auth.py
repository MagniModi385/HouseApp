"""Register, sign in, refresh and sign out (plan P2.1, P2.2)."""

from typing import Annotated

from fastapi import APIRouter, Cookie, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.config import get_settings
from app.dependencies.auth import DbSession
from app.errors import AppError
from app.models.user import User
from app.ratelimit import SlidingWindowLimiter
from app.schemas.user import LoginRequest, RegisterRequest, TokenResponse, UserRead
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE = "houseapp_refresh"
COOKIE_PATH = "/api/v1/auth"

login_limiter = SlidingWindowLimiter(limit=get_settings().login_attempts_per_minute)


def _set_refresh_cookie(response: Response, raw: str) -> None:
    settings = get_settings()
    response.set_cookie(
        key=REFRESH_COOKIE,
        value=raw,
        max_age=settings.refresh_days * 86400,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="strict",
        path=COOKIE_PATH,
    )


def _token_response(user: User, response: Response, raw_refresh: str) -> TokenResponse:
    settings = get_settings()
    _set_refresh_cookie(response, raw_refresh)
    return TokenResponse(
        access_token=auth_service.create_access_token(user.id, settings),
        expires_in=settings.jwt_access_minutes * 60,
        user=UserRead.model_validate(user),
    )


@router.post("/register", status_code=201, response_model=TokenResponse)
def register(body: RegisterRequest, response: Response, db: DbSession) -> TokenResponse:
    settings = get_settings()
    email = body.email.lower()
    if db.execute(select(User.id).where(User.email == email)).first() is not None:
        raise AppError(409, "EMAIL_ALREADY_REGISTERED", "An account with this e-mail exists")
    user = User(
        email=email,
        password_hash=auth_service.hash_password(body.password),
        name=body.name.strip(),
        is_admin=email in settings.admin_email_set,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            409, "EMAIL_ALREADY_REGISTERED", "An account with this e-mail exists"
        ) from exc
    raw = auth_service.issue_refresh_token(db, user.id, settings)
    db.commit()
    return _token_response(user, response, raw)


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, response: Response, db: DbSession) -> TokenResponse:
    settings = get_settings()
    email = body.email.lower()
    client = request.client.host if request.client else "unknown"
    if not login_limiter.hit(f"{client}|{email}"):
        raise AppError(429, "RATE_LIMITED", "Too many attempts. Try again in a minute.")

    user = db.execute(
        select(User).where(User.email == email, User.deleted_at.is_(None))
    ).scalar_one_or_none()
    # Always verify against a hash so an unknown e-mail takes as long as a wrong password
    password_ok = auth_service.verify_password(
        user.password_hash if user else auth_service.DUMMY_HASH, body.password
    )
    if user is None or not password_ok:
        raise AppError(401, "INVALID_CREDENTIALS", "E-mail or password is not correct")
    if auth_service.needs_rehash(user.password_hash):
        user.password_hash = auth_service.hash_password(body.password)
    raw = auth_service.issue_refresh_token(db, user.id, settings)
    db.commit()
    return _token_response(user, response, raw)


@router.post("/refresh", response_model=TokenResponse)
def refresh(
    response: Response,
    db: DbSession,
    refresh_cookie: Annotated[str | None, Cookie(alias=REFRESH_COOKIE)] = None,
) -> TokenResponse:
    if not refresh_cookie:
        raise AppError(401, "NOT_AUTHENTICATED", "Sign in to continue")
    user, raw = auth_service.rotate_refresh_token(db, refresh_cookie, get_settings())
    return _token_response(user, response, raw)


@router.post("/logout", status_code=204)
def logout(
    db: DbSession,
    refresh_cookie: Annotated[str | None, Cookie(alias=REFRESH_COOKIE)] = None,
) -> Response:
    if refresh_cookie:
        auth_service.revoke_refresh_token(db, refresh_cookie)
    response = Response(status_code=204)
    response.delete_cookie(REFRESH_COOKIE, path=COOKIE_PATH)
    return response
