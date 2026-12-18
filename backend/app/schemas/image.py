import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class ImageUrls(BaseModel):
    thumb: str
    working: str
    original: str | None = None


class ImageRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    side: str | None
    filename: str
    status: str
    width: int
    height: int
    # warnings, rejections, pending_reason and what the check noticed (plan section 6)
    check: dict
    created_at: datetime
    urls: ImageUrls


class UploadResponse(BaseModel):
    image: ImageRead
    job_id: uuid.UUID


class ImageUpdate(BaseModel):
    """Tag a photo with the side of the house it shows (or clear it with null)."""

    side: str | None = Field(default=None, max_length=16)


class SideRead(BaseModel):
    id: uuid.UUID
    name: str
    mode: str
    image_count: int
    copy_of_side_id: uuid.UUID | None = None
    manual_width_m: float | None = None
    manual_height_m: float | None = None
    manual_openings_m2: float | None = None
    # set by PATCH, so the editor can keep saving without reloading
    project_version: int | None = None
