import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.text import clean_name


class VariantCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    copy_from_id: uuid.UUID | None = None

    @field_validator("name")
    @classmethod
    def _clean(cls, value: str) -> str:
        return clean_name(value)


class VariantPatch(BaseModel):
    name: str = Field(min_length=1, max_length=60)

    @field_validator("name")
    @classmethod
    def _clean(cls, value: str) -> str:
        return clean_name(value)


class VariantRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    copied_from_id: uuid.UUID | None
    assignment_count: int = 0
    created_at: datetime


class AssignmentIn(BaseModel):
    """One material on one outlined part (`region_id`) or on a whole typed-in side (`side_id`)."""

    region_id: uuid.UUID | None = None
    side_id: uuid.UUID | None = None
    material_id: uuid.UUID
    options: dict = Field(default_factory=dict)


class AssignmentsPut(BaseModel):
    version: int
    assignments: list[AssignmentIn] = Field(max_length=500)


class AssignmentRead(BaseModel):
    id: uuid.UUID
    region_id: uuid.UUID | None
    side_id: uuid.UUID | None
    material_id: uuid.UUID
    options: dict


class AssignmentsResponse(BaseModel):
    project_version: int
    assignments: list[AssignmentRead]
    warnings: list[dict]
