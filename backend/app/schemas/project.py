import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.text import clean_name

SurfaceCondition = Literal["new_plaster", "painted_good", "painted_peeling", "bare_brick"]
DisplayUnits = Literal["imperial", "metric"]
ScaffoldingMode = Literal["none", "per_m2", "lump_sum"]
# "none" means "not chosen": the material guidance then gives general advice only (P11)
Climate = Literal["none", "coastal", "heavy_rain", "hot_dry", "cold"]


class ProjectSettings(BaseModel):
    """The fields a user can set (plan §5.1)."""

    storeys: int = Field(default=1, ge=1, le=4)
    region_code: str = Field(default="IN", pattern=r"^[A-Za-z0-9_-]{2,16}$")
    currency: str = Field(default="INR", pattern=r"^[A-Z]{3}$")
    display_units: DisplayUnits = "imperial"
    surface_condition: SurfaceCondition = "painted_good"
    climate: Climate = "none"
    contingency_pct: float = Field(default=5.0, ge=0, le=50)
    tax_pct_material: float = Field(default=18.0, ge=0, le=50)
    tax_pct_labour: float = Field(default=18.0, ge=0, le=50)
    scaffolding_mode: ScaffoldingMode = "none"
    scaffolding_rate_minor: int = Field(default=0, ge=0)


class ProjectCreate(ProjectSettings):
    name: str = Field(min_length=1, max_length=120)

    @field_validator("name")
    @classmethod
    def _clean(cls, value: str) -> str:
        return clean_name(value)


class ProjectUpdate(BaseModel):
    """Every field is optional; `version` must be the one the client last saw (§5.7)."""

    version: int
    name: str | None = Field(default=None, min_length=1, max_length=120)
    storeys: int | None = Field(default=None, ge=1, le=4)
    region_code: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{2,16}$")
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    display_units: DisplayUnits | None = None
    surface_condition: SurfaceCondition | None = None
    climate: Climate | None = None
    contingency_pct: float | None = Field(default=None, ge=0, le=50)
    tax_pct_material: float | None = Field(default=None, ge=0, le=50)
    tax_pct_labour: float | None = Field(default=None, ge=0, le=50)
    scaffolding_mode: ScaffoldingMode | None = None
    scaffolding_rate_minor: int | None = Field(default=None, ge=0)

    @field_validator("name")
    @classmethod
    def _clean(cls, value: str | None) -> str | None:
        return None if value is None else clean_name(value)


class ProjectRead(ProjectSettings):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    version: int
    created_at: datetime
    updated_at: datetime
