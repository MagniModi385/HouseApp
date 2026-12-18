import pytest

from app.models.job import Job
from app.worker import DEFAULT_HANDLERS, run_once

URL = "/api/v1/projects"


def _create(client, account, **fields):
    response = client.post(URL, json={"name": "House", **fields}, headers=account["headers"])
    assert response.status_code == 201, response.text
    return response.json()


def test_create_uses_india_defaults(client, register):
    project = _create(client, register())
    assert project["name"] == "House"
    assert project["currency"] == "INR"
    assert project["region_code"] == "IN"
    assert project["display_units"] == "imperial"
    assert project["storeys"] == 1
    assert project["version"] == 1
    assert project["surface_condition"] == "painted_good"
    assert project["scaffolding_mode"] == "none"


def test_create_validates_the_input(client, register):
    me = register()
    for bad in ({"name": ""}, {"name": "A", "storeys": 0}, {"name": "A", "display_units": "x"}):
        response = client.post(URL, json=bad, headers=me["headers"])
        assert response.status_code == 422, bad
        assert response.json()["error_code"] == "VALIDATION_ERROR"


def test_projects_need_a_signed_in_user(client):
    assert client.post(URL, json={"name": "A"}).status_code == 401
    assert client.get(URL).status_code == 401


def test_list_shows_only_my_projects_newest_first(client, register):
    me, other = register(), register()
    first = _create(client, me, name="First")
    second = _create(client, me, name="Second")
    _create(client, other, name="Not mine")
    listed = client.get(URL, headers=me["headers"]).json()
    assert [p["id"] for p in listed] == [second["id"], first["id"]]


def test_update_changes_fields_and_bumps_the_version(client, register):
    me = register()
    project = _create(client, me)
    response = client.patch(
        f"{URL}/{project['id']}",
        json={"version": 1, "name": " Renamed ", "storeys": 2, "display_units": "metric"},
        headers=me["headers"],
    )
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Renamed"
    assert body["storeys"] == 2
    assert body["display_units"] == "metric"
    assert body["version"] == 2
    assert body["region_code"] == "IN"  # untouched


def test_update_with_a_stale_version_is_a_conflict(client, register):
    me = register()
    project = _create(client, me)
    url = f"{URL}/{project['id']}"
    assert (
        client.patch(url, json={"version": 1, "name": "A"}, headers=me["headers"]).status_code
        == 200
    )
    stale = client.patch(url, json={"version": 1, "name": "B"}, headers=me["headers"])
    assert stale.status_code == 409
    body = stale.json()
    assert body["error_code"] == "VERSION_CONFLICT"
    assert body["details"] == {"current_version": 2}
    assert client.get(url, headers=me["headers"]).json()["name"] == "A"


def test_update_requires_the_version(client, register):
    me = register()
    project = _create(client, me)
    response = client.patch(f"{URL}/{project['id']}", json={"name": "A"}, headers=me["headers"])
    assert response.status_code == 422


def test_duplicate_copies_the_settings(client, register):
    me = register()
    project = _create(client, me, storeys=3, surface_condition="painted_peeling")
    response = client.post(f"{URL}/{project['id']}/duplicate", headers=me["headers"])
    assert response.status_code == 201
    copy = response.json()
    assert copy["id"] != project["id"]
    assert copy["name"] == "House (copy)"
    assert copy["storeys"] == 3
    assert copy["surface_condition"] == "painted_peeling"
    assert copy["version"] == 1


def test_delete_hides_the_project_and_queues_a_cleanup_job(
    client, db_session, session_factory, register
):
    me = register()
    project = _create(client, me)
    url = f"{URL}/{project['id']}"

    assert client.delete(url, headers=me["headers"]).status_code == 204
    assert client.get(url, headers=me["headers"]).status_code == 404
    assert client.get(URL, headers=me["headers"]).json() == []
    assert (
        client.patch(url, json={"version": 1, "name": "x"}, headers=me["headers"]).status_code
        == 404
    )

    job = db_session.query(Job).filter(Job.type == "cleanup_project").one()
    assert str(job.project_id) == project["id"]
    assert str(job.owner_id) == me["user"]["id"]

    run_once(session_factory, "worker-1", dict(DEFAULT_HANDLERS))
    db_session.refresh(job)
    assert job.status == "succeeded"
    assert job.result["files_deleted"] == 0


# ------------------------------------------------------------------ hostile and odd text
def test_names_lose_control_characters_and_extra_spaces(client, register):
    me = register()
    created = client.post(
        URL, json={"name": "  My\x00 \x07house\u202e   one\n"}, headers=me["headers"]
    )
    assert created.status_code == 201
    assert created.json()["name"] == "My house one"


@pytest.mark.parametrize("name", ["\x00\x01", "   ", "\u200b\u200b"])
def test_a_name_with_nothing_visible_is_refused(client, register, name):
    me = register()
    assert client.post(URL, json={"name": name}, headers=me["headers"]).status_code == 422


def test_markup_in_a_name_is_kept_as_plain_text(client, register):
    me = register()
    name = '<img src=x onerror=alert(1)> & "quotes"'
    assert client.post(URL, json={"name": name}, headers=me["headers"]).json()["name"] == name


@pytest.mark.parametrize("currency", ["<b>", "inr", "INRR", "12$", ""])
def test_a_currency_must_be_a_three_letter_code(client, register, currency):
    me = register()
    assert (
        client.post(
            URL, json={"name": "x", "currency": currency}, headers=me["headers"]
        ).status_code
        == 422
    )


def test_a_new_name_is_cleaned_on_update_too(client, register):
    me = register()
    project = client.post(URL, json={"name": "A"}, headers=me["headers"]).json()
    renamed = client.patch(
        f"{URL}/{project['id']}", json={"version": 1, "name": "B\x00\x00B"}, headers=me["headers"]
    )
    assert renamed.json()["name"] == "BB"
    blank = client.patch(
        f"{URL}/{project['id']}", json={"version": 2, "name": "\x00"}, headers=me["headers"]
    )
    assert blank.status_code == 422
