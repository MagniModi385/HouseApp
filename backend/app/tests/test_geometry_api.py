import pytest

from app.models.region import Region

from .helpers import make_jpeg

PROJECTS = "/api/v1/projects"
# a frontal wall in a 1200 x 900 photo: 1000 px wide, 700 px tall
WALL = [[100, 100], [1100, 100], [1100, 800], [100, 800]]
CAL_A = {"method": "A", "width_m": 8.0, "height_m": 6.0}
M_PER_PX_X = 8.0 / 1000
M_PER_PX_Y = 6.0 / 700


def _setup(client, me, side="front"):
    project = client.post(PROJECTS, json={"name": "House"}, headers=me["headers"]).json()["id"]
    image = client.post(
        f"{PROJECTS}/{project}/images",
        files={"file": ("house.jpg", make_jpeg(1200, 900), "image/jpeg")},
        data={"side": side},
        headers=me["headers"],
    ).json()["image"]["id"]
    return project, image


def _version(client, me, project) -> int:
    return client.get(f"{PROJECTS}/{project}", headers=me["headers"]).json()["version"]


def _put_planes(client, me, project, image, planes, version=None):
    return client.put(
        f"/api/v1/images/{image}/planes",
        json={"version": version or _version(client, me, project), "planes": planes},
        headers=me["headers"],
    )


def _put_regions(client, me, project, image, regions, version=None):
    return client.put(
        f"/api/v1/images/{image}/regions",
        json={"version": version or _version(client, me, project), "regions": regions},
        headers=me["headers"],
    )


def _rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def _wall_plane(**extra):
    return {"name": "Front wall", "corners": WALL, "calibration": CAL_A, **extra}


# ------------------------------------------------------------------ planes
def test_a_wall_is_saved_with_its_scale_and_side(client, register):
    me = register()
    project, image = _setup(client, me)
    response = _put_planes(client, me, project, image, [_wall_plane()])

    assert response.status_code == 200
    body = response.json()
    plane = body["planes"][0]
    assert plane["status"] == "calibrated"
    assert plane["side"] == "front"  # the side the photo was tagged with
    assert plane["scale_x"] == pytest.approx(M_PER_PX_X)
    assert plane["scale_y"] == pytest.approx(M_PER_PX_Y)
    assert (plane["uncertainty_x"], plane["uncertainty_y"]) == (0.03, 0.03)
    assert plane["oblique"] is False
    assert plane["calibration"]["method"] == "A"
    assert body["project_version"] == 2

    again = client.get(f"/api/v1/images/{image}/planes", headers=me["headers"]).json()
    assert again["planes"][0]["id"] == plane["id"]


def test_a_wall_without_calibration_is_saved_uncalibrated(client, register):
    me = register()
    project, image = _setup(client, me)
    plane = _put_planes(client, me, project, image, [{"corners": WALL}]).json()["planes"][0]
    assert plane["status"] == "uncalibrated"
    assert plane["scale_x"] is None


def test_saving_again_with_the_old_version_is_a_conflict(client, register):
    me = register()
    project, image = _setup(client, me)
    assert _put_planes(client, me, project, image, [_wall_plane()], version=1).status_code == 200
    stale = _put_planes(client, me, project, image, [_wall_plane()], version=1)
    assert stale.status_code == 409
    assert stale.json()["error_code"] == "VERSION_CONFLICT"
    assert stale.json()["details"] == {"current_version": 2}


def test_a_refused_save_changes_nothing_and_keeps_the_version(client, register):
    me = register()
    project, image = _setup(client, me)
    outside = [[100, 100], [5000, 100], [5000, 800], [100, 800]]
    response = _put_planes(client, me, project, image, [{"corners": outside}])
    assert response.status_code == 422
    assert response.json()["error_code"] == "OUTSIDE_IMAGE"
    assert _version(client, me, project) == 1
    assert (
        client.get(f"/api/v1/images/{image}/planes", headers=me["headers"]).json()["planes"] == []
    )


