from functools import lru_cache
from pathlib import Path
from typing import Annotated

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.storage import Storage, get_storage

router = APIRouter(tags=["health"])

DbSession = Annotated[Session, Depends(get_db)]
StorageDep = Annotated[Storage, Depends(get_storage)]

BACKEND_DIR = Path(__file__).resolve().parents[2]


@lru_cache
def _head_revision() -> str | None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return ScriptDirectory.from_config(config).get_current_head()


def _migrations_current(db: Session) -> bool:
    applied = db.execute(text("SELECT version_num FROM alembic_version")).scalar_one_or_none()
    return applied == _head_revision()


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness: the process is up."""
    return {"status": "ok"}


@router.get("/ready")
def ready(db: DbSession, storage: StorageDep):
    """Readiness: database, applied migrations and object storage."""
    checks: dict[str, str] = {}

    try:
        db.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "error"

    if checks["database"] == "ok":
        try:
            checks["migrations"] = "ok" if _migrations_current(db) else "pending"
        except Exception:
            db.rollback()
            checks["migrations"] = "pending"

    try:
        storage.ping()
        checks["storage"] = "ok"
    except Exception:
        checks["storage"] = "error"

    if all(value == "ok" for value in checks.values()):
        return {"status": "ready", "checks": checks}

    return JSONResponse(
        status_code=503,
        content={
            "error_code": "NOT_READY",
            "message": "A dependency is not ready",
            "details": {"checks": checks},
        },
    )
