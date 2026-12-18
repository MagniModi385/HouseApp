"""A calibrated 8 x 6 m wall with a window and a zone: the scene most Phase 6 to 9 tests use."""

import pytest

PROJECTS = "/api/v1/projects"
WALL = [[100, 100], [1100, 100], [1100, 800], [100, 800]]
# 1000 x 700 px = 8 m x 6 m = 48 m2
WINDOW = [[300, 300], [500, 300], [500, 500], [300, 500]]  # 1.6 m x 1.714 m
ZONE = [[100, 450], [1100, 450], [1100, 800], [100, 800]]  # lower half: 8 m x 3 m
WINDOW_M2 = 200 * 8 / 1000 * 200 * 6 / 700
ZONE_M2 = 24.0
OVERLAP_M2 = 200 * 8 / 1000 * 50 * 6 / 700  # the window's part inside the zone
WALL_NET = 48.0 - WINDOW_M2
ZONE_NET = ZONE_M2 - OVERLAP_M2


@pytest.fixture
def scene(client, register, catalogue):
    """A calibrated 8 x 6 m wall with a window and a lower-half zone, plus two variants' worth
    of materials to choose from."""
    from .helpers import make_jpeg

    me = register()
    project = client.post(PROJECTS, json={"name": "House"}, headers=me["headers"]).json()["id"]
    image = client.post(
        f"{PROJECTS}/{project}/images",
        files={"file": ("house.jpg", make_jpeg(1200, 900), "image/jpeg")},
        data={"side": "front"},
        headers=me["headers"],
    ).json()["image"]["id"]

    def version():
        return client.get(f"{PROJECTS}/{project}", headers=me["headers"]).json()["version"]

    client.put(
        f"/api/v1/images/{image}/planes",
        json={
            "version": version(),
            "planes": [
                {
                    "name": "Front",
                    "corners": WALL,
                    "calibration": {"method": "A", "width_m": 8.0, "height_m": 6.0},
                }
            ],
        },
        headers=me["headers"],
    )
    regions = client.put(
        f"/api/v1/images/{image}/regions",
        json={
            "version": version(),
            "regions": [
                {"label": "wall", "points": WALL},
                {"label": "window", "points": WINDOW},
                {"label": "custom_zone", "points": ZONE},
            ],
        },
        headers=me["headers"],
    ).json()["regions"]
    by_label = {r["label"]: r["id"] for r in regions}
    variant = client.post(
        f"{PROJECTS}/{project}/variants", json={"name": "Design 1"}, headers=me["headers"]
    ).json()

    class Scene:
        pass

    s = Scene()
    s.me, s.project, s.image, s.variant = me, project, image, variant["id"]
    s.region, s.material, s.version = by_label, catalogue, version
    s.headers = me["headers"]

    def put(items, variant_id=None, ver=None):
        return client.put(
            f"/api/v1/variants/{variant_id or s.variant}/assignments",
            json={"version": ver or version(), "assignments": items},
            headers=me["headers"],
        )

    def quantities(variant_id=None):
        response = client.get(
            f"/api/v1/variants/{variant_id or s.variant}/quantities", headers=me["headers"]
        )
        assert response.status_code == 200, response.text
        return response.json()

    s.put, s.quantities = put, quantities
    return s
