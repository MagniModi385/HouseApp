"""Settings only an administrator may change (D3, plan P2.6)."""

from fastapi import APIRouter

from app.config import get_settings
from app.dependencies.auth import AdminUser, DbSession
from app.schemas.admin import AdminSettingsRead, AdminSettingsUpdate
from app.services import settings_service

router = APIRouter(prefix="/admin", tags=["admin"])


def _read(db: DbSession) -> AdminSettingsRead:
    settings = get_settings()
    values, saved = settings_service.get_effective(db, settings)
    return AdminSettingsRead(
        values=values, defaults=settings_service.defaults(settings), saved=saved
    )


@router.get("/settings", response_model=AdminSettingsRead)
def get_admin_settings(_admin: AdminUser, db: DbSession) -> AdminSettingsRead:
    return _read(db)


@router.put("/settings", response_model=AdminSettingsRead)
def put_admin_settings(
    body: AdminSettingsUpdate, admin: AdminUser, db: DbSession
) -> AdminSettingsRead:
    changes = body.model_dump(exclude_unset=True, exclude_none=True)
    if changes:
        settings_service.save(db, changes, admin.id)
    return _read(db)
