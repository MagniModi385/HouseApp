import uuid
from datetime import UTC, datetime, timedelta

import pytest

from app.ai.providers.base import ProviderUnavailable, VisionCheck
from app.ai.providers.fake import PASSING_CHECK, FakeVisionProvider
from app.config import get_settings
from app.models.ai_call import AiCall
from app.models.image import Image
from app.models.job import Job
from app.services import settings_service
from app.worker import DEFAULT_HANDLERS, run_once

from .helpers import make_jpeg, make_photo, to_bytes

PROJECTS = "/api/v1/projects"


@pytest.fixture(autouse=True)
def _jobs_use_the_fake_storage(monkeypatch, storage):
    monkeypatch.setattr("app.services.guardrail_job.get_storage", lambda: storage)


def _project(client, account) -> str:
    response = client.post(PROJECTS, json={"name": "House"}, headers=account["headers"])
    return response.json()["id"]


def _upload(client, account, project_id, data=None, name="house.jpg", side=None):
    files = {"file": (name, data if data is not None else make_jpeg(), "image/jpeg")}
    return client.post(
        f"{PROJECTS}/{project_id}/images",
        files=files,
        data={"side": side} if side else None,
        headers=account["headers"],
    )


def _run_worker(session_factory, db_session):
    job = run_once(session_factory, "test-worker", dict(DEFAULT_HANDLERS))
    db_session.expire_all()
    return job


def _use_provider(monkeypatch, provider):
    monkeypatch.setattr(
        "app.services.guardrail_job.get_vision_provider", lambda settings=None: provider
    )


class _DownProvider:
    name = "down"
    model = "down-1"

    def check_image(self, jpeg):
        raise ProviderUnavailable("the vision service is down")


class _MustNotBeCalled:
    name = "never"
    model = "never-1"

    def check_image(self, jpeg):
        raise AssertionError("the model must not be called")


def _check(**changes) -> VisionCheck:
    return VisionCheck(**{**PASSING_CHECK.model_dump(), **changes})


# ------------------------------------------------------------------ upload
def test_upload_stores_three_stripped_copies_and_queues_the_check(
    client, db_session, storage, register
):
    me = register()
    project = _project(client, me)
    response = _upload(client, me, project, side="front")

    assert response.status_code == 202
    body = response.json()
    image = body["image"]
    assert image["status"] == "checking"
    assert image["side"] == "front"
    assert image["filename"] == "house.jpg"
    assert (image["width"], image["height"]) == (1200, 900)
    assert image["urls"]["thumb"].startswith("memory://")
    assert image["urls"]["original"] is None  # only the single-photo view carries it

    assert sorted(k.rsplit("/", 1)[1] for k in storage.objects) == [
        "original.jpg",
        "thumb.jpg",
        "working.jpg",
    ]
    assert all(b"Exif" not in data[:4096] for data in storage.objects.values())

    job = db_session.get(Job, uuid.UUID(body["job_id"]))
    assert job.type == "guardrail_check"
    assert job.payload == {"image_id": image["id"]}
    assert str(job.owner_id) == me["user"]["id"]


def test_upload_needs_a_signed_in_owner(client, register):
    me, other = register(), register()
    project = _project(client, me)
    data = make_jpeg()
    assert (
        client.post(f"{PROJECTS}/{project}/images", files={"file": ("a.jpg", data)}).status_code
        == 401
    )
    assert _upload(client, other, project, data).status_code == 404


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (make_jpeg(600, 400), "RESOLUTION_TOO_LOW"),
        (make_jpeg(kind="blurry"), "IMAGE_BLURRY"),
        (b"just some text, not a photo", "UNSUPPORTED_FORMAT"),
        (b"\xff\xd8\xff" + b"0" * (15 * 1024 * 1024), "FILE_TOO_LARGE"),
    ],
)
def test_bad_uploads_are_refused_with_a_code_and_leave_nothing_behind(
    client, db_session, storage, register, data, code
):
    me = register()
    project = _project(client, me)
    response = _upload(client, me, project, data)

    assert response.status_code == 400
    assert response.json()["error_code"] == code
    assert storage.objects == {}
    assert db_session.query(Image).count() == 0
    assert db_session.query(Job).filter(Job.type == "guardrail_check").count() == 0


