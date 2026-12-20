"""Material guidance over the API: the project's climate and the two guidance endpoints (P11.2)."""

import pytest

from .scene import PROJECTS, WALL, WINDOW, ZONE

URL = PROJECTS


def _rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def _create(client, account, **fields):
    response = client.post(URL, json={"name": "House", **fields}, headers=account["headers"])
    assert response.status_code == 201, response.text
    return response.json()


def _patch(client, s, **fields):
    response = client.patch(
        f"{URL}/{s.project}",
        json={"version": s.version(), **fields},
        headers=s.headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def _ranked(client, s, label, expect=200):
    response = client.get(
        f"{URL}/{s.project}/guidance/materials", params={"label": label}, headers=s.headers
    )
    assert response.status_code == expect, response.text
    return response.json()


def _guidance(client, s, variant=None):
    response = client.get(f"/api/v1/variants/{variant or s.variant}/guidance", headers=s.headers)
    assert response.status_code == 200, response.text
    return response.json()


def _more_parts(client, s, extra):
    """Save the scene's three outlines again, plus `extra`, keeping their ids."""
    regions = [
        {"label": "wall", "points": WALL, "id": s.region["wall"]},
        {"label": "window", "points": WINDOW, "id": s.region["window"]},
        {"label": "custom_zone", "points": ZONE, "id": s.region["custom_zone"]},
        *extra,
    ]
    response = client.put(
        f"/api/v1/images/{s.image}/regions",
        json={"version": s.version(), "regions": regions},
        headers=s.headers,
    )
    assert response.status_code == 200, response.text
    return {r["label"]: r["id"] for r in response.json()["regions"]}


def _part(result, label):
    return next(p for p in result["parts"] if p["label"] == label)


def _side(client, s, name):
    sides = client.get(f"{URL}/{s.project}/sides", headers=s.headers).json()
    return next(x["id"] for x in sides if x["name"] == name)


# ------------------------------------------------------------------ the project's climate
def test_a_new_project_has_no_climate_chosen(client, register):
    assert _create(client, register())["climate"] == "none"


@pytest.mark.parametrize("climate", ["none", "coastal", "heavy_rain", "hot_dry", "cold"])
def test_each_climate_can_be_chosen_when_the_project_is_made(client, register, climate):
    assert _create(client, register(), climate=climate)["climate"] == climate


def test_the_climate_can_be_changed_and_cleared(client, register):
    me = register()
    project = _create(client, me)
    url = f"{URL}/{project['id']}"
    changed = client.patch(url, json={"version": 1, "climate": "coastal"}, headers=me["headers"])
    assert changed.status_code == 200
    assert (changed.json()["climate"], changed.json()["version"]) == ("coastal", 2)
    assert client.get(url, headers=me["headers"]).json()["climate"] == "coastal"
    left_alone = client.patch(url, json={"version": 2, "storeys": 2}, headers=me["headers"])
    assert left_alone.json()["climate"] == "coastal"  # an update that skips it keeps it
    cleared = client.patch(url, json={"version": 3, "climate": "none"}, headers=me["headers"])
    assert cleared.json()["climate"] == "none"


@pytest.mark.parametrize("bad", ["tropical", "", "COASTAL", "heavy rain", 3, None])
def test_an_unknown_climate_is_refused_on_create(client, register, bad):
    response = client.post(
        URL, json={"name": "House", "climate": bad}, headers=register()["headers"]
    )
    assert response.status_code == 422 and response.json()["error_code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("bad", ["tropical", "", "COASTAL", 3])
def test_an_unknown_climate_is_refused_on_update(client, register, bad):
    me = register()
    project = _create(client, me, climate="cold")
    response = client.patch(
        f"{URL}/{project['id']}", json={"version": 1, "climate": bad}, headers=me["headers"]
    )
    assert response.status_code == 422
    assert client.get(f"{URL}/{project['id']}", headers=me["headers"]).json()["climate"] == "cold"


def test_a_duplicate_keeps_the_climate(client, register):
    me = register()
    project = _create(client, me, climate="hot_dry")
    copy = client.post(f"{URL}/{project['id']}/duplicate", headers=me["headers"]).json()
    assert copy["climate"] == "hot_dry"


# ------------------------------------------------------------------ materials for one part
def test_the_catalogue_is_ranked_for_a_part_and_the_climate(client, scene):
    _patch(client, scene, climate="coastal", storeys=2)
    result = _ranked(client, scene, "railing")
    assert result["label"] == "railing" and result["label_name"] == "Railing"
    assert (result["climate"], result["climate_name"], result["climate_chosen"]) == (
        "coastal", "Near the sea", True
    )  # fmt: skip
    assert result["storeys"] == 2 and result["note"] is None
    materials = result["materials"]
    assert [m["slug"] for m in materials][0] == "metal-railing-ss304"
    scores = [m["score"] for m in materials]
    assert scores == sorted(scores, reverse=True)
    assert {m["slug"] for m in materials} == {
        "metal-railing-ss304", "metal-railing-ms", "glass-railing-framed",
        "glass-railing-spigot", "paint-enamel-metal",
    }  # fmt: skip
    ms = next(m for m in materials if m["slug"] == "metal-railing-ms")
    assert ms["verdict"] == "caution" and ms["verdict_label"] == "Think twice"
    assert ms["warnings"][0]["code"] == "MILD_STEEL_RUSTS_NEAR_SEA"
    assert (
        ms["warnings"][0]["severity"] == "caution"
        and "rusts near the sea" in ms["warnings"][0]["message"]
    )
    assert ms["material_id"] == scene.material["metal-railing-ms"]
    assert ms["cons"] and all(isinstance(c, str) for c in ms["cons"])
    best = materials[0]
    assert best["verdict"] == "good" and best["pros"] and best["category"] == "metal_railing"
    assert set(best) == {
        "material_id", "slug", "name", "category", "score", "verdict", "verdict_label",
        "pros", "cons", "warnings",
    }  # fmt: skip


def test_the_same_part_is_ranked_differently_in_another_climate(client, scene):
    none = _ranked(client, scene, "wall")
    assert none["climate"] == "none" and none["climate_chosen"] is False
    _patch(client, scene, climate="heavy_rain")
    rain = _ranked(client, scene, "wall")
    assert [m["slug"] for m in none["materials"]] != [m["slug"] for m in rain["materials"]]
    order = [m["slug"] for m in rain["materials"]]
    assert order.index("paint-exterior-premium") < order.index("paint-exterior-economy")
    # accessories are bought for you and are never offered
    assert not {"primer-exterior", "grout-tile"} & set(order)


def test_the_number_of_storeys_changes_the_fire_warning(client, scene):
    def acp():
        return next(
            m for m in _ranked(client, scene, "wall")["materials"] if m["slug"] == "panel-acp-sheet"
        )

    assert "ACP_NEEDS_FIRE_RATED_CORE" not in {w["code"] for w in acp()["warnings"]}
    _patch(client, scene, storeys=3)
    result = acp()
    assert result["verdict"] == "caution"
    assert "fire-rated core" in result["warnings"][0]["message"]


def test_every_outlined_type_of_part_has_something_to_recommend(client, scene):
    for label in (
        "wall", "custom_zone", "parapet", "compound_wall", "pillar", "balcony", "roof_edge", "roof",
        "railing", "gate", "door",
    ):  # fmt: skip
        materials = _ranked(client, scene, label)["materials"]
        assert materials, label
        assert all(m["pros"] or m["cons"] for m in materials), label


def test_a_part_the_catalogue_has_nothing_for_says_so(client, scene):
    result = _ranked(client, scene, "window")
    assert result["materials"] == []
    assert "no finish for windows" in result["note"]


def test_the_part_must_be_named_and_known(client, scene):
    missing = client.get(f"{URL}/{scene.project}/guidance/materials", headers=scene.headers)
    assert missing.status_code == 422
    for bad in ("sky", "occluder", "WALL", "", "x" * 40):
        response = client.get(
            f"{URL}/{scene.project}/guidance/materials",
            params={"label": bad},
            headers=scene.headers,
        )
        assert response.status_code == 422, bad
    unknown = _ranked(client, scene, "sky", expect=422)
    assert unknown["error_code"] == "LABEL_INVALID" and "wall" in unknown["message"]


# ------------------------------------------------------------------ one design
def test_a_design_with_nothing_chosen_still_recommends_for_every_part(client, scene):
    result = _guidance(client, scene)
    assert result["variant_id"] == scene.variant and result["project_id"] == scene.project
    assert (result["climate"], result["climate_chosen"], result["storeys"]) == ("none", False, 1)
    names = {p["name"] for p in result["parts"]}
    assert names == {"Front: Wall 1", "Front: Window 1", "Front: Part of a wall 1"}
    assert result["warnings"] == []
    for part in result["parts"]:
        assert part["assigned"] is None and part["side"] == "front"
        assert part["region_id"] == scene.region[part["label"]] and part["side_id"] is None
        if part["label"] == "window":
            assert part["recommendations"] == [] and "windows" in part["note"]
            continue
        assert part["note"] is None
        picks = part["recommendations"]
        assert 1 <= len(picks) <= 3
        assert [m["score"] for m in picks] == sorted((m["score"] for m in picks), reverse=True)
        assert all(m["pros"] for m in picks) and all(m["verdict"] != "caution" for m in picks)


def test_the_chosen_material_is_judged_and_its_warnings_are_listed_once_each(client, scene):
    _patch(client, scene, climate="hot_dry", storeys=3)
    scene.put(
        [
            {
                "region_id": scene.region["wall"],
                "material_id": scene.material["paint-exterior-premium"],
                "options": {"colour_hex": "#2f4a6b", "colour_name": "Deep blue"},
            },
            {
                "region_id": scene.region["custom_zone"],
                "material_id": scene.material["panel-acp-sheet"],
            },
        ]
    )
    result = _guidance(client, scene)
    assert result["climate"] == "hot_dry" and result["climate_name"] == "Hot and dry"

    wall = _part(result, "wall")["assigned"]
    assert wall["slug"] == "paint-exterior-premium" and wall["verdict"] == "ok"
    assert wall["options"] == {"colour_hex": "#2F4A6B", "colour_name": "Deep blue"}
    assert [w["code"] for w in wall["warnings"]] == ["DARK_COLOUR_ABSORBS_HEAT"]
    assert wall["warnings"][0]["severity"] == "note"

    zone = _part(result, "custom_zone")["assigned"]
    assert (
        zone["verdict"] == "caution" and zone["warnings"][0]["code"] == "ACP_NEEDS_FIRE_RATED_CORE"
    )
    assert zone["pros"] and zone["cons"]

    flat = result["warnings"]
    assert {(w["code"], w["part"]) for w in flat} == {
        ("DARK_COLOUR_ABSORBS_HEAT", "Front: Wall 1"),
        ("ACP_NEEDS_FIRE_RATED_CORE", "Front: Part of a wall 1"),
    }
    cautions = next(w for w in flat if w["code"] == "ACP_NEEDS_FIRE_RATED_CORE")
    assert cautions["region_id"] == scene.region["custom_zone"] and cautions["side_id"] is None
    assert cautions["material"] == "Aluminium composite panel (ACP)"
    assert cautions["slug"] == "panel-acp-sheet" and cautions["severity"] == "caution"
    # the recommendations are still offered beside a choice
    assert _part(result, "wall")["recommendations"]
    assert _part(result, "window")["assigned"] is None


def test_a_material_that_is_fine_inland_is_a_poor_choice_by_the_sea(client, scene):
    scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["panel-wpc-cladding"]}]
    )
    assert _part(_guidance(client, scene), "wall")["assigned"]["verdict"] == "ok"
    _patch(client, scene, climate="coastal")
    wall = _part(_guidance(client, scene), "wall")["assigned"]
    assert wall["verdict"] == "caution"
    assert {w["code"] for w in wall["warnings"]} == {"WPC_NEEDS_CARE_IN_WET_WEATHER"}


