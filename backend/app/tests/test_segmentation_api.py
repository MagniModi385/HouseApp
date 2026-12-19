"""Click-to-outline: the app side, against a stand-in segmentation service (plan P5.2)."""

import json

import httpx
import pytest

from app.ai.segmenter import SegmenterClient, clear_health_cache, segmenter_dependency
from app.models.image import Image

from .helpers import make_jpeg

PROJECTS = "/api/v1/projects"
SQUARE = [[100.0, 100.0], [300.0, 100.0], [300.0, 260.0], [100.0, 260.0]]


class FakeService:
    """Records what it was asked and answers like the real service."""

    def __init__(self, polygons=None, status=200, down=False, healthy=True):
        self.calls = []
        self.polygons = SQUARE if polygons is None else polygons
        self.status = status
        self.down = down
        self.healthy = healthy

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("no route")
        if request.url.path == "/health":
            return httpx.Response(200, json={"status": "ok" if self.healthy else "loading"})
        self.calls.append(
            {
                "auth": request.headers.get("authorization"),
                "prompts": json.loads(
                    request.content.split(b'name="prompts"\r\n\r\n')[1].split(b"\r\n--")[0]
                )["prompts"],
            }
        )
        if self.status != 200:
            return httpx.Response(self.status, json={"detail": "refused"})
        polys = (
            [self.polygons]
            if self.polygons and isinstance(self.polygons[0][0], int | float)
            else self.polygons
        )
        return httpx.Response(
            200,
            json={"results": [{"score": 0.91, "area_frac": 0.12, "polygons": polys}]},
        )

    def client(self) -> SegmenterClient:
        return SegmenterClient("http://seg", "tok", transport=httpx.MockTransport(self.handler))


@pytest.fixture(autouse=True)
def _fresh_health():
    clear_health_cache()
    yield
    clear_health_cache()


def _use(client, service: FakeService | None):
    client.app.dependency_overrides[segmenter_dependency] = lambda: (
        service.client() if service else None
    )


def same_shape(a, b):
    """The same corners, whichever corner comes first."""
    return sorted(map(tuple, a)) == sorted(map(tuple, b))


def _photo(client, me):
    project = client.post(PROJECTS, json={"name": "House"}, headers=me["headers"]).json()["id"]
    image = client.post(
        f"{PROJECTS}/{project}/images",
        files={"file": ("house.jpg", make_jpeg(1200, 900), "image/jpeg")},
        headers=me["headers"],
    ).json()["image"]["id"]
    return project, image


def _click(client, me, image, points):
    return client.post(
        f"/api/v1/images/{image}/segment-point", json={"points": points}, headers=me["headers"]
    )


def test_status_says_when_it_is_not_set_up_or_down_or_ready(client, register):
    me = register()
    get = lambda: client.get("/api/v1/segmentation/status", headers=me["headers"]).json()  # noqa: E731
    _use(client, None)
    assert get() == {"configured": False, "available": False, "find_parts": False}
    clear_health_cache()
    _use(client, FakeService(down=True))
    assert get() == {"configured": True, "available": False, "find_parts": False}
    clear_health_cache()
    _use(client, FakeService(healthy=False))
    assert get() == {"configured": True, "available": False, "find_parts": False}  # still loading
    clear_health_cache()
    _use(client, FakeService())
    assert get() == {"configured": True, "available": True, "find_parts": False}


def test_the_status_needs_a_sign_in(client):
    assert client.get("/api/v1/segmentation/status").status_code == 401


def test_a_click_returns_an_outline_and_sends_the_secret(client, register):
    me = register()
    _, image = _photo(client, me)
    service = FakeService()
    _use(client, service)
    response = _click(client, me, image, [{"x": 200, "y": 180, "label": 1}])
    assert response.status_code == 200, response.text
    body = response.json()
    assert same_shape(body["polygon"], SQUARE) and body["extra_polygons"] == []
    assert body["score"] == pytest.approx(0.91) and body["area_frac"] == pytest.approx(0.12)
    assert service.calls[0]["auth"] == "Bearer tok"
    assert service.calls[0]["prompts"] == [{"points": [{"x": 200.0, "y": 180.0, "label": 1}]}]


def test_leave_out_clicks_travel_with_the_click(client, register):
    me = register()
    _, image = _photo(client, me)
    service = FakeService()
    _use(client, service)
    _click(client, me, image, [{"x": 200, "y": 180}, {"x": 250, "y": 200, "label": 0}])
    points = service.calls[0]["prompts"][0]["points"]
    assert [p["label"] for p in points] == [1, 0]


def test_a_second_shape_comes_back_as_an_extra(client, register):
    me = register()
    _, image = _photo(client, me)
    other = [[500.0, 500.0], [600.0, 500.0], [600.0, 600.0]]
    _use(client, FakeService(polygons=[SQUARE, other]))
    body = _click(client, me, image, [{"x": 200, "y": 180}]).json()
    assert same_shape(body["polygon"], SQUARE)
    assert len(body["extra_polygons"]) == 1 and same_shape(body["extra_polygons"][0], other)