def test_a_dark_photo_is_kept_with_a_warning(client, db_session, session_factory, register):
    me = register()
    project = _project(client, me)
    image = _upload(client, me, project, make_jpeg(kind="dark")).json()["image"]
    assert image["check"]["warnings"] == ["TOO_DARK"]

    _run_worker(session_factory, db_session)
    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "accepted_with_warnings"
    assert shown["check"]["warnings"] == ["TOO_DARK"]


def test_the_same_photo_twice_gets_a_duplicate_warning(client, register):
    me = register()
    project = _project(client, me)
    data = make_jpeg(seed=4)
    first = _upload(client, me, project, data).json()["image"]
    second = _upload(client, me, project, data).json()["image"]
    assert "DUPLICATE_PHOTO" not in first["check"]["warnings"]
    assert "DUPLICATE_PHOTO" in second["check"]["warnings"]


def test_the_file_name_is_cleaned(client, register):
    me = register()
    project = _project(client, me)
    image = _upload(client, me, project, name="..\\..\\etc\\evil.jpg").json()["image"]
    assert image["filename"] == "evil.jpg"


def test_a_project_holds_a_limited_number_of_photos(client, monkeypatch, register):
    monkeypatch.setattr(get_settings(), "max_images_per_project", 1)
    me = register()
    project = _project(client, me)
    assert _upload(client, me, project, make_jpeg(seed=1)).status_code == 202
    second = _upload(client, me, project, make_jpeg(seed=2))
    assert second.status_code == 400
    assert second.json()["error_code"] == "PROJECT_IMAGE_LIMIT"


# ------------------------------------------------------------------ the Stage 2 check
def test_a_good_photo_is_accepted_and_the_call_is_recorded(
    client, db_session, session_factory, register
):
    me = register()
    project = _project(client, me)
    image = _upload(client, me, project).json()["image"]

    job = _run_worker(session_factory, db_session)
    assert job.status == "succeeded"

    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "accepted"
    assert shown["check"]["warnings"] == []
    assert shown["check"]["building_type"] == "independent_house"
    assert shown["check"]["storeys_visible"] == 2
    assert shown["urls"]["original"].startswith("memory://")

    call = db_session.query(AiCall).one()
    assert (call.provider, call.purpose, call.status) == ("fake", "guardrail_check", "ok")
    assert str(call.user_id) == me["user"]["id"]


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        ({"is_exterior_photo": False}, "NOT_EXTERIOR"),
        ({"is_real_photo": False}, "NOT_A_PHOTO"),
        ({"building_type": "high_rise"}, "OUT_OF_SCOPE_BUILDING"),
        ({"safe": False}, "CONTENT_NOT_ALLOWED"),
    ],
)
def test_the_model_can_reject_a_photo(
    client, db_session, session_factory, monkeypatch, register, changes, code
):
    _use_provider(monkeypatch, FakeVisionProvider(_check(**changes)))
    me = register()
    image = _upload(client, me, _project(client, me)).json()["image"]
    _run_worker(session_factory, db_session)

    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "rejected"
    assert shown["check"]["rejections"] == [code]


def test_warnings_from_the_model_join_the_local_ones(
    client, db_session, session_factory, monkeypatch, register
):
    _use_provider(monkeypatch, FakeVisionProvider(_check(multiple_buildings=True)))
    me = register()
    image = _upload(client, me, _project(client, me), make_jpeg(kind="dark")).json()["image"]
    _run_worker(session_factory, db_session)

    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "accepted_with_warnings"
    assert shown["check"]["warnings"] == ["TOO_DARK", "MULTIPLE_BUILDINGS"]


