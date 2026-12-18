"""Catalogue, variants, assignments and the quantities that follow (plan P6)."""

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


def _rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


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


def _lines(result, kind=None, label=None, slug=None):
    return [
        line
        for line in result["lines"]
        if (kind is None or line["kind"] == kind)
        and (label is None or line["label"] == label)
        and (slug is None or (line["material"] and line["material"]["slug"] == slug))
    ]


# ------------------------------------------------------------------ catalogue
def test_the_catalogue_lists_every_category_with_two_choices(client, register, catalogue):
    me = register()
    materials = client.get("/api/v1/materials", headers=me["headers"]).json()
    by_category: dict[str, int] = {}
    for m in materials:
        by_category[m["category"]] = by_category.get(m["category"], 0) + 1
    for category in (
        "paint", "texture", "stone_cladding", "tiles", "panels", "glass_railing", "metal_railing"
    ):  # fmt: skip
        assert by_category.get(category, 0) >= 2, category
    assert "accessory" not in by_category  # bought for you, never picked
    assert all(m["is_sample"] for m in materials)  # D2: sample values, said so


def test_the_catalogue_can_be_filtered_by_part_and_category(client, register, catalogue):
    me = register()
    railing = client.get("/api/v1/materials?label=railing", headers=me["headers"]).json()
    assert {m["category"] for m in railing} >= {"glass_railing", "metal_railing"}
    assert all("railing" in m["applicable_labels"] for m in railing)
    tiles = client.get("/api/v1/materials?category=tiles", headers=me["headers"]).json()
    assert tiles and {m["category"] for m in tiles} == {"tiles"}
    accessories = client.get("/api/v1/materials?category=accessory", headers=me["headers"]).json()
    assert {m["slug"] for m in accessories} >= {"primer-exterior", "grout-tile"}


def test_signed_out_people_cannot_read_the_catalogue(client):
    assert client.get("/api/v1/materials").status_code == 401


def test_only_an_admin_can_change_the_catalogue(client, db_session, register, catalogue):
    me = register()
    target = catalogue["paint-exterior-economy"]
    refused = client.patch(
        f"/api/v1/materials/{target}", json={"wastage_pct": 5}, headers=me["headers"]
    )
    assert (refused.status_code, refused.json()["error_code"]) == (403, "ADMIN_REQUIRED")

    from app.models.user import User

    db_session.query(User).filter(User.email == me["email"]).update({"is_admin": True})
    db_session.commit()
    changed = client.patch(
        f"/api/v1/materials/{target}",
        json={"wastage_pct": 5, "rate_per_unit_minor": 31000},
        headers=me["headers"],
    )
    assert changed.status_code == 200
    body = changed.json()
    assert body["wastage_pct"] == 5 and body["rate_per_unit_minor"] == 31000
    assert body["is_sample"] is False and body["rates_source"] == "admin"  # a rate edit is dated


def test_an_admin_can_add_a_material_and_bad_input_is_refused(
    client, db_session, register, catalogue
):
    me = register()
    from app.models.user import User

    db_session.query(User).filter(User.email == me["email"]).update({"is_admin": True})
    db_session.commit()
    body = {
        "slug": "paint-test", "name": "Test paint", "category": "paint", "calc_method": "coverage",
        "unit": "L", "coverage_m2_per_unit_per_coat": 10, "applicable_labels": ["wall"],
        "pack_sizes": [{"size": 4, "price_minor": 100000}], "accessories": ["primer-exterior"],
    }  # fmt: skip
    ok = client.post("/api/v1/materials", json=body, headers=me["headers"])
    assert ok.status_code == 201 and ok.json()["rates_source"] == "admin"
    assert client.post("/api/v1/materials", json=body, headers=me["headers"]).status_code == 409
    bad_label = {**body, "slug": "paint-test-2", "applicable_labels": ["roof"]}
    assert (
        client.post("/api/v1/materials", json=bad_label, headers=me["headers"]).status_code == 422
    )
    bad_accessory = {**body, "slug": "paint-test-3", "accessories": ["nope"]}
    assert (
        client.post("/api/v1/materials", json=bad_accessory, headers=me["headers"]).status_code
        == 422
    )


