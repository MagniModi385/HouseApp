"""The service's guardrails, with the stand-in engine (no model needed)."""

import io
import json
import os

import pytest
from fastapi.testclient import TestClient
from PIL import Image

os.environ["SEGMENTER_ENGINE"] = "fake"
os.environ["SEGMENTER_TOKEN"] = "secret"

from app import main  # noqa: E402


@pytest.fixture
def client():
    with TestClient(main.app) as c:
        yield c


def picture(w=400, h=300, fmt="JPEG") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (120, 130, 140)).save(buf, fmt)
    return buf.getvalue()


def call(client, prompts, data=None, token="secret", name="p.jpg"):
    headers = {"Authorization": f"Bearer {token}"} if token is not None else {}
    return client.post(
        "/v1/segment",
        files={"image": (name, data or picture(), "image/jpeg")},
        data={"prompts": json.dumps({"prompts": prompts})},
        headers=headers,
    )


CLICK = [{"points": [{"x": 200, "y": 150, "label": 1}]}]


def test_health_needs_no_key_and_says_the_engine(client):
    body = client.get("/health").json()
    assert body["status"] == "ok" and body["engine"] == "fake"
    assert body["finder"] in ("loading", "ready")


def test_a_click_returns_polygons_inside_the_picture(client):
    r = call(client, CLICK)
    assert r.status_code == 200
    body = r.json()
    assert (body["width"], body["height"]) == (400, 300)
    (result,) = body["results"]
    assert 0 < result["area_frac"] < 1 and result["polygons"]
    for x, y in result["polygons"][0]:
        assert 0 <= x <= 400 and 0 <= y <= 300


def test_a_box_and_many_prompts_work(client):
    prompts = [{"box": [50, 50, 150, 120]}, *CLICK]
    assert len(call(client, prompts).json()["results"]) == 2


@pytest.mark.parametrize("token", [None, "", "wrong", "secret "])
def test_the_secret_is_required(client, token):
    expected = 200 if token == "secret " else 401  # surrounding spaces are tolerated
    assert call(client, CLICK, token=token).status_code == expected


@pytest.mark.parametrize(
    ("prompts", "status"),
    [
        ([{"points": [{"x": 900, "y": 10}]}], 422),  # outside the picture
        ([{"points": [{"x": -1, "y": 10}]}], 422),
        ([{"box": [10, 10, 5, 50]}], 422),  # inverted
        ([{"box": [10, 10, 500, 50]}], 422),  # leaves the picture
        ([{}], 422),  # no click, no box
        ([], 422),
        ([{"points": [{"x": 1, "y": 1}] * 21}], 422),  # too many clicks
        ([CLICK[0]] * 65, 422),  # too many prompts
        ([{"points": [{"x": 5, "y": 5, "label": 2}]}], 422),
    ],
)
def test_bad_prompts_are_refused(client, prompts, status):
    assert call(client, prompts).status_code == status


def test_not_a_picture_and_oversized_pictures_are_refused(client):
    assert call(client, CLICK, data=b"not an image").status_code == 422
    assert call(client, CLICK, data=picture(5000, 100)).status_code == 413
    main.MAX_BYTES = 1000
    try:
        assert call(client, CLICK, data=picture(800, 600)).status_code == 413
    finally:
        main.MAX_BYTES = 10_000_000


def test_the_service_will_not_start_without_a_secret(monkeypatch):
    monkeypatch.setenv("SEGMENTER_TOKEN", "")
    monkeypatch.delenv("SEGMENTER_ALLOW_NO_TOKEN", raising=False)
    with pytest.raises(RuntimeError), TestClient(main.app):
        pass