def test_guidance_and_the_quantity_warnings_agree_on_heavy_cladding_and_parapet_tiles(
    client, scene
):
    ids = _more_parts(client, scene, [{"label": "parapet", "points": _rect(100, 100, 1100, 160)}])
    scene.put([{"region_id": ids["parapet"], "material_id": scene.material["stone-slate-natural"]}])
    flat = _guidance(client, scene)["warnings"]
    heavy = next(w for w in flat if w["code"] == "HEAVY_MATERIAL_CHECK_STRUCTURE")
    assert heavy["part"] == "Front: Parapet 1" and "structural engineer" in heavy["message"]
    quantity = [w for w in scene.quantities()["warnings"] if w["code"].startswith("HEAVY")]
    assert [(w["code"], w["material"]) for w in quantity] == [(heavy["code"], heavy["material"])]

    scene.put(
        [{"region_id": ids["parapet"], "material_id": scene.material["tile-elevation-ceramic"]}]
    )
    flat = _guidance(client, scene)["warnings"]
    tiles = next(w for w in flat if w["code"] == "TILES_ON_PARAPET_WATERPROOFING")
    assert tiles["severity"] == "note" and "waterproofing" in tiles["message"]
    assert "TILES_ON_PARAPET_WATERPROOFING" in {w["code"] for w in scene.quantities()["warnings"]}
    assert "HEAVY_MATERIAL_CHECK_STRUCTURE" not in {w["code"] for w in flat}


