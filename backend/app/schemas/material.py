import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.services.measurement import ALL_LABELS

CalcMethod = Literal["coverage", "area", "pieces", "length", "count"]
LabourUnit = Literal["m2", "m", "piece"]


class PackSize(BaseModel):
    size: float = Field(gt=0, le=100000)
    price_minor: int = Field(ge=0, le=10**10)


class TileSize(BaseModel):
    key: str = Field(min_length=1, max_length=16)
    label: str = Field(default="", max_length=40)
    piece_w_m: float = Field(gt=0, le=5)
    piece_h_m: float = Field(gt=0, le=5)
    pieces_per_box: int = Field(gt=0, le=10000)


class Shade(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class MaterialBody(BaseModel):
    """What an administrator may set on a catalogue entry."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=24)
    applicable_labels: list[str] = Field(default_factory=list, max_length=20)
    calc_method: CalcMethod
    unit: str = Field(min_length=1, max_length=16)
    coverage_m2_per_unit_per_coat: float | None = Field(default=None, gt=0, le=10000)
    default_coats: int = Field(default=1, ge=1, le=6)
    piece_w_m: float | None = Field(default=None, gt=0, le=5)
    piece_h_m: float | None = Field(default=None, gt=0, le=5)
    pieces_per_box: int | None = Field(default=None, gt=0, le=10000)
    tile_sizes: list[TileSize] = Field(default_factory=list, max_length=12)
    sheet_area_m2: float | None = Field(default=None, gt=0, le=1000)
    pack_sizes: list[PackSize] = Field(default_factory=list, max_length=12)
    rate_per_unit_minor: int = Field(default=0, ge=0, le=10**10)
    wastage_pct: float = Field(default=10.0, ge=0, le=100)
    labour_unit: LabourUnit = "m2"
    labour_rate_minor: int = Field(default=0, ge=0, le=10**10)
    accessories: list[str] = Field(default_factory=list, max_length=6)
    durability_years: int | None = Field(default=None, ge=0, le=200)
    maintenance: str | None = Field(default=None, max_length=1000)
    suitability: str | None = Field(default=None, max_length=1000)
    weight_kg_m2: float | None = Field(default=None, ge=0, le=5000)
    texture_key: str | None = Field(default=None, max_length=64)
    texture_size_m: float | None = Field(default=None, gt=0, le=10)
    swatch_hex: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    colours: list[Shade] = Field(default_factory=list, max_length=40)
    region_code: str = Field(default="IN", max_length=16)
    rates_source: str = Field(default="admin", max_length=64)
    active: bool = True


class MaterialCreate(MaterialBody):
    slug: str = Field(pattern=r"^[a-z0-9][a-z0-9-]{1,62}$")


class MaterialPatch(BaseModel):
    """Any of the fields above; the ones left out stay as they are."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=120)
    applicable_labels: list[str] | None = Field(default=None, max_length=20)
    coverage_m2_per_unit_per_coat: float | None = Field(default=None, gt=0, le=10000)
    default_coats: int | None = Field(default=None, ge=1, le=6)
    pack_sizes: list[PackSize] | None = Field(default=None, max_length=12)
    rate_per_unit_minor: int | None = Field(default=None, ge=0, le=10**10)
    wastage_pct: float | None = Field(default=None, ge=0, le=100)
    labour_rate_minor: int | None = Field(default=None, ge=0, le=10**10)
    accessories: list[str] | None = Field(default=None, max_length=6)
    durability_years: int | None = Field(default=None, ge=0, le=200)
    maintenance: str | None = Field(default=None, max_length=1000)
    suitability: str | None = Field(default=None, max_length=1000)
    weight_kg_m2: float | None = Field(default=None, ge=0, le=5000)
    swatch_hex: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    colours: list[Shade] | None = Field(default=None, max_length=40)
    rates_source: str | None = Field(default=None, max_length=64)
    active: bool | None = None


def valid_labels(labels: list[str]) -> list[str]:
    bad = [label for label in labels if label not in ALL_LABELS]
    if bad:
        raise ValueError(f"unknown labels: {', '.join(bad)}")
    return labels


class MaterialRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name: str
    category: str
    applicable_labels: list[str]
    calc_method: str
    unit: str
    coverage_m2_per_unit_per_coat: float | None
    default_coats: int
    piece_w_m: float | None
    piece_h_m: float | None
    pieces_per_box: int | None
    tile_sizes: list[dict]
    sheet_area_m2: float | None
    pack_sizes: list[dict]
    rate_per_unit_minor: int
    wastage_pct: float
    labour_unit: str
    labour_rate_minor: int
    accessories: list[str]
    durability_years: int | None
    maintenance: str | None
    suitability: str | None
    weight_kg_m2: float | None
    texture_key: str | None
    texture_size_m: float | None
    swatch_hex: str | None
    colours: list[dict]
    region_code: str
    rates_updated_at: datetime | None
    rates_source: str
    # D2: until real rates are loaded the screen says "sample values"
    is_sample: bool = False
    active: bool