@pytest.mark.parametrize(
    ("plane", "status", "code"),
    [
        ({"corners": [[100, 100], [900, 100], [900, 700]]}, 422, "VALIDATION_ERROR"),
        (
            {"corners": WALL, "calibration": {"method": "A", "width_m": 8}},
            422,
            "CALIBRATION_INVALID",
        ),
        (
            {"corners": WALL, "calibration": {"method": "C", "references": []}},
            422,
            "CALIBRATION_INVALID",
        ),
        ({"corners": WALL, "side": "roof"}, 404, "SIDE_NOT_FOUND"),
    ],
)
def test_bad_walls_are_refused_with_a_code(client, register, plane, status, code):
    me = register()
    project, image = _setup(client, me)
    response = _put_planes(client, me, project, image, [plane])
    assert response.status_code == status
    assert response.json()["error_code"] == code


def test_one_length_is_refused_on_a_steeply_angled_wall(client, register):
    me = register()
    project, image = _setup(client, me)
    steep = [[100, 100], [600, 260], [600, 640], [100, 800]]
    reference = {"p1": [100, 700], "p2": [100, 300], "axis": "vertical", "length_m": 3.0}
    response = _put_planes(
        client,
        me,
        project,
        image,
        [{"corners": steep, "calibration": {"method": "C", "references": [reference]}}],
    )
    assert response.status_code == 422
    assert response.json()["error_code"] == "PLANE_TOO_OBLIQUE"
    shown = _put_planes(client, me, project, image, [{"corners": steep}]).json()["planes"][0]
    assert shown["oblique"] is True


def test_a_wall_can_be_calibrated_from_two_known_lengths(client, register):
    me = register()
    project, image = _setup(client, me)
    refs = [
        {"p1": [200, 800], "p2": [300, 800], "axis": "horizontal", "length_m": 0.8},
        {"p1": [200, 800], "p2": [200, 590], "axis": "vertical", "length_m": 2.1},
    ]
    spec = {"method": "B-measured", "references": refs}
    plane = _put_planes(
        client, me, project, image, [{"corners": WALL, "calibration": spec}]
    ).json()["planes"][0]
    assert plane["status"] == "calibrated"
    assert plane["scale_x"] == pytest.approx(0.008)
    assert plane["scale_y"] == pytest.approx(2.1 / 210)
    assert plane["uncertainty_x"] == 0.05


def test_a_new_wall_can_bring_its_own_id(client, register):
    """The web app makes the id when a wall is added, so later saves find the same wall."""
    me = register()
    project, image = _setup(client, me)
    wall_id = "7b0f2c9e-5a43-4d57-9c1e-3d2f1a6b8e40"
    saved = _put_planes(client, me, project, image, [_wall_plane(id=wall_id)]).json()["planes"]
    assert [p["id"] for p in saved] == [wall_id]
    again = _put_planes(
        client, me, project, image, [_wall_plane(id=wall_id, name="Renamed")]
    ).json()
    assert [(p["id"], p["name"]) for p in again["planes"]] == [(wall_id, "Renamed")]


def test_a_wall_id_from_another_photo_is_refused(client, register):
    me = register()
    project, image = _setup(client, me)
    other_project, other_image = _setup(client, me)
    foreign = _put_planes(client, me, other_project, other_image, [_wall_plane()]).json()["planes"][
        0
    ]["id"]
    response = _put_planes(client, me, project, image, [_wall_plane(id=foreign)])
    assert response.status_code == 404
    assert response.json()["error_code"] == "PLANE_NOT_FOUND"


def test_walls_that_are_left_out_of_a_save_are_deleted(client, register):
    me = register()
    project, image = _setup(client, me)
    _put_planes(client, me, project, image, [_wall_plane()])
    saved = _put_planes(client, me, project, image, [])
    assert saved.json()["planes"] == []


