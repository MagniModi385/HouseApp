"""Every route that takes an id must hide other people's data (plan P2.3).

The test walks the router table. A new route with an id parameter this test doesn't know
how to build fails here, so it can't be added without an ownership check being exercised.
"""

import re
import uuid

from fastapi.routing import APIRoute

from app.models.job import Job

PATH_PARAM = re.compile(r"{(\w+)}")


def _resources_of(client, db_session, account) -> dict[str, str]:
    """One resource of each kind, owned by `account`, keyed by its path parameter name."""
    project = client.post(
        "/api/v1/projects", json={"name": "Private"}, headers=account["headers"]
    ).json()
    job = Job(type="noop", owner_id=uuid.UUID(account["user"]["id"]))
    db_session.add(job)
    db_session.commit()
    return {"project_id": project["id"], "job_id": str(job.id)}


def test_other_users_get_404_on_every_route_with_an_id(client, db_session, register):
    owner, intruder = register(), register()
    ids = _resources_of(client, db_session, owner)

    checked = 0
    for route in client.app.routes:
        if not isinstance(route, APIRoute) or not route.path.startswith("/api/v1"):
            continue
        params = PATH_PARAM.findall(route.path)
        if not params:
            continue
        unknown = [p for p in params if p not in ids]
        assert not unknown, f"{route.path}: add a resource for {unknown} to _resources_of()"
        url = route.path.format(**ids)
        for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
            as_intruder = client.request(method, url, headers=intruder["headers"], json={})
            assert as_intruder.status_code == 404, (method, route.path, as_intruder.text)
            signed_out = client.request(method, url, json={})
            assert signed_out.status_code == 401, (method, route.path, signed_out.text)
            checked += 1

    assert checked >= 6  # projects (get, patch, delete, duplicate) and jobs (get, cancel)

    # Nothing happened to the owner's data
    assert (
        client.get(f"/api/v1/projects/{ids['project_id']}", headers=owner["headers"]).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/jobs/{ids['job_id']}", headers=owner["headers"]).json()["status"]
        == "queued"
    )
