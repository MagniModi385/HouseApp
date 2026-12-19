"""Photo upload, listing, tagging, deletion and re-check (plan P3.2 to P3.5)."""

import logging
import re
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile
from sqlalchemy import func, select

from app.config import get_settings
from app.dependencies.auth import CurrentUser, DbSession, OwnedImage, OwnedProject
from app.errors import AppError
from app.models.image import Image
from app.models.job import Job
from app.models.side import SIDE_NAMES, Side
from app.schemas.image import ImageRead, ImageUpdate, ImageUrls, SideRead, UploadResponse
from app.schemas.text import clean_text
from app.services import image_checks
from app.services.image_checks import ImageRejected
from app.services.messages import message_for
from app.services.sides import ensure_sides
from app.storage import Storage, get_storage

logger = logging.getLogger("houseapp.images")

router = APIRouter(tags=["images"])

StorageDep = Annotated[Storage, Depends(get_storage)]


def _side_name(db: DbSession, image: Image) -> str | None:
    if image.side_id is None:
        return None
    side = db.get(Side, image.side_id)
    return side.name if side else None


def _read(db: DbSession, storage: Storage, image: Image, with_original: bool = False) -> ImageRead:
    return ImageRead(
        id=image.id,
        project_id=image.project_id,
        side=_side_name(db, image),
        filename=image.filename,
        status=image.status,
        width=image.width,
        height=image.height,
        check=image.check_result or {},
        created_at=image.created_at,
        urls=ImageUrls(
            thumb=storage.presign_get(image.thumb_key),
            working=storage.presign_get(image.working_key),
            original=storage.presign_get(image.original_key) if with_original else None,
        ),
    )


def _clean_filename(name: str | None) -> str:
    base = clean_text(re.split(r"[\\/]", name or "photo")[-1]) or "photo"
    return base[:255]


def _find_side(db: DbSession, project_id: uuid.UUID, name: str) -> Side:
    if name not in SIDE_NAMES:
        raise AppError(404, "SIDE_NOT_FOUND", message_for("SIDE_NOT_FOUND"))
    side = db.execute(
        select(Side).where(Side.project_id == project_id, Side.name == name)
    ).scalar_one_or_none()
    if side is None:
        raise AppError(404, "SIDE_NOT_FOUND", message_for("SIDE_NOT_FOUND"))
    return side


@router.post("/projects/{project_id}/images", status_code=202, response_model=UploadResponse)
def upload_image(
    project: OwnedProject,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
    file: Annotated[UploadFile, File()],
    side: Annotated[str | None, Form()] = None,
) -> UploadResponse:
    settings = get_settings()
    count = db.scalar(select(func.count()).select_from(Image).where(Image.project_id == project.id))
    if (count or 0) >= settings.max_images_per_project:
        raise AppError(400, "PROJECT_IMAGE_LIMIT", message_for("PROJECT_IMAGE_LIMIT"))

    ensure_sides(db, project)
    side_row = _find_side(db, project.id, side) if side else None

    data = file.file.read(settings.max_upload_bytes + 1)
    try:
        processed = image_checks.process_upload(data, settings.max_upload_bytes)
    except ImageRejected as exc:
        raise AppError(400, exc.code, exc.message, exc.details) from exc

    warnings = list(processed.warnings)
    others = list(db.execute(select(Image.phash).where(Image.project_id == project.id)).scalars())
    if image_checks.is_duplicate(processed.phash, others):
        warnings.append("DUPLICATE_PHOTO")

    image_id = uuid.uuid4()
    prefix = f"projects/{project.id}/images/{image_id}"
    keys = {
        "original_key": f"{prefix}/original.jpg",
        "working_key": f"{prefix}/working.jpg",
        "thumb_key": f"{prefix}/thumb.jpg",
    }
    storage.put_bytes(keys["original_key"], processed.original_jpeg, "image/jpeg")
    storage.put_bytes(keys["working_key"], processed.working_jpeg, "image/jpeg")
    storage.put_bytes(keys["thumb_key"], processed.thumb_jpeg, "image/jpeg")

    image = Image(
        id=image_id,
        project_id=project.id,
        side_id=side_row.id if side_row else None,
        filename=_clean_filename(file.filename),
        width=processed.width,
        height=processed.height,
        original_width=processed.original_width,
        original_height=processed.original_height,
        focal_35mm=processed.focal_35mm,
        phash=processed.phash,
        status="checking",
        check_result={
            "warnings": warnings,
            "stage1_warnings": warnings,
            "rejections": [],
            "pending_reason": None,
            "blur_score": processed.blur_score,
            "mean_luma": processed.mean_luma,
        },
        **keys,
    )
    db.add(image)
    job = Job(
        type="guardrail_check",
        owner_id=user.id,
        project_id=project.id,
        payload={"image_id": str(image_id)},
    )
    db.add(job)
    db.commit()
    db.refresh(image)
    db.refresh(job)
    return UploadResponse(image=_read(db, storage, image), job_id=job.id)