def test_seeding_twice_does_not_duplicate_or_overwrite(db_session, catalogue):
    from app.models.material import Material
    from app.services.catalogue import seed_materials

    row = db_session.query(Material).filter_by(slug="paint-exterior-economy").one()
    row.wastage_pct = 3.0
    db_session.commit()
    assert seed_materials(db_session) == 0
    db_session.expire_all()
    assert (
        db_session.query(Material).filter_by(slug="paint-exterior-economy").one().wastage_pct == 3.0
    )


# ------------------------------------------------------------------ variants
def test_variants_can_be_created_renamed_copied_and_deleted(client, scene):
    base = f"{PROJECTS}/{scene.project}/variants"
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    copy = client.post(
        base, json={"name": "Design 2", "copy_from_id": scene.variant}, headers=scene.headers
    )
    assert copy.status_code == 201
    assert copy.json()["assignment_count"] == 1 and copy.json()["copied_from_id"] == scene.variant

    renamed = client.patch(
        f"/api/v1/variants/{copy.json()['id']}", json={"name": "Blue house"}, headers=scene.headers
    )
    assert renamed.json()["name"] == "Blue house"
    listing = client.get(base, headers=scene.headers).json()
    assert [v["name"] for v in listing] == ["Design 1", "Blue house"]

    assert (
        client.delete(f"/api/v1/variants/{copy.json()['id']}", headers=scene.headers).status_code
        == 204
    )
    assert len(client.get(base, headers=scene.headers).json()) == 1
    # the original keeps its material
    assert (
        len(
            client.get(
                f"/api/v1/variants/{scene.variant}/assignments", headers=scene.headers
            ).json()["assignments"]
        )
        == 1
    )


def test_a_project_holds_at_most_ten_variants(client, scene):
    base = f"{PROJECTS}/{scene.project}/variants"
    for n in range(9):
        assert client.post(base, json={"name": f"V{n}"}, headers=scene.headers).status_code == 201
    over = client.post(base, json={"name": "One too many"}, headers=scene.headers)
    assert (over.status_code, over.json()["error_code"]) == (422, "VARIANT_LIMIT")


def test_a_variant_to_copy_must_belong_to_the_project(client, register, scene):
    other = register()
    theirs = client.post(f"{PROJECTS}", json={"name": "Other"}, headers=other["headers"]).json()[
        "id"
    ]
    foreign = client.post(
        f"{PROJECTS}/{theirs}/variants", json={"name": "Theirs"}, headers=other["headers"]
    ).json()["id"]
    response = client.post(
        f"{PROJECTS}/{scene.project}/variants",
        json={"name": "Steal", "copy_from_id": foreign},
        headers=scene.headers,
    )
    assert response.status_code == 404


def test_variants_keep_separate_assignments(client, scene):
    second = client.post(
        f"{PROJECTS}/{scene.project}/variants", json={"name": "Design 2"}, headers=scene.headers
    ).json()["id"]
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["texture-sand-finish"]}],
        variant_id=second,
    )
    first_lines = _lines(scene.quantities(), kind="material")
    second_lines = _lines(scene.quantities(second), kind="material")
    assert first_lines[0]["material"]["slug"] == "paint-exterior-premium"
    assert second_lines[0]["material"]["slug"] == "texture-sand-finish"


# ------------------------------------------------------------------ assignments
def test_a_material_that_does_not_suit_the_part_is_refused(client, scene):
    response = scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["glass-railing-framed"]}]
    )
    assert response.status_code == 422
    assert response.json()["error_code"] == "MATERIAL_NOT_APPLICABLE"
    # a refused save changes nothing, not even the version
    assert scene.version() == 3
    assert (
        client.get(f"/api/v1/variants/{scene.variant}/assignments", headers=scene.headers).json()[
            "assignments"
        ]
        == []
    )


