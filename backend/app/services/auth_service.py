"""Passwords, access tokens and refresh tokens (plan P2.1, P2.2)."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import Settings
from app.errors import AppError
from app.models.refresh_token import RefreshToken
from app.models.user import User

_hasher = PasswordHasher()
# A second request that carries a just-rotated token is a race between two tabs, not theft.
REUSE_GRACE_SECONDS = 10


def _now() -> datetime:
    return datetime.now(UTC)


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


# Checked when the e-mail is unknown, so a missing account takes as long as a wrong password.
DUMMY_HASH = hash_password("this-is-not-a-real-password")


# ------------------------------------------------------------------ access tokens
def create_access_token(user_id: uuid.UUID, settings: Settings, now: datetime | None = None) -> str:
    issued = now or _now()
    payload = {
        "sub": str(user_id),
        "type": "access",
        "iat": int(issued.timestamp()),
        "exp": int((issued + timedelta(minutes=settings.jwt_access_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_access_token(token: str, settings: Settings) -> uuid.UUID:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=["HS256"],
            options={"require": ["exp", "iat", "sub"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise AppError(401, "TOKEN_EXPIRED", "Your session has expired") from exc
    except jwt.InvalidTokenError as exc:
        raise AppError(401, "TOKEN_INVALID", "Sign in again") from exc
    if payload.get("type") != "access":
        raise AppError(401, "TOKEN_INVALID", "Sign in again")
    try:
        return uuid.UUID(payload["sub"])
    except ValueError as exc:
        raise AppError(401, "TOKEN_INVALID", "Sign in again") from exc


# ------------------------------------------------------------------ refresh tokens
def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def issue_refresh_token(
    db: Session, user_id: uuid.UUID, settings: Settings, family_id: uuid.UUID | None = None
) -> str:
    """Create a refresh token (not committed). Returns the raw value for the cookie."""
    raw = secrets.token_urlsafe(48)
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=_hash_token(raw),
            family_id=family_id or uuid.uuid4(),
            expires_at=_now() + timedelta(days=settings.refresh_days),
        )
    )
    return raw


def revoke_family(db: Session, family_id: uuid.UUID) -> None:
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.family_id == family_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=_now())
    )


def rotate_refresh_token(db: Session, raw: str, settings: Settings) -> tuple[User, str]:
    """Swap a refresh token for a new one. A token used twice revokes its whole family."""
    row = db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == _hash_token(raw)).with_for_update()
    ).scalar_one_or_none()
    if row is None:
        raise AppError(401, "REFRESH_INVALID", "Sign in again")

    now = _now()
    if row.revoked_at is not None:
        if (now - row.revoked_at).total_seconds() <= REUSE_GRACE_SECONDS:
            db.rollback()
            raise AppError(401, "REFRESH_RACE", "Another window just refreshed the session")
        revoke_family(db, row.family_id)
        db.commit()
        raise AppError(401, "REFRESH_REUSED", "Sign in again")
    if row.expires_at <= now:
        raise AppError(401, "REFRESH_EXPIRED", "Sign in again")

    user = db.get(User, row.user_id)
    if user is None or user.deleted_at is not None:
        raise AppError(401, "REFRESH_INVALID", "Sign in again")

    row.revoked_at = now
    new_raw = issue_refresh_token(db, user.id, settings, family_id=row.family_id)
    db.commit()
    return user, new_raw


def revoke_refresh_token(db: Session, raw: str) -> None:
    row = db.execute(
        select(RefreshToken).where(RefreshToken.token_hash == _hash_token(raw))
    ).scalar_one_or_none()
    if row is not None:
        revoke_family(db, row.family_id)
        db.commit()
