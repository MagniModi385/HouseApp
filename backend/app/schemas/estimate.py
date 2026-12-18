import uuid
from datetime import datetime

from pydantic import BaseModel, Field


class EstimateRead(BaseModel):
    id: uuid.UUID
    variant_id: uuid.UUID
    created_at: datetime
    stale: bool
    lines: list[dict]
    totals: dict
    assumptions: list[dict]
    warnings: list[dict]
    currency: str
    variant_name: str


class RateOverrideIn(BaseModel):
    material_id: uuid.UUID
    rate_per_unit_minor: int | None = Field(default=None, ge=0, le=10**10)
    labour_rate_minor: int | None = Field(default=None, ge=0, le=10**10)
    wastage_pct: float | None = Field(default=None, ge=0, le=100)


class RateOverridesPut(BaseModel):
    """Changes to apply. An item with all three figures empty removes that material's override."""

    overrides: list[RateOverrideIn] = Field(max_length=100)


class RateRow(BaseModel):
    """One material that is in use, with the catalogue's figures and the project's own."""

    material_id: uuid.UUID
    slug: str
    name: str
    category: str
    unit: str
    labour_unit: str
    catalogue_rate_minor: int
    catalogue_labour_minor: int
    catalogue_wastage_pct: float
    rates_updated_at: datetime | None
    rates_source: str
    is_sample: bool
    rate_per_unit_minor: int | None
    labour_rate_minor: int | None
    wastage_pct: float | None


class RateOverridesRead(BaseModel):
    rows: list[RateRow]


class CompareEntry(BaseModel):
    variant_id: uuid.UUID
    name: str
    totals: dict


class CompareRead(BaseModel):
    variants: list[CompareEntry]
    categories: list[str]