def test_an_opening_takes_no_wall_finish(scene):
    response = scene.put(
        [
            {
                "region_id": scene.region["window"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    assert response.json()["error_code"] == "MATERIAL_NOT_APPLICABLE"


def test_accessories_cannot_be_picked_directly(scene):
    response = scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["primer-exterior"]}]
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    ("item", "status", "code"),
    [
        ({}, 422, "ASSIGNMENT_TARGET_INVALID"),
        ({"region_id": "00000000-0000-4000-8000-000000000001"}, 404, "REGION_NOT_FOUND"),
        ({"side_id": "00000000-0000-4000-8000-000000000001"}, 404, "SIDE_NOT_FOUND"),
        (
            {"region_id": "WALL", "material_id": "00000000-0000-4000-8000-000000000002"},
            404,
            "MATERIAL_NOT_FOUND",
        ),
        ({"region_id": "WALL", "options": {"colour_hex": "red"}}, 422, "OPTION_INVALID"),
        ({"region_id": "WALL", "options": {"coats": 9}}, 422, "OPTION_INVALID"),
        ({"region_id": "WALL", "options": {"tile_size": "1x1"}}, 422, "OPTION_INVALID"),
    ],
)
def test_bad_assignments_are_refused_with_a_code(scene, item, status, code):
    item = dict(item)
    if item.get("region_id") == "WALL":
        item["region_id"] = scene.region["wall"]
    item.setdefault("material_id", scene.material["paint-exterior-premium"])
    response = scene.put([item])
    assert (response.status_code, response.json()["error_code"]) == (status, code)


def test_one_part_cannot_have_two_materials(scene):
    item = {
        "region_id": scene.region["wall"],
        "material_id": scene.material["paint-exterior-premium"],
    }
    assert scene.put([item, item]).json()["error_code"] == "ASSIGNMENT_DUPLICATE"


def test_saving_assignments_uses_the_project_version(scene):
    item = {
        "region_id": scene.region["wall"],
        "material_id": scene.material["paint-exterior-premium"],
    }
    version = scene.version()
    assert scene.put([item], ver=version).status_code == 200
    stale = scene.put([item], ver=version)
    assert (stale.status_code, stale.json()["error_code"]) == (409, "VERSION_CONFLICT")


def test_assignments_are_replaced_as_a_set(scene):
    wall, zone = scene.region["wall"], scene.region["custom_zone"]
    paint, stone = scene.material["paint-exterior-premium"], scene.material["stone-slate-natural"]
    scene.put(
        [{"region_id": wall, "material_id": paint}, {"region_id": zone, "material_id": stone}]
    )
    after = scene.put([{"region_id": wall, "material_id": stone}]).json()["assignments"]
    assert [(a["region_id"], a["material_id"]) for a in after] == [(wall, stone)]


def test_colour_and_coats_are_kept_on_the_assignment(scene):
    options = {"colour_hex": "#b65c3a", "colour_name": "Terracotta", "coats": 3, "junk": 1}
    saved = scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
                "options": options,
            }
        ]
    ).json()["assignments"][0]["options"]
    assert saved == {"colour_hex": "#B65C3A", "colour_name": "Terracotta", "coats": 3}


def test_deleting_an_outline_removes_its_material(client, scene):
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    client.put(
        f"/api/v1/images/{scene.image}/regions",
        json={
            "version": scene.version(),
            "regions": [{"id": scene.region["window"], "label": "window", "points": WINDOW}],
        },
        headers=scene.headers,
    )
    assert (
        client.get(f"/api/v1/variants/{scene.variant}/assignments", headers=scene.headers).json()[
            "assignments"
        ]
        == []
    )


