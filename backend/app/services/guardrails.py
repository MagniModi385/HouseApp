"""Stage 2 rules: what to do with the model's answer (plan section 6).

All decisions live here, in code. The model only fills in a form.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from app.ai.providers.base import VisionCheck

OUT_OF_SCOPE = {"high_rise", "commercial", "none"}
ISSUE_WARNINGS = {
    "extreme_angle": "EXTREME_ANGLE",
    "heavy_occlusion": "HEAVY_OCCLUSION",
    "night": "NIGHT_PHOTO",
    "watermark": "WATERMARK",  # warn only: owners may reuse a photo of their own house
}


@dataclass
class Verdict:
    rejections: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def status(self) -> str:
        if self.rejections:
            return "rejected"
        return "accepted_with_warnings" if self.warnings else "accepted"


def evaluate(check: VisionCheck, reject_other: bool = True) -> Verdict:
    verdict = Verdict()
    if not check.safe:
        verdict.rejections.append("CONTENT_NOT_ALLOWED")  # fails closed
    if not check.is_exterior_photo:
        verdict.rejections.append("NOT_EXTERIOR")
    if not check.is_real_photo:
        verdict.rejections.append("NOT_A_PHOTO")
    if check.building_type in OUT_OF_SCOPE or (reject_other and check.building_type == "other"):
        verdict.rejections.append("OUT_OF_SCOPE_BUILDING")

    if check.multiple_buildings:
        verdict.warnings.append("MULTIPLE_BUILDINGS")
    if not check.house_fully_in_frame:
        verdict.warnings.append("HOUSE_CUT_OFF")
    for issue in check.issues:
        code = ISSUE_WARNINGS.get(issue)
        if code and code not in verdict.warnings:
            verdict.warnings.append(code)
    return verdict
