import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import func, update
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import get_settings
from app.db.session import SessionLocal
from app.errors import AppError
from app.logging import RequestIDMiddleware, configure_logging
from app.models.user import User
from app.routers import (
    admin,
    auth,
    estimates,
    geometry,
    guidance,
    health,
    images,
    jobs,
    materials,
    projects,
    renders,
    reports,
    segmentation,
    users,
    variants,
)
from app.services.catalogue import seed_materials
from app.storage import get_storage

logger = logging.getLogger("houseapp.api")


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error_handler(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error_code": exc.error_code,
                "message": exc.message,
                "details": exc.details,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "error_code": "VALIDATION_ERROR",
                "message": "Invalid request",
                "details": jsonable_encoder(exc.errors()),
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error_code": "HTTP_ERROR",
                "message": str(exc.detail),
                "details": None,
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled error")
        return JSONResponse(
            status_code=500,
            content={
                "error_code": "INTERNAL_ERROR",
                "message": "Something went wrong",
                "details": None,
            },
        )


def sync_admins() -> None:
    """Make the accounts listed in ADMIN_EMAILS administrators (D3, D6)."""
    emails = get_settings().admin_email_set
    if not emails:
        return
    try:
        with SessionLocal() as session:
            session.execute(
                update(User).where(func.lower(User.email).in_(sorted(emails))).values(is_admin=True)
            )
            session.commit()
    except Exception:
        logger.warning("could not apply ADMIN_EMAILS on startup", exc_info=True)


def sync_catalogue() -> None:
    """Add any catalogue entries the database lacks. Edits to existing ones are kept."""
    try:
        with SessionLocal() as session:
            added = seed_materials(session)
        if added:
            logger.info("added %d materials to the catalogue", added)
    except Exception:
        logger.warning("could not load the material catalogue on startup", exc_info=True)


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    settings.check_production()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        sync_admins()
        sync_catalogue()
        if settings.s3_endpoint_url:
            try:
                get_storage().ensure_bucket()
            except Exception:
                logger.warning("could not create the storage bucket on startup", exc_info=True)
        yield

    app = FastAPI(title="Rennovate API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(RequestIDMiddleware)
    register_exception_handlers(app)
    app.include_router(health.router)
    for router in (
        auth.router,
        users.router,
        projects.router,
        images.router,
        geometry.router,
        jobs.router,
        admin.router,
        materials.router,
        variants.router,
        guidance.router,
        renders.router,
        estimates.router,
        reports.router,
        segmentation.router,
    ):
        app.include_router(router, prefix="/api/v1")
    return app


app = create_app()
