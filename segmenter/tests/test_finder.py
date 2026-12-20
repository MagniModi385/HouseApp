"""Finding parts: the merging and sanity rules (no model needed) and the endpoint with the stand-in finder."""

import io
import os
import time

import pytest
from fastapi.testclient import TestClient
from PIL import Image

os.environ["SEGMENTER_ENGINE"] = "fake"
os.environ["SEGMENTER_TOKEN"] = "secret"

from app import main  # noqa: E402
from app.finder import (  # noqa: E402
    _Box,
    box_polygon,
    confidence,
    edge_line,
    iou,
    merge_boxes,
    polygon_or_box,
    sensible,
)


def box(label, x0, y0, x1, y1, source="owl", raw=0.2):
    return _Box(label, min(1.0, raw / 0.3), [x0, y0, x1, y1], {source}, {source: raw})


def test_iou():
    assert iou([0, 0, 10, 10], [0, 0, 10, 10]) == 1.0
    assert iou([0, 0, 10, 10], [20, 20, 30, 30]) == 0.0
    assert 0.3 < iou([0, 0, 10, 10], [5, 0, 15, 10]) < 0.4


def test_two_models_seeing_the_same_window_make_one_likely_box():
    merged = merge_boxes([box("window", 10, 10, 50, 70, "owl", 0.12), box("window", 11, 9, 51, 71, "dino", 0.3)])
    assert len(merged) == 1
    assert merged[0].sources == {"owl", "dino"}
    assert confidence(merged[0]) == "likely"


def test_boxes_of_different_kinds_are_not_merged():
    merged = merge_boxes([box("window", 10, 10, 50, 70), box("door", 10, 10, 50, 70)])
    assert {b.label for b in merged} == {"window", "door"}


def test_a_weak_single_sighting_is_only_to_check_and_other_kinds_always_are():
    assert confidence(box("window", 0, 0, 10, 10, "owl", 0.12)) == "check"
    assert confidence(box("window", 0, 0, 10, 10, "owl", 0.28)) == "likely"
    assert confidence(box("door", 0, 0, 10, 10, "dino", 0.5)) == "likely"
    assert confidence(box("balcony", 0, 0, 10, 10, "owl", 0.9)) == "check"


def test_nonsense_boxes_are_dropped():
    size = (1000, 800)
    boxes = [
        box("window", 100, 100, 160, 180),          # fine
        box("window", 0, 0, 1000, 800),             # the whole picture
        box("window", 5, 5, 8, 8),                  # a speck
        box("door", 300, 300, 600, 400),            # wider than tall
        box("door", 300, 300, 380, 500),            # fine
        box("window", 310, 320, 370, 380),          # the glass inside that doorway
    ]
    kept = sensible(boxes, size)
    assert sorted((b.label, tuple(b.box)) for b in kept) == [
        ("door", (300, 300, 380, 500)),
        ("window", (100, 100, 160, 180)),
    ]


def test_too_many_windows_are_capped():
    boxes = [box("window", 10 + 30 * i, 10, 35 + 30 * i, 70, raw=0.1 + i / 1000) for i in range(60)]
    assert len(sensible(boxes, (2000, 1000))) == 40


def test_the_outline_is_the_boxs_own_when_the_mask_does_not_fit():
    b = [100.0, 100.0, 200.0, 300.0]
    good = [[100, 100], [200, 100], [200, 300], [100, 300]]
    assert polygon_or_box(b, [good], 0.9) == [[float(x), float(y)] for x, y in good]
    tiny = [[100, 100], [110, 100], [110, 110]]
    assert polygon_or_box(b, [tiny], 0.9) == box_polygon(b)
    assert polygon_or_box(b, [good], 0.3) == box_polygon(b)
    assert polygon_or_box(b, [], 0.9) == box_polygon(b)


@pytest.fixture
def client():
    with TestClient(main.app) as c:
        for _ in range(100):
            if c.get("/health").json()["finder"] == "ready":
                break
            time.sleep(0.05)
        yield c


def picture(w=800, h=600) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (120, 130, 140)).save(buf, "JPEG")
    return buf.getvalue()


def find(client, data=None, token="secret"):
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return client.post("/v1/find-parts", files={"image": ("p.jpg", data or picture(), "image/jpeg")}, headers=headers)


def test_the_finder_needs_the_key(client):
    assert find(client, token=None).status_code == 401
    assert find(client, token="wrong").status_code == 401


def test_it_returns_parts_inside_the_picture(client):
    r = find(client)
    assert r.status_code == 200
    body = r.json()
    assert (body["width"], body["height"]) == (800, 600)
    labels = [p["label"] for p in body["parts"]]
    assert labels[0] == "wall" and "window" in labels and "door" in labels
    wall = body["parts"][0]
    assert wall["confidence"] == "check" and "roof" in wall["note"]
    for part in body["parts"]:
        assert part["confidence"] in ("likely", "check")
        for x, y in part["polygon"]:
            assert 0 <= x <= 800 and 0 <= y <= 600


def test_a_bad_or_huge_picture_is_refused(client):
    assert find(client, data=b"not a picture").status_code == 422
    assert find(client, data=picture(5000, 100)).status_code == 413


def test_a_roof_may_fill_most_of_the_picture_but_a_window_may_not():
    size = (1000, 800)
    kept = sensible([box("roof", 0, 100, 1000, 700, raw=0.4), box("window", 0, 100, 1000, 700, raw=0.4)], size)
    assert [b.label for b in kept] == ["roof"]


def test_the_edge_line_follows_the_lowest_point_of_a_shape_from_left_to_right():
    # a roof that is lower on the right than on the left
    roof = [[100, 100], [900, 100], [900, 300], [100, 200]]
    line = edge_line(roof, (1000, 400), "bottom")
    assert line is not None and len(line) >= 2
    xs = [x for x, _ in line]
    assert xs == sorted(xs) and xs[0] == 100 and xs[-1] == 900
    assert line[0][1] < line[-1][1]  # lower at the right end (larger y)
    assert 190 <= line[0][1] <= 215 and 285 <= line[-1][1] <= 301
    top = edge_line(roof, (1000, 400), "top")
    assert top is not None and all(abs(y - 100) <= 1 for _, y in top)


def test_a_shape_too_narrow_for_a_line_gives_none():
    assert edge_line([[10, 10], [30, 10], [30, 50], [10, 50]], (200, 200), "bottom") is None


def test_the_stand_in_finder_returns_gates_parapets_and_a_closed_roof_outline(client):
    body = find(client).json()
    kinds = {p["label"]: p["geometry_type"] for p in body["parts"]}
    assert kinds["gate"] == "polygon" and kinds["parapet"] == "polygon"
    assert kinds["roof"] == "polygon" and "roof_edge" not in kinds
    roof = next(p for p in body["parts"] if p["label"] == "roof")
    assert len(roof["polygon"]) >= 3 and "roof" in roof["note"]
