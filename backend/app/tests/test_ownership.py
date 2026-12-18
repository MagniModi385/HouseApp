"""Every route that takes an id must hide other people's data (plan P2.3).

The test walks the router table. A new route with an id parameter this test doesn't know
how to build fails here, so it can't be added without an ownership check being exercised.
"""

import re
import uuid

from app.models.job import Job
from app.models.render import Render
from app.models.report import Report

from .helpers import make_jpeg

PATH_PARAM = re.compile(r"{(\w+)}")


# Catalogue routes are the same for everyone, so they have no owner to hide. They are for
# administrators: another signed-in user gets 403, a signed-out caller 401.
ADMIN_ONLY = {"/api/v1/materials/{material_id}"}


def _resources_of(client, db_session, account) -> dict[str, str]:
    """One resource of each kind, owned by `account`, keyed by its path parameter name."""
    project = client.post(
        "/api/v1/projects", json={"name": "Private"}, headers=account["headers"]
    ).json()
    job = Job(type="noop", owner_id=uuid.UUID(account["user"]["id"]))
    db_session.add(job)
    db_session.commit()
    upload = client.post(
        f"/api/v1/projects/{project['id']}/images",
        files={"file": ("house.jpg", make_jpeg(), "image/jpeg")},
        headers=account["headers"],
    )
    assert upload.status_code == 202, upload.text
    sides = client.get(f"/api/v1/projects/{project['id']}/sides", headers=account["headers"])
    variant = client.post(
        f"/api/v1/projects/{project['id']}/variants",
        json={"name": "Design 1"},
        headers=account["headers"],
    ).json()
    image_id = upload.json()["image"]["id"]
    render = Render(
        variant_id=uuid.UUID(variant["id"]),
        image_id=uuid.UUID(image_id),
        input_hash="0" * 64,
        renderer_version="1.0.0",
    )
    report = Report(variant_id=uuid.UUID(variant["id"]))
    db_session.add_all([render, report])
    db_session.commit()
    return {
        "report_id": str(report.id),
        "render_id": str(render.id),
        "variant_id": variant["id"],
        "material_id": str(uuid.uuid4()),
        "project_id": project["id"],
        "job_id": str(job.id),
        "image_id": upload.json()["image"]["id"],
        "side_id": sides.json()[0]["id"],
    }


def test_other_users_get_404_on_every_route_with_an_id(client, db_session, register):
    owner, intruder = register(), register()
    ids = _resources_of(client, db_session, owner)

    checked = 0
    # The OpenAPI schema lists every route whatever way FastAPI stores them internally.
    for path, operations in sorted(client.app.openapi()["paths"].items()):
        if not path.startswith("/api/v1"):
            continue
        params = PATH_PARAM.findall(path)
        if not params:
            continue
        unknown = [p for p in params if p not in ids]
        assert not unknown, f"{path}: add a resource for {unknown} to _resources_of()"
        url = path.format(**ids)
        for method in sorted(m.upper() for m in operations):
            as_intruder = client.request(method, url, headers=intruder["headers"], json={})
            expected = 403 if path in ADMIN_ONLY and method != "GET" else 404
            assert as_intruder.status_code == expected, (method, path, as_intruder.text)
            signed_out = client.request(method, url, json={})
            assert signed_out.status_code == 401, (method, path, signed_out.text)
            checked += 1

    # projects (get, patch, delete, duplicate), their photos, sides and measurements, photos
    # (get, patch, delete, recheck), their walls and outlines (get, put each), designs
    # (rename, delete, assignments get and put, quantities) and jobs
    assert checked >= 31

    # Nothing happened to the owner's data
    assert (
        client.get(f"/api/v1/projects/{ids['project_id']}", headers=owner["headers"]).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/jobs/{ids['job_id']}", headers=owner["headers"]).json()["status"]
        == "queued"
    )