def test_a_busy_model_is_retried_before_the_photo_is_left_pending(
    client, db_session, session_factory, monkeypatch, register
):
    _use_provider(monkeypatch, _DownProvider())
    me = register()
    image = _upload(client, me, _project(client, me)).json()["image"]

    job = _run_worker(session_factory, db_session)
    assert job.status == "queued"  # will be tried again later
    assert (
        client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()["status"]
        == "checking"
    )

    stored = db_session.query(Job).filter(Job.type == "guardrail_check").one()
    stored.attempts = stored.max_attempts - 1  # the next try is the last one
    stored.run_after = datetime.now(UTC) - timedelta(seconds=1)  # skip the retry delay
    db_session.commit()
    _run_worker(session_factory, db_session)

    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "check_pending"
    assert shown["check"]["pending_reason"] == "PROVIDER_UNAVAILABLE"


def test_a_delayed_photo_can_be_re_checked_once_the_model_is_back(
    client, db_session, session_factory, monkeypatch, register
):
    _use_provider(monkeypatch, _DownProvider())
    me = register()
    image = _upload(client, me, _project(client, me)).json()["image"]
    stored = db_session.query(Job).one()
    stored.attempts = stored.max_attempts - 1
    db_session.commit()
    _run_worker(session_factory, db_session)

    _use_provider(monkeypatch, FakeVisionProvider())
    again = client.post(f"/api/v1/images/{image['id']}/recheck", headers=me["headers"])
    assert again.status_code == 202
    assert again.json()["image"]["status"] == "checking"
    _run_worker(session_factory, db_session)

    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "accepted"
    assert shown["check"]["pending_reason"] is None


def test_only_a_delayed_photo_can_be_re_checked(client, db_session, session_factory, register):
    me = register()
    image = _upload(client, me, _project(client, me)).json()["image"]
    response = client.post(f"/api/v1/images/{image['id']}/recheck", headers=me["headers"])
    assert response.status_code == 409
    assert response.json()["error_code"] == "IMAGE_NOT_RECHECKABLE"


def test_switching_ai_off_leaves_photos_pending_without_calling_the_model(
    client, db_session, session_factory, monkeypatch, register
):
    _use_provider(monkeypatch, _MustNotBeCalled())
    me = register()
    settings_service.save(db_session, {"ai_enabled": False}, uuid.UUID(me["user"]["id"]))
    image = _upload(client, me, _project(client, me)).json()["image"]
    _run_worker(session_factory, db_session)

    shown = client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).json()
    assert shown["status"] == "check_pending"
    assert shown["check"]["pending_reason"] == "AI_DISABLED"
    assert db_session.query(AiCall).count() == 0


def test_the_daily_quota_per_user_is_enforced(client, db_session, session_factory, register):
    me = register()
    settings_service.save(db_session, {"ai_user_daily_quota": 1}, uuid.UUID(me["user"]["id"]))
    project = _project(client, me)
    first = _upload(client, me, project, make_jpeg(seed=1)).json()["image"]
    second = _upload(client, me, project, make_jpeg(seed=2)).json()["image"]
    _run_worker(session_factory, db_session)
    _run_worker(session_factory, db_session)

    one = client.get(f"/api/v1/images/{first['id']}", headers=me["headers"]).json()
    two = client.get(f"/api/v1/images/{second['id']}", headers=me["headers"]).json()
    assert one["status"] == "accepted"
    assert two["status"] == "check_pending"
    assert two["check"]["pending_reason"] == "AI_QUOTA_EXCEEDED"


# ------------------------------------------------------------------ list, tag, delete
def test_list_shows_the_projects_photos_only(client, register):
    me = register()
    mine, other = _project(client, me), _project(client, me)
    _upload(client, me, mine, make_jpeg(seed=1))
    _upload(client, me, mine, make_jpeg(seed=2))
    _upload(client, me, other, make_jpeg(seed=3))
    listed = client.get(f"{PROJECTS}/{mine}/images", headers=me["headers"]).json()
    assert len(listed) == 2
    assert all(item["project_id"] == mine for item in listed)


