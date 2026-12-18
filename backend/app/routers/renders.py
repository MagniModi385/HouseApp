"""Previews: the redesigned photos of a design (plan P7.1, P7.9)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from app.dependencies.auth import CurrentUser, DbSession, OwnedRender, OwnedVariant
from app.models.image import Image
from app.models.job import Job
from app.models.project import Project
from app.models.render import Render
from app.models.side import Side
from app.models.variant import Variant
from app.schemas.render import PhotoPreview, RenderRead, RenderRequest
from app.services.job_limits import check_room
from app.services.render import RENDERER_VERSION
from app.services.render.scene import scene_and_hash
from app.storage import Storage, get_storage

router = APIRouter(tags=["renders"])
StorageDep = Annotated[Storage, Depends(get_storage)]
LightQuery = Annotated[Literal["left", "right"], Query()]
LINK_SECONDS = 900


def _read(render: Render, storage: Storage, current_hash: str | None) -> RenderRead:
    url = (
        storage.presign_get(render.key, LINK_SECONDS)
        if render.status == "succeeded" and render.key
        else None
    )
    stale = current_hash is not None and (
        render.input_hash != current_hash or render.renderer_version != RENDERER_VERSION
    )
    return RenderRead(
        id=render.id,
        variant_id=render.variant_id,
        image_id=render.image_id,
        job_id=render.job_id,
        light=render.light,
        status=render.status,
        url=url,
        stale=stale,
        warnings=render.warnings or [],
        error_code=render.error_code,
        seconds=render.seconds,
        created_at=render.created_at,
    )


def _project_of(db: DbSession, variant: Variant) -> Project:
    return db.get_one(Project, variant.project_id)


def _images(db: DbSession, project: Project) -> list[Image]:
    return list(
        db.execute(
            select(Image)
            .where(Image.project_id == project.id, Image.status != "rejected")
            .order_by(Image.created_at)
        ).scalars()
    )


def _latest(db: DbSession, variant_id: uuid.UUID, image_id: uuid.UUID, light: str) -> Render | None:
    return db.execute(
        select(Render)
        .where(Render.variant_id == variant_id, Render.image_id == image_id, Render.light == light)
        .order_by(Render.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()


@router.get("/variants/{variant_id}/renders", response_model=list[PhotoPreview])
def list_previews(
    variant: OwnedVariant, db: DbSession, storage: StorageDep, light: LightQuery = "left"
) -> list[PhotoPreview]:
    project = _project_of(db, variant)
    side_names = {
        s.id: s.name
        for s in db.execute(select(Side).where(Side.project_id == project.id)).scalars()
    }
    out = []
    for image in _images(db, project):
        _scene, digest, drawable = scene_and_hash(db, variant, image, light)
        render = _latest(db, variant.id, image.id, light)
        out.append(
            PhotoPreview(
                image_id=image.id,
                filename=image.filename,
                side=side_names.get(image.side_id),
                original_url=storage.presign_get(image.working_key, LINK_SECONDS),
                has_materials=drawable > 0,
                render=_read(render, storage, digest) if render else None,
            )
        )
    return out


@router.post("/variants/{variant_id}/renders", status_code=202, response_model=list[PhotoPreview])
def request_previews(
    body: RenderRequest,
    variant: OwnedVariant,
    user: CurrentUser,
    db: DbSession,
    storage: StorageDep,
) -> list[PhotoPreview]:
    """Make a preview of every photo that has a material. A picture already made from exactly
    the same inputs is reused; one still being made is not started twice."""
    project = _project_of(db, variant)
    side_names = {
        s.id: s.name
        for s in db.execute(select(Side).where(Side.project_id == project.id)).scalars()
    }
    out = []
    started = 0
    for image in _images(db, project):
        _scene, digest, drawable = scene_and_hash(db, variant, image, body.light)
        render = _latest(db, variant.id, image.id, body.light)
        if drawable > 0:
            reusable = (
                render is not None
                and render.input_hash == digest
                and render.renderer_version == RENDERER_VERSION
                and render.status in ("queued", "running", "succeeded")
            )
            if not reusable:
                check_room(db, user.id, started + 1)
                started += 1
                if render is None or render.input_hash != digest or render.status != "failed":
                    render = Render(
                        variant_id=variant.id,
                        image_id=image.id,
                        light=body.light,
                        input_hash=digest,
                        renderer_version=RENDERER_VERSION,
                    )
                    db.add(render)
                    db.flush()
                else:  # the same inputs failed before: try again on the same row
                    render.status, render.error_code, render.key = "queued", None, None
                job = Job(
                    type="render",
                    owner_id=user.id,
                    project_id=project.id,
                    payload={"render_id": str(render.id)},
                    input_hash=digest,
                )
                db.add(job)
                db.flush()
                render.job_id = job.id
        out.append(
            PhotoPreview(
                image_id=image.id,
                filename=image.filename,
                side=side_names.get(image.side_id),
                original_url=storage.presign_get(image.working_key, LINK_SECONDS),
                has_materials=drawable > 0,
                render=_read(render, storage, digest) if render else None,
            )
        )
    db.commit()
    return out


@router.get("/renders/{render_id}", response_model=RenderRead)
def get_render(render: OwnedRender, db: DbSession, storage: StorageDep) -> RenderRead:
    variant = db.get_one(Variant, render.variant_id)
    image = db.get(Image, render.image_id)
    digest = scene_and_hash(db, variant, image, render.light)[1] if image else None
    return _read(render, storage, digest)