# ------------------------------------------------------------------ regions
def test_outlines_get_their_type_attributes_and_wall(client, register):
    me = register()
    project, image = _setup(client, me)
    plane_id = _put_planes(client, me, project, image, [_wall_plane()]).json()["planes"][0]["id"]
    regions = [
        {"label": "wall", "points": WALL},
        {"label": "window", "points": _rect(300, 200, 500, 400)},
        {"label": "railing", "points": [[200, 500], [900, 500]]},
        {"label": "compound_wall", "points": _rect(100, 700, 1100, 800)},
    ]
    body = _put_regions(client, me, project, image, regions).json()
    by_label = {r["label"]: r for r in body["regions"]}

    assert by_label["wall"]["geometry_type"] == "polygon"
    assert by_label["railing"]["geometry_type"] == "polyline"
    assert by_label["window"]["attributes"] == {"treat_as_opening": True}
    assert by_label["railing"]["attributes"] == {"height_m": 1.0}
    assert by_label["compound_wall"]["attributes"] == {"both_sides": True}
    assert all(r["plane_id"] == plane_id for r in body["regions"])
    assert all(r["source"] == "user" for r in body["regions"])
    assert body["project_version"] == 3  # planes saved once, regions once, from 1


def test_outline_ids_stay_the_same_and_missing_ones_are_removed(client, db_session, register):
    me = register()
    project, image = _setup(client, me)
    first = _put_regions(
        client,
        me,
        project,
        image,
        [
            {"label": "wall", "points": WALL},
            {"label": "window", "points": _rect(300, 200, 500, 400)},
        ],
    ).json()["regions"]
    wall = next(r for r in first if r["label"] == "wall")

    moved = {**wall, "points": _rect(150, 150, 1000, 750), "z_order": 2}
    second = _put_regions(client, me, project, image, [moved]).json()["regions"]

    assert [r["id"] for r in second] == [wall["id"]]
    assert second[0]["z_order"] == 2
    assert db_session.query(Region).count() == 1


def test_a_crossing_outline_is_repaired(client, register):
    me = register()
    project, image = _setup(client, me)
    bowtie = [[100, 100], [500, 500], [500, 100], [100, 500]]
    regions = _put_regions(
        client, me, project, image, [{"label": "wall", "points": bowtie}]
    ).json()["regions"]
    assert len(regions[0]["points"]) >= 3


@pytest.mark.parametrize(
    ("region", "code"),
    [
        ({"label": "wall", "points": [[10, 10], [200, 200]]}, "REGION_INVALID"),
        ({"label": "wall", "points": [[10, 10], [20, 20], [30, 30]]}, "REGION_INVALID"),
        ({"label": "wall", "points": [[0, 0], [9000, 0], [9000, 100]]}, "OUTSIDE_IMAGE"),
        (
            {
                "label": "pillar",
                "points": _rect(10, 10, 60, 300),
                "attributes": {"shape": "triangle"},
            },
            "REGION_INVALID",
        ),
        ({"label": "railing", "points": [[10, 10], [10, 10]]}, "REGION_INVALID"),
        (
            {"label": "railing", "points": [[10, 10], [90, 10]], "attributes": {"height_m": -1}},
            "REGION_INVALID",
        ),
    ],
)
def test_bad_outlines_are_refused_and_nothing_is_kept(client, db_session, register, region, code):
    me = register()
    project, image = _setup(client, me)
    response = _put_regions(client, me, project, image, [region])
    assert response.status_code == 422, response.text
    assert response.json()["error_code"] == code
    assert db_session.query(Region).count() == 0
    assert _version(client, me, project) == 1


def test_an_unknown_label_is_refused(client, register):
    me = register()
    project, image = _setup(client, me)
    response = _put_regions(client, me, project, image, [{"label": "chimney", "points": WALL}])
    assert response.status_code == 422


def test_outlines_saved_before_the_wall_join_it_when_it_is_saved(client, register):
    me = register()
    project, image = _setup(client, me)
    saved = _put_regions(
        client, me, project, image, [{"label": "window", "points": _rect(300, 200, 500, 400)}]
    )
    assert saved.json()["regions"][0]["plane_id"] is None

    plane_id = _put_planes(client, me, project, image, [_wall_plane()]).json()["planes"][0]["id"]
    regions = client.get(f"/api/v1/images/{image}/regions", headers=me["headers"]).json()["regions"]
    assert regions[0]["plane_id"] == plane_id


