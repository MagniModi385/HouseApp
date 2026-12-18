"""Previews: requesting, the job, reuse by hash, out-of-date, failure (plan P7.1, P7.9)."""

import io

import pytest
from PIL import Image

from app.models.image import Image as Photo
from app.models.job import Job
from app.models.render import Render
from app.worker import DEFAULT_HANDLERS, run_once

from .scene import PROJECTS, WALL_NET  # noqa: F401


@pytest.fixture(autouse=True)
def _jobs_use_the_fake_storage(monkeypatch, storage):
    monkeypatch.setattr("app.services.guardrail_job.get_storage", lambda: storage)
    monkeypatch.setattr("app.services.render.job.get_storage", lambda: storage)


def _renders_url(s, variant=None):
    return f"/api/v1/variants/{variant or s.variant}/renders"


def _request(client, s, light="left", variant=None):
    return client.post(_renders_url(s, variant), json={"light": light}, headers=s.headers)


def _list(client, s, light="left", variant=None):
    return client.get(_renders_url(s, variant), params={"light": light}, headers=s.headers).json()


def _work(session_factory, _n=None):
    """Run every waiting job (the upload's photo check is one of them)."""
    while run_once(session_factory, "test-worker", dict(DEFAULT_HANDLERS)) is not None:
        pass


def _paint_the_wall(s, colour="#B65C3A"):
    return s.put(
        [
            {
                "region_id": s.region["wall"],
                "material_id": s.material["paint-exterior-premium"],
                "options": {"colour_hex": colour},
            }
        ]
    )


def _render_jobs(db_session):
    return db_session.query(Job).filter(Job.type == "render").all()


def test_nothing_is_drawn_until_a_part_has_a_material(client, db_session, scene):
    response = _request(client, scene)
    assert response.status_code == 202
    (photo,) = response.json()
    assert photo["has_materials"] is False and photo["render"] is None
    assert _render_jobs(db_session) == []


def test_a_preview_is_made_by_the_worker_and_can_be_fetched(
    client,
    db_session,
    session_factory,
    storage,
    scene,
):
    assert _paint_the_wall(scene).status_code == 200
    (photo,) = _request(client, scene).json()
    assert photo["has_materials"] is True
    assert photo["render"]["status"] == "queued" and photo["render"]["url"] is None

    _work(session_factory)
    (photo,) = _list(client, scene)
    render = photo["render"]
    assert render["status"] == "succeeded" and render["stale"] is False
    assert render["url"] and photo["original_url"]
    assert render["seconds"] is not None

    row = db_session.get(Render, render["id"])
    picture = Image.open(io.BytesIO(storage.get_bytes(row.key)))
    original = Image.open(io.BytesIO(storage.get_bytes(db_session.query(Photo).one().working_key)))
    assert picture.size == original.size  # output dimensions equal the input
    assert (
        client.get(f"/api/v1/renders/{render['id']}", headers=scene.headers).json()["status"]
        == "succeeded"
    )


def test_the_same_inputs_reuse_the_picture_and_start_no_new_job(
    client, db_session, session_factory, scene
):
    _paint_the_wall(scene)
    first = _request(client, scene).json()[0]["render"]
    _work(session_factory)
    again = _request(client, scene).json()[0]["render"]
    assert again["id"] == first["id"] and again["status"] == "succeeded"
    assert len(_render_jobs(db_session)) == 1

    # asking while the first is still waiting does not queue it twice
    _paint_the_wall(scene, "#9CAF88")
    one = _request(client, scene).json()[0]["render"]
    two = _request(client, scene).json()[0]["render"]
    assert one["id"] == two["id"] and len(_render_jobs(db_session)) == 2


def test_a_change_makes_the_old_picture_out_of_date_and_keeps_it(client, session_factory, scene):
    _paint_the_wall(scene)
    first = _request(client, scene).json()[0]["render"]
    _work(session_factory)

    _paint_the_wall(scene, "#2F4A6B")
    (photo,) = _list(client, scene)
    assert photo["render"]["id"] == first["id"] and photo["render"]["stale"] is True
    assert photo["render"]["url"]  # the old picture is still there to look at

    newer = _request(client, scene).json()[0]["render"]
    assert newer["id"] != first["id"] and newer["stale"] is False
    _work(session_factory)
    assert _list(client, scene)[0]["render"]["status"] == "succeeded"


