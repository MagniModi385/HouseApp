from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.storage import Storage, get_storage

router = APIRouter(tags=["health"])

DbSession = Annotated[Session, Depends(get_db)]
StorageDep = Annotated[Storage, Depends(get_storage)]


@router.get("/health")
def health() -> dict[str, str]:
    """Liveness: the process is up."""
    return {"status": "ok"}


@router.get("/ready")
def ready(db: DbSession, storage: StorageDep):
    """Readiness: the API can reach the database and object storage."""
    checks: dict[str, str] = {}

    try:
        db.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "error"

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