@router.get("/projects/{project_id}/images", response_model=list[ImageRead])
def list_images(project: OwnedProject, db: DbSession, storage: StorageDep) -> list[ImageRead]:
    rows = db.execute(
        select(Image).where(Image.project_id == project.id).order_by(Image.created_at)
    ).scalars()
    return [_read(db, storage, image) for image in rows]


@router.get("/projects/{project_id}/sides", response_model=list[SideRead])
def list_sides(project: OwnedProject, db: DbSession) -> list[SideRead]:
    sides = ensure_sides(db, project)
    db.commit()
    counts = dict(
        db.execute(
            select(Image.side_id, func.count())
            .where(Image.project_id == project.id)
            .group_by(Image.side_id)
        ).all()
    )
    return [
        SideRead(id=s.id, name=s.name, mode=s.mode, image_count=counts.get(s.id, 0)) for s in sides
    ]


@router.get("/images/{image_id}", response_model=ImageRead)
def get_image(image: OwnedImage, db: DbSession, storage: StorageDep) -> ImageRead:
    return _read(db, storage, image, with_original=True)


@router.patch("/images/{image_id}", response_model=ImageRead)
def update_image(
    body: ImageUpdate, image: OwnedImage, db: DbSession, storage: StorageDep
) -> ImageRead:
    image.side_id = _find_side(db, image.project_id, body.side).id if body.side else None
    db.commit()
    db.refresh(image)
    return _read(db, storage, image)


@router.delete("/images/{image_id}", status_code=204)
def delete_image(image: OwnedImage, db: DbSession, storage: StorageDep) -> Response:
    for key in (image.original_key, image.working_key, image.thumb_key):
        try:
            storage.delete(key)
        except Exception:
            logger.warning("could not delete stored file %s", key, exc_info=True)
    db.delete(image)
    db.commit()
    return Response(status_code=204)


@router.post("/images/{image_id}/recheck", status_code=202, response_model=UploadResponse)
def recheck_image(
    image: OwnedImage, user: CurrentUser, db: DbSession, storage: StorageDep
) -> UploadResponse:
    """Ask for the automatic check again, for a photo it could not be run on."""
    if image.status != "check_pending":
        raise AppError(
            409, "IMAGE_NOT_RECHECKABLE", "Only a photo with a delayed check can be re-checked"
        )
    check = dict(image.check_result or {})
    check["pending_reason"] = None
    image.check_result = check
    image.status = "checking"
    job = Job(
        type="guardrail_check",
        owner_id=user.id,
        project_id=image.project_id,
        payload={"image_id": str(image.id)},
    )
    db.add(job)
    db.commit()
    db.refresh(image)
    db.refresh(job)
    return UploadResponse(image=_read(db, storage, image), job_id=job.id)
