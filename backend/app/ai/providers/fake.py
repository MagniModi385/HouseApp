"""A stand-in model for development and tests: always says "a fine house photo"."""

from __future__ import annotations

from app.ai.providers.base import VisionCheck, VisionResult

PASSING_CHECK = VisionCheck(
    safe=True,
    is_exterior_photo=True,
    is_real_photo=True,
    building_type="independent_house",
    storeys_visible=2,
    house_fully_in_frame=True,
    multiple_buildings=False,
    issues=[],
    confidence=0.9,
)


class FakeVisionProvider:
    name = "fake"
    model = "fake-1"

    def __init__(self, check: VisionCheck | None = None) -> None:
        self._check = check or PASSING_CHECK

    def check_image(self, jpeg: bytes) -> VisionResult:
        return VisionResult(check=self._check, provider=self.name, model=self.model)
