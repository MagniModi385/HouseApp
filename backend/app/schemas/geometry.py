import uuid
from typing import Annotated, Literal

from pydantic import BaseModel, Field

Point = Annotated[list[float], Field(min_length=2, max_length=2)]
Label = Literal[
    "wall",
    "custom_zone",
    "window",
    "door",
    "gate",
    "balcony",
    "parapet",
    "compound_wall",
    "pillar",
    "railing",
    "roof_edge",
    "roof",
    "occluder",
]


class ReferenceIn(BaseModel):
    p1: Point
    p2: Point
    axis: Literal["horizontal", "vertical"]
    length_m: float = Field(gt=0, le=1000)


class CalibrationIn(BaseModel):
    method: Literal["A", "B-measured", "B-default", "C"]
    width_m: float | None = Field(default=None, gt=0, le=1000)
    height_m: float | None = Field(default=None, gt=0, le=1000)
    references: list[ReferenceIn] = Field(default_factory=list, max_length=12)


class PlaneIn(BaseModel):
    id: uuid.UUID | None = None
    name: str = Field(default="Wall", min_length=1, max_length=60)
    side: str | None = Field(default=None, max_length=16)
    corners: list[Point] = Field(min_length=4, max_length=4)
    calibration: CalibrationIn | None = None


class PlanesPut(BaseModel):
    version: int
    planes: list[PlaneIn] = Field(max_length=12)


class PlaneRead(BaseModel):
    id: uuid.UUID
    image_id: uuid.UUID
    side: str | None
    name: str
    corners: list[list[float]]
    calibration: dict | None
    status: str
    scale_x: float | None
    scale_y: float | None
    uncertainty_x: float | None
    uncertainty_y: float | None
    rect_w: float
    rect_h: float
    oblique: bool


class PlanesResponse(BaseModel):
    project_version: int
    planes: list[PlaneRead]


class RegionIn(BaseModel):
    id: uuid.UUID | None = None
    plane_id: uuid.UUID | None = None
    label: Label
    points: list[Point] = Field(min_length=2, max_length=500)
    z_order: int = Field(default=0, ge=-1000, le=1000)
    attributes: dict = Field(default_factory=dict)
    # "ai" when the user accepted a suggested outline: only used for a new outline
    source: Literal["user", "ai"] = "user"


class RegionsPut(BaseModel):
    version: int
    regions: list[RegionIn] = Field(max_length=400)


class RegionRead(BaseModel):
    id: uuid.UUID
    image_id: uuid.UUID
    plane_id: uuid.UUID | None
    label: str
    geometry_type: str
    points: list[list[float]]
    z_order: int
    source: str
    attributes: dict


class RegionsResponse(BaseModel):
    project_version: int
    regions: list[RegionRead]


class SideUpdate(BaseModel):
    version: int
    mode: Literal["photo", "copy", "manual", "excluded"] | None = None
    copy_of_side_id: uuid.UUID | None = None
    manual_width_m: float | None = Field(default=None, gt=0, le=1000)
    manual_height_m: float | None = Field(default=None, gt=0, le=1000)
    manual_openings_m2: float | None = Field(default=None, ge=0, le=100000)