# ------------------------------------------------------------------ quantities
def test_paint_quantity_follows_the_wall_net_of_the_window(scene):
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    (line,) = _lines(scene.quantities(), kind="material")
    assert line["measure"]["area_m2"] == pytest.approx(WALL_NET, rel=1e-3)
    assert line["required"]["qty"] == pytest.approx(WALL_NET * 2 / 12 * 1.1, rel=1e-3)
    assert line["required"]["low"] < line["required"]["qty"] < line["required"]["high"]
    # the cheapest packs that cover it, with the working shown
    assert line["purchase"]["qty"] >= line["required"]["qty"]
    assert "coats" in line["working"] and "→" in line["working"]


def test_a_zone_with_a_material_takes_exactly_its_area_off_the_wall(scene):
    wall, zone = scene.region["wall"], scene.region["custom_zone"]
    paint, stone = scene.material["paint-exterior-premium"], scene.material["stone-slate-natural"]

    scene.put([{"region_id": wall, "material_id": paint}])
    alone = _lines(scene.quantities(), label="wall", kind="material")[0]["measure"]["area_m2"]

    scene.put(
        [{"region_id": wall, "material_id": paint}, {"region_id": zone, "material_id": stone}]
    )
    result = scene.quantities()
    wall_area = _lines(result, label="wall", kind="material")[0]["measure"]["area_m2"]
    zone_area = _lines(result, label="custom_zone", kind="material")[0]["measure"]["area_m2"]

    assert alone == pytest.approx(WALL_NET, rel=1e-3)
    assert zone_area == pytest.approx(ZONE_NET, rel=1e-3)
    assert wall_area + zone_area == pytest.approx(alone, rel=1e-6)  # nothing counted twice
    assert wall_area < alone


def test_a_zone_without_a_material_changes_nothing(scene):
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    area = _lines(scene.quantities(), label="wall", kind="material")[0]["measure"]["area_m2"]
    assert area == pytest.approx(WALL_NET, rel=1e-3)


def test_tiles_bring_adhesive_and_grout(scene):
    scene.put(
        [{"region_id": scene.region["custom_zone"],
          "material_id": scene.material["tile-elevation-ceramic"],
          "options": {"tile_size": "600x600"}}]
    )  # fmt: skip
    result = scene.quantities()
    slugs = {line["material"]["slug"] for line in _lines(result, kind="accessory")}
    assert slugs == {"adhesive-tile", "grout-tile"}
    tile = _lines(result, kind="material")[0]
    assert tile["required"]["unit"] == "pieces"
    assert tile["required"]["qty"] == pytest.approx(int(ZONE_NET / 0.36 * 1.1) + 1, abs=1)
    assert tile["purchase"]["boxes"] * 4 >= tile["required"]["qty"]
    assert all(line["parent_id"] == tile["id"] for line in _lines(result, kind="accessory"))


@pytest.mark.parametrize(
    ("condition", "material_slugs", "labour"),
    [
        ("painted_good", set(), {"Wash and dry the wall"}),
        ("new_plaster", {"wall-putty-exterior", "primer-exterior"}, {"Sand the putty smooth"}),
        ("painted_peeling", {"wall-putty-exterior", "primer-exterior"}, {"Scrape off loose paint"}),
    ],
)
def test_surface_preparation_follows_the_wall_condition(
    client, scene, condition, material_slugs, labour
):
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={"version": scene.version(), "surface_condition": condition},
        headers=scene.headers,
    )
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    result = scene.quantities()
    assert {
        line["material"]["slug"] for line in _lines(result, kind="prep_material")
    } == material_slugs
    assert {line["labour"]["description"] for line in _lines(result, kind="prep_labour")} == labour
    for line in _lines(result, kind="prep_labour"):
        assert line["labour"]["qty"] == pytest.approx(WALL_NET, rel=1e-3)
    putty = _lines(result, kind="prep_material", slug="wall-putty-exterior")
    if putty:  # two coats
        assert putty[0]["required"]["qty"] == pytest.approx(WALL_NET * 2 / 1.2 * 1.08, rel=1e-3)
    assert not [w for w in result["warnings"] if w["code"] == "BARE_BRICK_NEEDS_PLASTER"]


