from pydantic import BaseModel, Field, model_validator

MAX_CLICKS = 10


class ClickIn(BaseModel):
    x: float
    y: float
    label: int = Field(default=1, ge=0, le=1)  # 1: this is the part; 0: leave this out


class SegmentPointIn(BaseModel):
    """What the user pointed at: clicks on the part (and on what to leave out), and/or a rough
    box drawn around it as (left, top, right, bottom)."""

    points: list[ClickIn] = Field(default_factory=list, max_length=MAX_CLICKS)
    box: tuple[float, float, float, float] | None = None

    @model_validator(mode="after")
    def _something_to_go_on(self):
        if self.box is None and not any(c.label == 1 for c in self.points):
            raise ValueError("click on the part or draw a box around it")
        return self


class SegmentPointOut(BaseModel):
    polygon: list[list[float]]
    extra_polygons: list[list[list[float]]]
    score: float
    area_frac: float


class SegmentationStatus(BaseModel):
    configured: bool
    available: bool
    # the service can also find the parts of a house by itself ("Find the parts for me")
    find_parts: bool = False


class FoundPartOut(BaseModel):
    label: str
    points: list[list[float]]
    score: float
    confidence: str  # "likely" or "check"
    note: str | None = None
    # "polygon" (a closed shape) or "polyline" (an open line: railings and roof edges)
    geometry_type: str = "polygon"


class FindPartsOut(BaseModel):
    parts: list[FoundPartOut]
    seconds: float
    engine: str