def test_an_outline_joins_the_wall_it_overlaps_most(client, register):
    me = register()
    project, image = _setup(client, me)
    left = {"name": "Left", "corners": _rect(50, 100, 550, 800), "calibration": CAL_A}
    right = {"name": "Right", "corners": _rect(600, 100, 1150, 800), "calibration": CAL_A}
    planes = _put_planes(client, me, project, image, [left, right]).json()["planes"]
    ids = {p["name"]: p["id"] for p in planes}
    spans_both_mostly_right = _rect(500, 200, 1000, 400)  # 50 px on the left wall, 400 on the right
    region = _put_regions(
        client, me, project, image, [{"label": "window", "points": spans_both_mostly_right}]
    ).json()["regions"][0]
    assert region["plane_id"] == ids["Right"]


def test_removing_a_wall_leaves_its_outlines_without_one(client, register):
    me = register()
    project, image = _setup(client, me)
    _put_planes(client, me, project, image, [_wall_plane()])
    _put_regions(client, me, project, image, [{"label": "wall", "points": WALL}])
    _put_planes(client, me, project, image, [])
    regions = client.get(f"/api/v1/images/{image}/regions", headers=me["headers"]).json()["regions"]
    assert regions[0]["plane_id"] is None


def test_regions_use_the_version_too(client, register):
    me = register()
    project, image = _setup(client, me)
    assert _put_regions(client, me, project, image, [], version=7).status_code == 409


def test_an_outline_cannot_be_put_on_someone_elses_wall(client, register):
    me = register()
    project, image = _setup(client, me)
    other_project, other_image = _setup(client, me)
    foreign = _put_planes(client, me, other_project, other_image, [_wall_plane()]).json()["planes"][
        0
    ]["id"]
    response = _put_regions(
        client, me, project, image, [{"label": "wall", "points": WALL, "plane_id": foreign}]
    )
    assert response.status_code == 404
    assert response.json()["error_code"] == "PLANE_NOT_FOUND"


# ------------------------------------------------------------------ sides and measurements
def _sides(client, me, project):
    return {
        s["name"]: s
        for s in client.get(f"{PROJECTS}/{project}/sides", headers=me["headers"]).json()
    }


def _patch_side(client, me, project, side_id, **fields):
    return client.patch(
        f"{PROJECTS}/{project}/sides/{side_id}",
        json={"version": _version(client, me, project), **fields},
        headers=me["headers"],
    )


def _measurements(client, me, project):
    return client.get(f"{PROJECTS}/{project}/measurements", headers=me["headers"]).json()


def test_a_measured_wall_with_a_window_gives_net_areas_and_bands(client, register):
    me = register()
    project, image = _setup(client, me)
    _put_planes(client, me, project, image, [_wall_plane()])
    _put_regions(
        client,
        me,
        project,
        image,
        [
            {"label": "wall", "points": WALL},
            {"label": "window", "points": _rect(300, 200, 500, 400)},
        ],
    )
    result = _measurements(client, me, project)

    window_area = 200 * M_PER_PX_X * 200 * M_PER_PX_Y
    front = next(s for s in result["sides"] if s["name"] == "front")
    plane = front["planes"][0]
    assert plane["method"] == "A"
    wall = next(r for r in plane["regions"] if r["label"] == "wall")
    assert wall["gross_m2"] == pytest.approx(48.0)
    assert wall["openings_m2"] == pytest.approx(window_area)
    assert wall["net_m2"] == pytest.approx(48.0 - window_area)
    assert wall["area_low_m2"] == pytest.approx(wall["area_m2"] * 0.94)
    assert wall["area_high_m2"] == pytest.approx(wall["area_m2"] * 1.06)
    assert front["totals"]["window"]["count"] == 1
    assert result["units"]["m2_to_sqft"] == pytest.approx(10.7639)
    assert result["project_version"] == 3