def test_bare_brick_warns_and_does_not_estimate_plastering(client, scene):
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={"version": scene.version(), "surface_condition": "bare_brick"},
        headers=scene.headers,
    )
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    result = scene.quantities()
    assert any(w["code"] == "BARE_BRICK_NEEDS_PLASTER" for w in result["warnings"])
    assert not _lines(result, kind="prep_material") and not _lines(result, kind="prep_labour")


def test_a_material_that_brings_its_own_primer_is_not_given_a_second_one(client, scene):
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={"version": scene.version(), "surface_condition": "new_plaster"},
        headers=scene.headers,
    )
    scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["texture-sand-finish"]}]
    )
    result = scene.quantities()
    primers = [
        line
        for line in result["lines"]
        if line["material"] and line["material"]["slug"] == "primer-exterior"
    ]
    assert len(primers) == 1  # as an accessory; the preparation rule sees it is there


def test_the_shopping_list_rounds_packs_once_for_the_whole_job(scene):
    wall, zone = scene.region["wall"], scene.region["custom_zone"]
    paint = scene.material["paint-exterior-premium"]
    options = {"colour_hex": "#EBD9B4"}
    scene.put(
        [
            {"region_id": wall, "material_id": paint, "options": options},
            {"region_id": zone, "material_id": paint, "options": options},
        ]
    )
    result = scene.quantities()
    (row,) = [
        r for r in result["purchase_list"] if r["material"]["slug"] == "paint-exterior-premium"
    ]
    assert row["lines"] == 2
    per_line = sum(line["required"]["qty"] for line in _lines(result, kind="material"))
    assert row["required"]["qty"] == pytest.approx(per_line)
    assert row["purchase"]["qty"] >= per_line
    assert row["purchase"]["cost_minor"] > 0


def test_a_different_colour_is_a_different_row_on_the_list(scene):
    wall, zone = scene.region["wall"], scene.region["custom_zone"]
    paint = scene.material["paint-exterior-premium"]
    scene.put(
        [{"region_id": wall, "material_id": paint, "options": {"colour_hex": "#EBD9B4"}},
         {"region_id": zone, "material_id": paint, "options": {"colour_hex": "#2F4A6B"}}]
    )  # fmt: skip
    rows = [
        r
        for r in scene.quantities()["purchase_list"]
        if r["material"]["slug"] == "paint-exterior-premium"
    ]
    assert {r["colour_hex"] for r in rows} == {"#EBD9B4", "#2F4A6B"}


def test_heavy_cladding_and_tiles_on_a_parapet_carry_warnings(client, scene):
    saved = client.put(
        f"/api/v1/images/{scene.image}/regions",
        json={"version": scene.version(), "regions": [
            {"label": "wall", "points": WALL, "id": scene.region["wall"]},
            {"label": "parapet", "points": _rect(100, 100, 1100, 160)},
        ]},
        headers=scene.headers,
    ).json()["regions"]  # fmt: skip
    parapet = next(r["id"] for r in saved if r["label"] == "parapet")
    scene.put([{"region_id": parapet, "material_id": scene.material["stone-slate-natural"]}])
    codes = {w["code"] for w in scene.quantities()["warnings"]}
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" in codes

    scene.put([{"region_id": parapet, "material_id": scene.material["tile-elevation-ceramic"]}])
    assert "TILES_ON_PARAPET_WATERPROOFING" in {w["code"] for w in scene.quantities()["warnings"]}


