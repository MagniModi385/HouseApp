"""Who is calling, and may they touch this project (plan P2.3)."""

import uuid
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.session import get_db
from app.errors import AppError
from app.models.image import Image
from app.models.project import Project
from app.models.user import User
from app.models.variant import Variant
from app.services.auth_service import decode_access_token

_bearer = HTTPBearer(auto_error=False)

DbSession = Annotated[Session, Depends(get_db)]


def current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    db: DbSession,
) -> User:
    if credentials is None:
        raise AppError(401, "NOT_AUTHENTICATED", "Sign in to continue")
    user_id = decode_access_token(credentials.credentials, get_settings())
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise AppError(401, "TOKEN_INVALID", "Sign in again")
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require_admin(user: CurrentUser) -> User:
    if not user.is_admin:
        raise AppError(403, "ADMIN_REQUIRED", "Only an administrator can do this")
    return user


AdminUser = Annotated[User, Depends(require_admin)]


def owned_project(project_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Project:
    """The project, or 404 when it doesn't exist or belongs to someone else."""
    project = db.get(Project, project_id)
    if project is None or project.owner_id != user.id or project.deleted_at is not None:
        raise AppError(404, "PROJECT_NOT_FOUND", "Project not found")
    return project


OwnedProject = Annotated[Project, Depends(owned_project)]


def owned_image(image_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Image:
    """The photo, or 404 when it doesn't exist or its project belongs to someone else."""
    image = db.get(Image, image_id)
    if image is not None:
        project = db.get(Project, image.project_id)
        if project is not None and project.owner_id == user.id and project.deleted_at is None:
            return image
    raise AppError(404, "IMAGE_NOT_FOUND", "Photo not found")


OwnedImage = Annotated[Image, Depends(owned_image)]


def owned_variant(variant_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Variant:
    """The design variant, or 404 when its project is someone else's."""
    variant = db.get(Variant, variant_id)
    if variant is not None:
        project = db.get(Project, variant.project_id)
        if project is not None and project.owner_id == user.id and project.deleted_at is None:
            return variant
    raise AppError(404, "VARIANT_NOT_FOUND", "Design not found")


OwnedVariant = Annotated[Variant, Depends(owned_variant)]
