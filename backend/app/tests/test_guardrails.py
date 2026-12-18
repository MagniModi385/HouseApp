import pytest

from app.ai.providers.base import VisionCheck
from app.services.guardrails import evaluate

pytestmark = pytest.mark.nodb

GOOD = {
    "safe": True,
    "is_exterior_photo": True,
    "is_real_photo": True,
    "building_type": "independent_house",
    "house_fully_in_frame": True,
    "multiple_buildings": False,
    "issues": [],
    "confidence": 0.9,
}


def verdict(**changes):
    return evaluate(VisionCheck(**{**GOOD, **changes}))


def test_a_good_photo_is_accepted_cleanly():
    result = verdict()
    assert (result.status, result.rejections, result.warnings) == ("accepted", [], [])


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"safe": False}, "CONTENT_NOT_ALLOWED"),
        ({"is_exterior_photo": False}, "NOT_EXTERIOR"),
        ({"is_real_photo": False}, "NOT_A_PHOTO"),
        ({"building_type": "high_rise"}, "OUT_OF_SCOPE_BUILDING"),
        ({"building_type": "commercial"}, "OUT_OF_SCOPE_BUILDING"),
        ({"building_type": "none"}, "OUT_OF_SCOPE_BUILDING"),
    ],
)
def test_each_rejection_rule(changes, code):
    result = verdict(**changes)
    assert result.status == "rejected"
    assert result.rejections == [code]


@pytest.mark.parametrize(
    "building", ["independent_house", "bungalow", "low_rise_apartment", "row_house"]
)
def test_houses_and_small_apartment_buildings_are_in_scope(building):
    assert verdict(building_type=building).status == "accepted"


def test_other_buildings_are_refused_unless_the_admin_allows_them():
    # a temple, school or factory is not a house
    assert verdict(building_type="other").rejections == ["OUT_OF_SCOPE_BUILDING"]
    allowed = evaluate(VisionCheck(**{**GOOD, "building_type": "other"}), reject_other=False)
    assert allowed.status == "accepted"


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"multiple_buildings": True}, "MULTIPLE_BUILDINGS"),
        ({"house_fully_in_frame": False}, "HOUSE_CUT_OFF"),
        ({"issues": ["extreme_angle"]}, "EXTREME_ANGLE"),
        ({"issues": ["heavy_occlusion"]}, "HEAVY_OCCLUSION"),
        ({"issues": ["night"]}, "NIGHT_PHOTO"),
        ({"issues": ["watermark"]}, "WATERMARK"),
    ],
)
def test_each_warning_rule_keeps_the_photo(changes, code):
    result = verdict(**changes)
    assert result.status == "accepted_with_warnings"
    assert result.warnings == [code]
    assert result.rejections == []


def test_all_the_problems_are_reported_not_just_the_first():
    result = verdict(safe=False, is_exterior_photo=False, multiple_buildings=True)
    assert result.rejections == ["CONTENT_NOT_ALLOWED", "NOT_EXTERIOR"]
    assert result.warnings == ["MULTIPLE_BUILDINGS"]
    assert result.status == "rejected"


def test_a_rejection_wins_over_warnings():
    assert verdict(is_real_photo=False, issues=["night"]).status == "rejected"
