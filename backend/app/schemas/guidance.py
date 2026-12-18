"""What the material guidance endpoints return (plan P11.2)."""

import uuid
from typing import Literal

from pydantic import BaseModel

from app.schemas.project import Climate

Verdict = Literal["good", "ok", "caution"]
Severity = Literal["caution", "note"]


class GuidanceWarning(BaseModel):
    code: str
    message: str  # plain language, ready to show
    severity: Severity  # caution: think again; note: something to arrange or look after


class MaterialGuidance(BaseModel):
    """What the rules say about one material on one part."""

    material_id: uuid.UUID | None
    slug: str
    name: str
    category: str
    score: int  # 0 to 100; higher is better
    verdict: Verdict
    verdict_label: str  # "Good choice", "Fine, with care" or "Think twice"
    pros: list[str]
    cons: list[str]
    warnings: list[GuidanceWarning]


class ChosenMaterialGuidance(MaterialGuidance):
    options: dict  # the colour, coats and tile size picked with it


class LabelGuidance(BaseModel):
    """The catalogue ranked for one type of part, for this project's climate and storeys."""

    label: str
    label_name: str
    climate: Climate
    climate_name: str
    climate_about: str  # one plain sentence about the climate
    climate_chosen: bool
    storeys: int
    note: str | None  # set when the catalogue has nothing for this part
    materials: list[MaterialGuidance]  # best first


class PartGuidance(BaseModel):
    region_id: uuid.UUID | None
    side_id: uuid.UUID | None  # set for a whole typed-in side
    side: str | None
    label: str
    label_name: str
    name: str  # as in the report, e.g. "Front: Wall 1"
    note: str | None  # set when the catalogue has nothing for this part
    recommendations: list[MaterialGuidance]  # the best three, best first
    assigned: ChosenMaterialGuidance | None  # the material this design chose, if any


class DesignWarning(GuidanceWarning):
    part: str
    region_id: uuid.UUID | None
    side_id: uuid.UUID | None
    material: str  # the chosen material's name
    slug: str


class DesignGuidance(BaseModel):
    variant_id: uuid.UUID
    project_id: uuid.UUID
    project_version: int
    climate: Climate
    climate_name: str
    climate_about: str
    climate_chosen: bool
    storeys: int
    parts: list[PartGuidance]
    warnings: list[DesignWarning]  # every warning of the chosen materials, part by part