def test_sides_can_be_copied_typed_in_or_left_out(client, register):
    me = register()
    project, image = _setup(client, me)
    _put_planes(client, me, project, image, [_wall_plane()])
    _put_regions(client, me, project, image, [{"label": "wall", "points": WALL}])
    sides = _sides(client, me, project)

    copy = _patch_side(
        client, me, project, sides["left"]["id"], mode="copy", copy_of_side_id=sides["front"]["id"]
    )
    assert copy.status_code == 200
    assert copy.json()["project_version"] == _version(client, me, project)
    manual = _patch_side(
        client,
        me,
        project,
        sides["right"]["id"],
        mode="manual",
        manual_width_m=5,
        manual_height_m=3,
        manual_openings_m2=1,
    )
    assert manual.status_code == 200
    assert _patch_side(client, me, project, sides["rear"]["id"], mode="excluded").status_code == 200

    result = _measurements(client, me, project)
    by_name = {s["name"]: s for s in result["sides"]}
    assert by_name["left"]["copy_of"] == "front"
    assert by_name["left"]["totals"]["wall"]["area_m2"] == pytest.approx(48.0)
    assert by_name["right"]["totals"]["wall"]["area_m2"] == pytest.approx(14.0)
    assert by_name["rear"]["totals"] == {}
    assert result["totals"]["wall"]["area_m2"] == pytest.approx(48.0 + 48.0 + 14.0)
    codes = {(w["code"], w.get("side")) for w in result["warnings"]}
    assert ("SIDE_EXCLUDED", "rear") in codes
    assert ("SIDE_HAS_NO_MEASUREMENT", "front") not in codes


def test_nothing_is_dropped_silently(client, register):
    me = register()
    project, image = _setup(client, me)
    _put_planes(client, me, project, image, [{"corners": WALL}])  # not calibrated
    _put_regions(client, me, project, image, [{"label": "wall", "points": WALL}])
    result = _measurements(client, me, project)
    codes = [w["code"] for w in result["warnings"]]
    assert "PLANE_NOT_CALIBRATED" in codes
    assert codes.count("SIDE_HAS_NO_MEASUREMENT") == 4  # every side, front included
    wall = result["sides"][0]["planes"][0]["regions"][0]
    assert wall["measured"] is False
    assert wall["note"] == "PLANE_NOT_CALIBRATED"
    assert result["totals"] == {}


def test_a_photo_without_a_side_is_reported(client, register):
    me = register()
    project, image = _setup(client, me, side=None)
    _put_planes(client, me, project, image, [_wall_plane()])
    codes = [w["code"] for w in _measurements(client, me, project)["warnings"]]
    assert "PLANE_HAS_NO_SIDE" in codes


def test_a_manual_side_needs_its_size_and_a_copy_needs_a_source(client, register):
    me = register()
    project, _image = _setup(client, me)
    sides = _sides(client, me, project)
    _patch_side(client, me, project, sides["rear"]["id"], mode="manual")
    codes = [w["code"] for w in _measurements(client, me, project)["warnings"]]
    assert "MANUAL_SIZE_MISSING" in codes

    no_source = _patch_side(client, me, project, sides["left"]["id"], mode="copy")
    assert no_source.status_code == 422
    assert no_source.json()["error_code"] == "COPY_INVALID"

    _patch_side(
        client, me, project, sides["right"]["id"], mode="copy", copy_of_side_id=sides["front"]["id"]
    )
    chain = _patch_side(
        client, me, project, sides["left"]["id"], mode="copy", copy_of_side_id=sides["right"]["id"]
    )
    assert chain.status_code == 422  # a copy of a copy


def test_side_changes_use_the_version(client, register):
    me = register()
    project, _image = _setup(client, me)
    side = _sides(client, me, project)["rear"]["id"]
    response = client.patch(
        f"{PROJECTS}/{project}/sides/{side}",
        json={"version": 99, "mode": "excluded"},
        headers=me["headers"],
    )
    assert response.status_code == 409