def test_trees_and_cars_are_not_parts_of_the_house(client, scene):
    ids = _more_parts(
        client,
        scene,
        [
            {
                "label": "occluder",
                "points": _rect(600, 300, 700, 800),
                "attributes": {"kind": "tree"},
            },
            {"label": "railing", "points": [[100, 700], [1100, 700]]},
        ],
    )
    result = _guidance(client, scene)
    assert "occluder" not in {p["label"] for p in result["parts"]}
    railing = _part(result, "railing")
    assert railing["region_id"] == ids["railing"]
    assert {r["slug"] for r in railing["recommendations"]} <= {
        "metal-railing-ss304", "metal-railing-ms", "glass-railing-framed",
        "glass-railing-spigot", "paint-enamel-metal",
    }  # fmt: skip


def test_a_typed_in_side_is_a_part_and_a_copied_side_is_not(client, scene):
    left, right = _side(client, scene, "left"), _side(client, scene, "right")
    client.patch(
        f"{URL}/{scene.project}/sides/{left}",
        json={"version": scene.version(), "mode": "manual", "manual_width_m": 10,
              "manual_height_m": 3, "manual_openings_m2": 2},
        headers=scene.headers,
    )  # fmt: skip
    client.patch(
        f"{URL}/{scene.project}/sides/{right}",
        json={
            "version": scene.version(),
            "mode": "copy",
            "copy_of_side_id": _side(client, scene, "front"),
        },
        headers=scene.headers,
    )
    scene.put([{"side_id": left, "material_id": scene.material["paint-exterior-economy"]}])
    _patch(client, scene, climate="coastal")
    result = _guidance(client, scene)
    typed = next(p for p in result["parts"] if p["side_id"] == left)
    assert typed["name"] == "Left side: whole wall (size typed in)"
    assert typed["region_id"] is None and typed["label"] == "wall" and typed["side"] == "left"
    assert typed["assigned"]["slug"] == "paint-exterior-economy"
    assert typed["assigned"]["verdict"] == "caution"  # economy paint near the sea
    assert typed["recommendations"][0]["slug"] == "paint-exterior-premium"
    assert not any(p["side"] == "right" for p in result["parts"])  # it repeats the front
    assert len(result["parts"]) == 4


