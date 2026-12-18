"""The `render` job (plan P7.1): draw one photo of one design and store the picture."""

from __future__ import annotations

import logging
import uuid

import cv2
import numpy as np
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.job_errors import JobError, NonRetryableJobError
from app.models.image import Image
from app.models.job import Job
from app.models.render import Render
from app.models.variant import Variant
from app.services.render import RENDERER_VERSION
from app.services.render.engine import render_scene
from app.services.render.scene import new_render_key, scene_and_hash
from app.storage import get_storage

logger = logging.getLogger("houseapp.render")
JPEG_QUALITY = 92


def _fail(session: Session, render: Render, code: str) -> None:
    render.status = "failed"
    render.error_code = code
    session.commit()


def draw(
    session: Session, render: Render, variant: Variant, image: Image, final_attempt: bool
) -> dict:
    """Make the picture for a Render row and store it. Raises JobError when it should be retried."""
    render.status = "running"
    session.commit()
    try:
        scene, digest, drawable = scene_and_hash(session, variant, image, render.light)
        if drawable == 0:
            _fail(session, render, "NOTHING_TO_RENDER")
            raise NonRetryableJobError("no part of this photo has a material")
        storage = get_storage()
        data = storage.get_bytes(image.working_key)
        photo = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if photo is None:
            _fail(session, render, "PHOTO_UNREADABLE")
            raise NonRetryableJobError("the photo could not be read")
        result = render_scene(photo, scene, render.light, seed=int(digest[:8], 16))
        ok, encoded = cv2.imencode(".jpg", result.image, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
        if not ok:
            raise JobError("the picture could not be encoded")
        key = new_render_key(image.project_id, variant.id, image.id, digest)
        storage.put_bytes(key, encoded.tobytes(), "image/jpeg")
    except NonRetryableJobError:
        raise
    except Exception as exc:
        session.rollback()
        render = session.get(Render, render.id)
        if render is not None and final_attempt:
            _fail(session, render, "RENDER_FAILED")
        logger.exception("render failed")
        raise JobError(str(exc)[:300] or exc.__class__.__name__) from exc

    render.status = "succeeded"
    render.key = key
    render.input_hash = digest
    render.renderer_version = RENDERER_VERSION
    render.warnings = result.warnings
    render.seconds = round(result.seconds, 3)
    render.error_code = None
    session.commit()
    return {"render_id": str(render.id), "seconds": render.seconds, "drawn": result.drawn}


def ensure_render(
    session: Session, variant: Variant, image: Image, light: str = "left"
) -> Render | None:
    """A finished, up-to-date picture of this photo in this design, made now if need be.
    None when no part of the photo has a material. Used by the report."""
    _scene, digest, drawable = scene_and_hash(session, variant, image, light)
    if drawable == 0:
        return None
    existing = session.execute(
        select(Render)
        .where(
            Render.variant_id == variant.id,
            Render.image_id == image.id,
            Render.light == light,
            Render.input_hash == digest,
            Render.renderer_version == RENDERER_VERSION,
            Render.status == "succeeded",
        )
        .limit(1)
    ).scalar_one_or_none()
    if existing is not None:
        return existing
    render = Render(
        variant_id=variant.id,
        image_id=image.id,
        light=light,
        input_hash=digest,
        renderer_version=RENDERER_VERSION,
    )
    session.add(render)
    session.commit()
    draw(session, render, variant, image, final_attempt=True)
    return render


def render_job_handler(session: Session, job: Job) -> dict:
    render = session.get(Render, uuid.UUID(job.payload["render_id"]))
    if render is None:  # the design or photo was deleted while the job waited
        return {"skipped": "render deleted"}
    variant = session.get(Variant, render.variant_id)
    image = session.get(Image, render.image_id)
    if variant is None or image is None:
        return {"skipped": "design or photo deleted"}
    return draw(session, render, variant, image, final_attempt=job.attempts >= job.max_attempts)