def test_moving_an_outline_also_makes_a_picture_out_of_date(client, session_factory, scene):
    _paint_the_wall(scene)
    _request(client, scene)
    _work(session_factory)
    assert _list(client, scene)[0]["render"]["stale"] is False
    client.put(
        f"/api/v1/images/{scene.image}/regions",
        json={"version": scene.version(), "regions": [
            {"id": scene.region["wall"], "label": "wall", "points": [[100, 100], [1100, 100], [1100, 760], [100, 760]]},
            {"id": scene.region["window"], "label": "window", "points": [[300, 300], [500, 300], [500, 500], [300, 500]]},
        ]},
        headers=scene.headers,
    )  # fmt: skip
    assert _list(client, scene)[0]["render"]["stale"] is True


def test_each_light_is_its_own_preview(client, db_session, session_factory, scene):
    _paint_the_wall(scene)
    left = _request(client, scene, "left").json()[0]["render"]
    right = _request(client, scene, "right").json()[0]["render"]
    assert left["id"] != right["id"] and right["light"] == "right"
    _work(session_factory, 2)
    assert _list(client, scene, "right")[0]["render"]["status"] == "succeeded"


def test_designs_have_their_own_pictures(client, session_factory, scene):
    _paint_the_wall(scene)
    other = client.post(
        f"/api/v1/projects/{scene.project}/variants",
        json={"name": "Design 2"},
        headers=scene.headers,
    ).json()["id"]
    assert _list(client, scene, variant=other)[0]["has_materials"] is False
    _request(client, scene)
    _work(session_factory)
    assert _list(client, scene, variant=other)[0]["render"] is None
    assert _list(client, scene)[0]["render"]["status"] == "succeeded"


def test_a_failing_render_is_recorded_and_can_be_tried_again(
    client,
    db_session,
    session_factory,
    monkeypatch,
    scene,
):
    _paint_the_wall(scene)
    first = _request(client, scene).json()[0]["render"]

    def broken(*_a, **_k):
        raise RuntimeError("the picture store is down")

    monkeypatch.setattr(
        "app.services.render.job.get_storage", lambda: type("S", (), {"get_bytes": broken})()
    )
    for job in _render_jobs(db_session):
        job.max_attempts = 1
    db_session.commit()
    _work(session_factory)

    render = _list(client, scene)[0]["render"]
    assert render["status"] == "failed" and render["error_code"] == "RENDER_FAILED"

    again = _request(client, scene).json()[0]["render"]
    assert again["id"] == first["id"] and again["status"] == "queued"  # the same row, tried again
    assert again["job_id"] != first["job_id"]


def test_a_photo_whose_wall_has_no_scale_is_reported_not_guessed(client, session_factory, scene):
    _paint_the_wall(scene)
    client.put(
        f"/api/v1/images/{scene.image}/planes",
        json={"version": scene.version(), "planes": [{"name": "Front", "corners": [[100, 100], [1100, 100], [1100, 800], [100, 800]]}]},
        headers=scene.headers,
    )  # fmt: skip
    regions = client.get(f"/api/v1/images/{scene.image}/regions", headers=scene.headers).json()[
        "regions"
    ]
    wall = next(r["id"] for r in regions if r["label"] == "wall")
    scene.put([{"region_id": wall, "material_id": scene.material["paint-exterior-premium"]}])
    _request(client, scene)
    _work(session_factory)
    render = _list(client, scene)[0]["render"]
    assert render["status"] == "succeeded"
    assert [w["code"] for w in render["warnings"]] == ["REGION_NOT_RENDERED"]


def test_somebody_elses_design_cannot_be_rendered_or_read(client, register, scene):
    _paint_the_wall(scene)
    render = _request(client, scene).json()[0]["render"]
    stranger = register()
    assert client.get(_renders_url(scene), headers=stranger["headers"]).status_code == 404
    assert client.post(_renders_url(scene), json={}, headers=stranger["headers"]).status_code == 404
    assert (
        client.get(f"/api/v1/renders/{render['id']}", headers=stranger["headers"]).status_code
        == 404
    )


def test_too_many_open_jobs_are_refused(client, db_session, monkeypatch, scene):
    from app.config import get_settings

    _paint_the_wall(scene)
    monkeypatch.setattr(get_settings(), "max_open_jobs_per_user", 1)
    first = _request(client, scene)
    assert first.status_code == 202  # one open job is the limit
    _paint_the_wall(scene, "#2F4A6B")  # a change means a second picture would be needed
    second = _request(client, scene)
    assert (second.status_code, second.json()["error_code"]) == (429, "TOO_MANY_OPEN_JOBS")
    # the refusal left nothing half-made behind
    assert db_session.query(Render).count() == 1
    reports = client.post(f"/api/v1/variants/{scene.variant}/report", headers=scene.headers)
    assert reports.status_code == 429