def test_a_photo_can_be_tagged_with_a_side_and_untagged(client, register):
    me = register()
    project = _project(client, me)
    image = _upload(client, me, project).json()["image"]
    url = f"/api/v1/images/{image['id']}"

    tagged = client.patch(url, json={"side": "rear"}, headers=me["headers"])
    assert tagged.status_code == 200
    assert tagged.json()["side"] == "rear"

    cleared = client.patch(url, json={"side": None}, headers=me["headers"])
    assert cleared.json()["side"] is None

    unknown = client.patch(url, json={"side": "roof"}, headers=me["headers"])
    assert unknown.status_code == 404
    assert unknown.json()["error_code"] == "SIDE_NOT_FOUND"


def test_every_project_has_the_four_sides(client, register):
    me = register()
    project = _project(client, me)
    _upload(client, me, project, side="front")
    sides = client.get(f"{PROJECTS}/{project}/sides", headers=me["headers"]).json()
    assert [s["name"] for s in sides] == ["front", "left", "right", "rear"]
    assert [s["image_count"] for s in sides] == [1, 0, 0, 0]
    assert {s["mode"] for s in sides} == {"photo"}


def test_a_duplicated_project_has_its_own_sides_and_no_photos(client, register):
    me = register()
    project = _project(client, me)
    _upload(client, me, project, side="front")
    copy = client.post(f"{PROJECTS}/{project}/duplicate", headers=me["headers"]).json()["id"]
    sides = client.get(f"{PROJECTS}/{copy}/sides", headers=me["headers"]).json()
    assert [s["image_count"] for s in sides] == [0, 0, 0, 0]
    assert client.get(f"{PROJECTS}/{copy}/images", headers=me["headers"]).json() == []


def test_deleting_a_photo_removes_its_files_and_cancels_nothing_else(
    client, db_session, session_factory, storage, register
):
    me = register()
    project = _project(client, me)
    keep = _upload(client, me, project, make_jpeg(seed=1)).json()["image"]
    gone = _upload(client, me, project, make_jpeg(seed=2)).json()["image"]
    assert len(storage.objects) == 6

    assert client.delete(f"/api/v1/images/{gone['id']}", headers=me["headers"]).status_code == 204
    assert len(storage.objects) == 3
    assert client.get(f"/api/v1/images/{gone['id']}", headers=me["headers"]).status_code == 404
    assert client.get(f"/api/v1/images/{keep['id']}", headers=me["headers"]).status_code == 200

    # the waiting check for the deleted photo is skipped, not an error
    results = [_run_worker(session_factory, db_session) for _ in range(2)]
    assert [job.status for job in results] == ["succeeded", "succeeded"]
    assert sorted(("skipped" in job.result) for job in results) == [False, True]


def test_deleting_a_project_does_not_leave_its_photos_reachable(client, register):
    me = register()
    project = _project(client, me)
    image = _upload(client, me, project).json()["image"]
    assert client.delete(f"{PROJECTS}/{project}", headers=me["headers"]).status_code == 204
    assert client.get(f"/api/v1/images/{image['id']}", headers=me["headers"]).status_code == 404
    assert client.get(f"{PROJECTS}/{project}/images", headers=me["headers"]).status_code == 404


def test_png_uploads_work_too(client, register):
    me = register()
    data = to_bytes(make_photo(1200, 900), "PNG")
    response = client.post(
        f"{PROJECTS}/{_project(client, me)}/images",
        files={"file": ("house.png", data, "image/png")},
        headers=me["headers"],
    )
    assert response.status_code == 202


def test_a_filename_is_cleaned_and_shortened(client, register):
    me = register()
    project = _project(client, me)
    name = "..\\..\\evil   name" + "x" * 400 + ".jpg"
    response = client.post(
        f"/api/v1/projects/{project}/images",
        files={"file": (name, make_jpeg(), "image/jpeg")},
        headers=me["headers"],
    )
    assert response.status_code == 202, response.text
    shown = response.json()["image"]["filename"]
    assert "\\" not in shown and "/" not in shown
    assert len(shown) <= 255 and shown.startswith("evil name")
