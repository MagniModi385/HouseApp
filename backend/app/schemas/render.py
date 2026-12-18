import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class RenderRequest(BaseModel):
    light: Literal["left", "right"] = "left"


class RenderRead(BaseModel):
    id: uuid.UUID
    variant_id: uuid.UUID
    image_id: uuid.UUID
    job_id: uuid.UUID | None
    light: str
    status: str
    url: str | None  # a short-lived link to the picture, once it exists
    stale: bool  # the project changed after this picture was made
    warnings: list[dict]
    error_code: str | None
    seconds: float | None
    created_at: datetime


class PhotoPreview(BaseModel):
    """One photo of a design: the original beside its latest preview."""

    image_id: uuid.UUID
    filename: str
    side: str | None
    original_url: str
    has_materials: bool  # at least one part of this photo has a material
    render: RenderRead | None
