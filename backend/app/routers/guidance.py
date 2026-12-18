"""Material guidance: what suits each part of the house, and a check of the choices (P11.2)."""

from typing import Annotated

from fastapi import APIRouter, Query

from app.dependencies.auth import DbSession, OwnedProject, OwnedVariant
from app.errors import AppError
from app.models.project import Project
from app.schemas.guidance import DesignGuidance, LabelGuidance
from app.services import guidance

router = APIRouter(tags=["guidance"])


@router.get("/projects/{project_id}/guidance/materials", response_model=LabelGuidance)
def materials_for_a_part(
    project: OwnedProject,
    db: DbSession,
    label: Annotated[str, Query(max_length=24)],
) -> dict:
    """The catalogue ranked, best first, for one type of part of this project (`label=wall`)."""
    if label not in guidance.GUIDED_LABELS:
        raise AppError(
            422,
            "LABEL_INVALID",
            "Pick a part of the house: " + ", ".join(guidance.GUIDED_LABELS),
        )
    return guidance.build_label_guidance(db, project, label)


@router.get("/variants/{variant_id}/guidance", response_model=DesignGuidance)
def guidance_for_a_design(variant: OwnedVariant, db: DbSession) -> dict:
    """For every part: the best materials, and a check of the one this design chose."""
    project = db.get_one(Project, variant.project_id)
    return guidance.build_design_guidance(db, project, variant)