def test_a_railing_is_bought_by_length(client, scene):
    saved = client.put(
        f"/api/v1/images/{scene.image}/regions",
        json={"version": scene.version(), "regions": [
            {"label": "wall", "points": WALL, "id": scene.region["wall"]},
            {"label": "railing", "points": [[100, 700], [1100, 700]],
             "attributes": {"height_m": 1.0}},
        ]},
        headers=scene.headers,
    ).json()["regions"]  # fmt: skip
    railing = next(r["id"] for r in saved if r["label"] == "railing")
    scene.put([{"region_id": railing, "material_id": scene.material["glass-railing-framed"]}])
    (line,) = _lines(scene.quantities(), kind="material")
    assert line["measure"]["length_m"] == pytest.approx(8.0, rel=1e-3)
    assert line["required"] == pytest.approx(line["required"]) and line["required"]["unit"] == "m"
    assert line["required"]["qty"] == pytest.approx(8.0 * 1.03, rel=1e-3)
    assert line["purchase"]["qty"] == pytest.approx(8.3)


def test_an_uncalibrated_wall_is_reported_not_guessed(client, scene):
    client.put(
        f"/api/v1/images/{scene.image}/planes",
        json={"version": scene.version(), "planes": [{"name": "Front", "corners": WALL}]},
        headers=scene.headers,
    )
    # the planes were replaced, so the old plane id is gone; regions follow the new plane
    regions = client.get(f"/api/v1/images/{scene.image}/regions", headers=scene.headers).json()[
        "regions"
    ]
    wall = next(r["id"] for r in regions if r["label"] == "wall")
    scene.put([{"region_id": wall, "material_id": scene.material["paint-exterior-premium"]}])
    result = scene.quantities()
    assert not _lines(result, kind="material")
    assert any(w["code"] == "REGION_NOT_MEASURED" for w in result["warnings"])


# ------------------------------------------------------------------ typed-in and copied sides
def _side(client, scene, name):
    sides = client.get(f"{PROJECTS}/{scene.project}/sides", headers=scene.headers).json()
    return next(s for s in sides if s["name"] == name)["id"]


def test_a_typed_in_side_takes_a_material_on_its_whole_wall(client, scene):
    left = _side(client, scene, "left")
    client.patch(
        f"{PROJECTS}/{scene.project}/sides/{left}",
        json={
            "version": scene.version(),
            "mode": "manual",
            "manual_width_m": 10,
            "manual_height_m": 3,
            "manual_openings_m2": 2,
        },
        headers=scene.headers,
    )
    saved = scene.put([{"side_id": left, "material_id": scene.material["paint-exterior-economy"]}])
    assert saved.status_code == 200
    (line,) = _lines(scene.quantities(), kind="material")
    assert line["side"] == "left" and line["region_id"] is None
    assert line["measure"]["area_m2"] == pytest.approx(28.0)


def test_a_side_with_a_photo_cannot_take_a_whole_side_material(client, scene):
    front = _side(client, scene, "front")
    response = scene.put(
        [{"side_id": front, "material_id": scene.material["paint-exterior-economy"]}]
    )
    assert response.json()["error_code"] == "SIDE_NOT_MANUAL"


def test_a_copied_side_buys_the_same_materials_again(client, scene):
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
            }
        ]
    )
    front, right = _side(client, scene, "front"), _side(client, scene, "right")
    client.patch(
        f"{PROJECTS}/{scene.project}/sides/{right}",
        json={"version": scene.version(), "mode": "copy", "copy_of_side_id": front},
        headers=scene.headers,
    )
    result = scene.quantities()
    mains = _lines(result, kind="material")
    assert {line["side"] for line in mains} == {"front", "right"}
    copy = next(line for line in mains if line["side"] == "right")
    original = next(line for line in mains if line["side"] == "front")
    assert copy["copied_from"] == "front"
    assert copy["required"]["qty"] == pytest.approx(original["required"]["qty"])
    assert copy["id"] != original["id"]
    row = next(
        r for r in result["purchase_list"] if r["material"]["slug"] == "paint-exterior-premium"
    )
    assert row["lines"] == 2  # bought together


def test_the_quantities_of_an_empty_variant_are_empty(scene):
    result = scene.quantities()
    assert result["lines"] == [] and result["purchase_list"] == [] and result["warnings"] == []