def test_a_side_left_out_or_sized_by_hand_without_a_size_adds_no_part(client, scene):
    for name, mode in (("left", "excluded"), ("rear", "manual")):
        side = _side(client, scene, name)
        client.patch(
            f"{URL}/{scene.project}/sides/{side}",
            json={"version": scene.version(), "mode": mode},
            headers=scene.headers,
        )
    assert {p["side"] for p in _guidance(client, scene)["parts"]} == {"front"}


def test_a_project_with_no_photos_has_no_parts_but_still_answers(client, register, catalogue):
    me = register()
    project = _create(client, me, climate="cold")
    variant = client.post(
        f"{URL}/{project['id']}/variants", json={"name": "A"}, headers=me["headers"]
    ).json()
    result = client.get(f"/api/v1/variants/{variant['id']}/guidance", headers=me["headers"]).json()
    assert result["parts"] == [] and result["warnings"] == [] and result["climate"] == "cold"
    ranked = client.get(
        f"{URL}/{project['id']}/guidance/materials", params={"label": "wall"}, headers=me["headers"]
    ).json()
    assert ranked["materials"]  # the catalogue does not need photos


def test_a_deleted_or_inactive_material_is_not_offered_but_a_chosen_one_is_still_judged(
    client, db_session, scene
):
    from app.models.material import Material

    scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["texture-rough-cast"]}]
    )
    db_session.query(Material).filter(Material.slug == "texture-rough-cast").update(
        {"active": False}
    )
    db_session.commit()
    result = _guidance(client, scene)
    wall = _part(result, "wall")
    assert wall["assigned"]["slug"] == "texture-rough-cast"
    assert "texture-rough-cast" not in {r["slug"] for r in wall["recommendations"]}
    assert "texture-rough-cast" not in {
        m["slug"] for m in _ranked(client, scene, "wall")["materials"]
    }


# ------------------------------------------------------------------ who may ask
def test_only_the_owner_can_read_guidance(client, register, scene):
    stranger = register()
    for url, params in (
        (f"{URL}/{scene.project}/guidance/materials", {"label": "wall"}),
        (f"/api/v1/variants/{scene.variant}/guidance", {}),
    ):
        assert client.get(url, params=params, headers=stranger["headers"]).status_code == 404
        assert client.get(url, params=params).status_code == 401
        assert client.get(url, params=params, headers=scene.headers).status_code == 200


def test_a_stranger_gets_404_even_without_the_part(client, register, scene):
    stranger = register()
    response = client.get(f"{URL}/{scene.project}/guidance/materials", headers=stranger["headers"])
    assert response.status_code == 404