def test_outlines_are_kept_inside_the_photo(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeService(polygons=[[-50, -50], [400, -20], [380, 300], [-10, 280]]))
    response = _click(client, me, image, [{"x": 200, "y": 180}])
    assert response.status_code == 200, response.text
    polygon = response.json()["polygon"]
    assert all(0 <= x <= 1200 and 0 <= y <= 900 for x, y in polygon)


@pytest.mark.parametrize(
    ("points", "code"),
    [
        ([{"x": 2000, "y": 10}], "SEGMENT_OUT_OF_IMAGE"),
        ([{"x": -1, "y": 10}], "SEGMENT_OUT_OF_IMAGE"),
    ],
)
def test_bad_clicks_are_refused_before_the_service_is_asked(client, register, points, code):
    me = register()
    _, image = _photo(client, me)
    service = FakeService()
    _use(client, service)
    response = _click(client, me, image, points)
    assert (response.status_code, response.json()["error_code"]) == (422, code)
    assert service.calls == []


def test_too_many_clicks_or_none_are_refused(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeService())
    assert _click(client, me, image, [{"x": 5, "y": 5}] * 11).status_code == 422
    assert _click(client, me, image, []).status_code == 422


def test_when_the_service_is_missing_or_down_the_app_says_draw_by_hand(client, register):
    me = register()
    _, image = _photo(client, me)
    for service in (None, FakeService(down=True), FakeService(status=500), FakeService(status=401)):
        _use(client, service)
        response = _click(client, me, image, [{"x": 200, "y": 180}])
        assert (response.status_code, response.json()["error_code"]) == (
            503,
            "DETECTION_UNAVAILABLE",
        )


def test_a_refusal_from_the_service_is_not_shown_as_an_outage(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeService(status=422))
    response = _click(client, me, image, [{"x": 200, "y": 180}])
    assert (response.status_code, response.json()["error_code"]) == (422, "SEGMENT_REFUSED")


def test_an_answer_with_no_usable_outline_says_try_another_spot(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeService(polygons=[[10, 10], [20, 20], [30, 30]]))  # a line, no area
    response = _click(client, me, image, [{"x": 200, "y": 180}])
    assert (response.status_code, response.json()["error_code"]) == (422, "SEGMENT_NO_OUTLINE")


def test_a_refused_photo_cannot_be_outlined(client, db_session, register):
    me = register()
    _, image = _photo(client, me)
    db_session.query(Image).update({"status": "rejected"})
    db_session.commit()
    _use(client, FakeService())
    assert _click(client, me, image, [{"x": 200, "y": 180}]).status_code == 409


def test_somebody_elses_photo_is_not_found(client, register):
    me, other = register(), register()
    _, image = _photo(client, me)
    _use(client, FakeService())
    assert _click(client, other, image, [{"x": 200, "y": 180}]).status_code == 404


def test_an_accepted_suggestion_is_stored_as_ai_and_becomes_edited_when_moved(client, register):
    me = register()
    project, image = _photo(client, me)

    def version():
        return client.get(f"{PROJECTS}/{project}", headers=me["headers"]).json()["version"]

    saved = client.put(
        f"/api/v1/images/{image}/regions",
        json={
            "version": version(),
            "regions": [{"label": "window", "points": SQUARE, "source": "ai"}],
        },
        headers=me["headers"],
    ).json()["regions"]
    assert saved[0]["source"] == "ai"
    moved = [[x + 10, y] for x, y in SQUARE]
    again = client.put(
        f"/api/v1/images/{image}/regions",
        json={
            "version": version(),
            "regions": [{"id": saved[0]["id"], "label": "window", "points": moved}],
        },
        headers=me["headers"],
    ).json()["regions"]
    assert again[0]["source"] == "ai_edited"


def test_clicks_that_only_leave_things_out_are_not_enough(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeService())
    assert _click(client, me, image, [{"x": 10, "y": 10, "label": 0}]).status_code == 422


def test_a_box_alone_is_enough_and_travels_to_the_service(client, register):
    me = register()
    _, image = _photo(client, me)
    service = FakeService()
    _use(client, service)
    response = client.post(
        f"/api/v1/images/{image}/segment-point",
        json={"box": [100, 100, 300, 260]},
        headers=me["headers"],
    )
    assert response.status_code == 200, response.text
    assert service.calls[0]["prompts"][0]["box"] == [100.0, 100.0, 300.0, 260.0]


@pytest.mark.parametrize(
    ("box", "code"),
    [
        ([300, 100, 100, 260], "SEGMENT_OUT_OF_IMAGE"),  # inverted
        ([100, 100, 1300, 260], "SEGMENT_OUT_OF_IMAGE"),  # leaves the photo
        ([-5, 10, 100, 100], "SEGMENT_OUT_OF_IMAGE"),
        ([100, 100, 103, 103], "SEGMENT_BOX_TOO_SMALL"),
    ],
)
def test_bad_boxes_are_refused_before_the_service_is_asked(client, register, box, code):
    me = register()
    _, image = _photo(client, me)
    service = FakeService()
    _use(client, service)
    response = client.post(
        f"/api/v1/images/{image}/segment-point", json={"box": box}, headers=me["headers"]
    )
    assert (response.status_code, response.json()["error_code"]) == (422, code)
    assert service.calls == []
