"""Find the parts for me: the app side, against a stand-in segmentation service (problem statement 5.2)."""

import httpx
import pytest

from app.ai.segmenter import SegmenterClient, clear_health_cache

from .test_segmentation_api import _photo, _use

WALL = [[100.0, 200.0], [1100.0, 200.0], [1100.0, 800.0], [100.0, 800.0]]
WINDOW = [[300.0, 350.0], [420.0, 350.0], [420.0, 500.0], [300.0, 500.0]]
DOOR = [[600.0, 450.0], [700.0, 450.0], [700.0, 800.0], [600.0, 800.0]]


def part(label, polygon, confidence="likely", note=None, score=0.6, geometry=None):
    found = {
        "label": label,
        "score": score,
        "confidence": confidence,
        "note": note,
        "polygon": polygon,
    }
    if geometry:
        found["geometry_type"] = geometry
    return found


class FakeFinderService:
    def __init__(self, parts=None, finder="ready", status=200, down=False):
        self.parts = (
            [
                part("wall", WALL, "check", "It includes the roof."),
                part("window", WINDOW),
                part("door", DOOR),
            ]
            if parts is None
            else parts
        )
        self.finder = finder
        self.status = status
        self.down = down
        self.calls = 0
        self.auth = None

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("no route")
        if request.url.path == "/health":
            return httpx.Response(200, json={"status": "ok", "engine": "x", "finder": self.finder})
        self.calls += 1
        self.auth = request.headers.get("authorization")
        if self.status != 200:
            return httpx.Response(self.status, json={"detail": "no"})
        return httpx.Response(
            200, json={"parts": self.parts, "seconds": 11.5, "engine": "test-finder"}
        )

    def client(self) -> SegmenterClient:
        return SegmenterClient("http://seg", "tok", transport=httpx.MockTransport(self.handler))


@pytest.fixture(autouse=True)
def _fresh_health():
    clear_health_cache()
    yield
    clear_health_cache()


def _find(client, me, image):
    return client.post(f"/api/v1/images/{image}/find-parts", headers=me["headers"])


def test_the_status_says_when_the_finder_is_ready(client, register):
    me = register()
    get = lambda: client.get("/api/v1/segmentation/status", headers=me["headers"]).json()  # noqa: E731
    _use(client, FakeFinderService(finder="loading"))
    assert get() == {"configured": True, "available": True, "find_parts": False}
    clear_health_cache()
    _use(client, FakeFinderService(finder="error"))
    assert get()["find_parts"] is False
    clear_health_cache()
    _use(client, FakeFinderService())
    assert get() == {"configured": True, "available": True, "find_parts": True}


def test_it_returns_the_suggested_parts_and_sends_the_secret(client, register):
    me = register()
    _, image = _photo(client, me)
    service = FakeFinderService()
    _use(client, service)
    response = _find(client, me, image)
    assert response.status_code == 200, response.text
    body = response.json()
    assert [p["label"] for p in body["parts"]] == ["wall", "window", "door"]
    wall = body["parts"][0]
    assert wall["confidence"] == "check" and wall["note"] == "It includes the roof."
    assert sorted(map(tuple, wall["points"])) == sorted(map(tuple, WALL))
    assert body["parts"][1]["confidence"] == "likely" and body["parts"][1]["note"] is None
    assert body["seconds"] == 11.5 and body["engine"] == "test-finder"
    assert service.auth == "Bearer tok" and service.calls == 1


def test_nothing_is_saved_by_finding(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeFinderService())
    _find(client, me, image)
    regions = client.get(f"/api/v1/images/{image}/regions", headers=me["headers"]).json()
    assert regions["regions"] == []


def test_outlines_are_clipped_to_the_photo_and_odd_kinds_and_scraps_are_dropped(client, register):
    me = register()
    _, image = _photo(client, me)  # 1200 x 900
    parts = [
        part("window", [[-50, 100], [300, 100], [300, 300], [-50, 300]]),
        part("sofa", WINDOW),  # not a kind of part
        part("door", [[10, 10], [11, 10]]),  # not an outline
        part("balcony", [[2000, 2000], [2100, 2000], [2100, 2100]]),  # entirely outside the photo
    ]
    _use(client, FakeFinderService(parts=parts))
    body = _find(client, me, image).json()
    assert [p["label"] for p in body["parts"]] == ["window"]
    for x, y in body["parts"][0]["points"]:
        assert 0 <= x <= 1200 and 0 <= y <= 900


def test_an_unknown_confidence_becomes_check(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeFinderService(parts=[part("window", WINDOW, confidence="sure")]))
    assert _find(client, me, image).json()["parts"][0]["confidence"] == "check"


@pytest.mark.parametrize(
    "service", [None, FakeFinderService(down=True), FakeFinderService(status=503)]
)
def test_when_it_is_not_there_the_user_is_told_to_draw_by_hand(client, register, service):
    me = register()
    _, image = _photo(client, me)
    _use(client, service)
    response = _find(client, me, image)
    assert response.status_code == 503
    assert response.json()["error_code"] == "DETECTION_UNAVAILABLE"


def test_a_photo_the_service_refuses_is_a_clear_error(client, register):
    me = register()
    _, image = _photo(client, me)
    _use(client, FakeFinderService(status=422))
    assert _find(client, me, image).status_code == 422


def test_someone_elses_photo_is_not_found_and_a_sign_in_is_needed(client, register):
    owner, other = register(), register()
    _, image = _photo(client, owner)
    _use(client, FakeFinderService())
    assert _find(client, other, image).status_code == 404
    assert client.post(f"/api/v1/images/{image}/find-parts").status_code == 401


def test_gates_parapets_and_roof_edge_lines_come_through_and_lines_stay_open(client, register):
    me = register()
    _, image = _photo(client, me)  # 1200 x 900
    line = [[-40.0, 300.0], [400.0, 280.0], [800.0, 290.0], [1300.0, 300.0]]
    parts = [
        part("gate", DOOR, "check"),
        part("parapet", WINDOW, "check"),
        part("roof_edge", line, "check", "The lower edge of the roof.", geometry="polyline"),
        part("railing", [[100.0, 700.0], [500.0, 690.0]], "check", geometry="polyline"),
        part("railing", WINDOW, "check"),  # an older answer: a closed shape for a railing
    ]
    _use(client, FakeFinderService(parts=parts))
    body = _find(client, me, image).json()
    kinds = [(p["label"], p["geometry_type"]) for p in body["parts"]]
    assert kinds == [
        ("gate", "polygon"),
        ("parapet", "polygon"),
        ("roof_edge", "polyline"),
        ("railing", "polyline"),
        ("railing", "polygon"),
    ]
    edge = body["parts"][2]
    assert edge["note"] == "The lower edge of the roof."
    assert len(edge["points"]) == 4  # an open line keeps its points
    assert all(0 <= x <= 1200 and 0 <= y <= 900 for x, y in edge["points"])  # inside the photo