# ------------------------------------------------------------------ plausibility warnings
PLAUSIBILITY = {
    "WALL_SIZE_IMPLAUSIBLE",
    "WALL_TOO_TALL_FOR_STOREYS",
    "OPENINGS_TAKE_MOST_OF_THE_WALL",
    "WINDOW_SIZE_IMPLAUSIBLE",
    "DOOR_HEIGHT_ODD",
    "REGION_TINY",
}


def _measure_warnings(client, me, project):
    """The "figures look wrong" warnings only (not the ones about sides with no photo)."""
    body = client.get(f"{PROJECTS}/{project}/measurements", headers=me["headers"]).json()
    return {w["code"] for w in body["warnings"]} & PLAUSIBILITY


def _scene_with(client, register, regions, width_m=8.0, height_m=6.0, storeys=1):
    me = register()
    project, image = _setup(client, me)
    if storeys != 1:
        client.patch(
            f"{PROJECTS}/{project}",
            json={"version": _version(client, me, project), "storeys": storeys},
            headers=me["headers"],
        )
    cal = {"method": "A", "width_m": width_m, "height_m": height_m}
    _put_planes(client, me, project, image, [_wall_plane(calibration=cal)])
    _put_regions(client, me, project, image, regions)
    return me, project


WALL_REGION = {"label": "wall", "points": _rect(100, 100, 1100, 800)}


def test_a_sensible_house_gets_no_plausibility_warnings(client, register):
    window = {"label": "window", "points": _rect(300, 300, 450, 480)}
    door = {"label": "door", "points": _rect(600, 550, 700, 800)}  # 0.8 m x 2.1 m
    me, project = _scene_with(client, register, [WALL_REGION, window, door])
    assert _measure_warnings(client, me, project) == set()


def test_a_wall_of_sixty_metres_is_probably_a_typing_mistake(client, register):
    me, project = _scene_with(client, register, [WALL_REGION], width_m=60.0)
    assert "WALL_SIZE_IMPLAUSIBLE" in _measure_warnings(client, me, project)
    me, project = _scene_with(client, register, [WALL_REGION], width_m=0.6)
    assert "WALL_SIZE_IMPLAUSIBLE" in _measure_warnings(client, me, project)


def test_a_tall_wall_needs_enough_storeys(client, register):
    me, project = _scene_with(client, register, [WALL_REGION], height_m=14.0, storeys=1)
    assert "WALL_TOO_TALL_FOR_STOREYS" in _measure_warnings(client, me, project)
    me, project = _scene_with(client, register, [WALL_REGION], height_m=14.0, storeys=3)
    assert "WALL_TOO_TALL_FOR_STOREYS" not in _measure_warnings(client, me, project)


def test_odd_windows_and_doors_are_flagged(client, register):
    big_window = {"label": "window", "points": _rect(150, 150, 800, 400)}  # 5.2 m wide
    low_door = {"label": "door", "points": _rect(900, 680, 1000, 800)}  # about 1 m high
    me, project = _scene_with(client, register, [WALL_REGION, big_window, low_door])
    codes = _measure_warnings(client, me, project)
    assert {"WINDOW_SIZE_IMPLAUSIBLE", "DOOR_HEIGHT_ODD"} <= codes


def test_openings_that_cover_the_wall_are_flagged(client, register):
    cover = {"label": "window", "points": _rect(105, 105, 1095, 795)}
    me, project = _scene_with(client, register, [WALL_REGION, cover])
    assert "OPENINGS_TAKE_MOST_OF_THE_WALL" in _measure_warnings(client, me, project)


def test_a_speck_of_an_outline_is_flagged(client, register):
    speck = {"label": "window", "points": _rect(300, 300, 304, 304)}
    me, project = _scene_with(client, register, [WALL_REGION, speck])
    assert "REGION_TINY" in _measure_warnings(client, me, project)
