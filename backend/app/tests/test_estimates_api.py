"""Estimates, rates and comparison (plan Phase 8)."""

import pytest

from app.services.cost import money

from .scene import PROJECTS, WALL_NET  # noqa: F401

PAINT = "paint-exterior-premium"


def _estimate(client, s, variant=None, expect=(200, 201)):
    response = client.post(f"/api/v1/variants/{variant or s.variant}/estimate", headers=s.headers)
    assert response.status_code in expect, response.text
    return response.json()


def _latest(client, s, variant=None):
    return client.get(f"/api/v1/variants/{variant or s.variant}/estimate", headers=s.headers).json()


def _paint(s, **options):
    return s.put(
        [{"region_id": s.region["wall"], "material_id": s.material[PAINT], "options": options}]
    )


def _line(estimate, kind, contains=""):
    return next(
        line
        for line in estimate["lines"]
        if line["kind"] == kind and contains in line["description"]
    )


def test_an_empty_design_costs_nothing(client, scene):
    e = _estimate(client, scene)
    assert e["totals"]["grand_total"] == 0 and e["lines"] == []
    assert e["stale"] is False


def test_the_worked_example_matches_to_the_paisa(client, scene):
    """docs/estimation-method.md section 3: premium paint on the 8 x 6 m wall less the window."""
    _paint(scene)
    e = _estimate(client, scene)

    # 8.30 L -> 2 x 4 L (Rs 1,900) + 1 x 1 L (Rs 520) = Rs 4,320
    paint = _line(e, "material", "Exterior emulsion")
    assert paint["amount_minor"] == 432000
    assert paint["formula"] == "2 × ₹1,900 + 1 × ₹520 = ₹4,320"
    # fixing the paint at Rs 150 per m2, and washing the wall at Rs 12 per m2
    labour = money(WALL_NET * 15000)
    prep = money(WALL_NET * 1200)
    assert _line(e, "labour")["amount_minor"] == labour
    assert _line(e, "preparation")["amount_minor"] == prep

    t = e["totals"]
    subtotal = 432000 + labour + prep
    contingency = money(subtotal * 0.05)
    tax = money(432000 * 0.18) + money((labour + prep) * 0.18)
    assert (t["material"], t["labour"], t["preparation"], t["scaffolding"]) == (
        432000,
        labour,
        prep,
        0,
    )
    assert t["subtotal"] == subtotal and t["contingency"] == contingency and t["tax"] == tax
    assert t["grand_total"] == subtotal + contingency + tax
    assert t["by_category"]["paint"] == 432000 + labour
    assert t["by_category"]["preparation"] == prep


def test_the_range_brackets_the_most_likely_total(client, scene):
    _paint(scene)
    t = _estimate(client, scene)["totals"]
    assert t["low"] < t["grand_total"] < t["high"]


def test_lines_say_where_each_rate_came_from(client, scene):
    _paint(scene)
    e = _estimate(client, scene)
    paint = _line(e, "material", "Exterior emulsion")
    assert paint["rate_source"] == "catalogue" and paint["is_sample"] is True
    assert paint["rates_updated_at"]
    codes = {a["code"] for a in e["assumptions"]}
    assert {"SAMPLE_RATES", "NO_SCAFFOLDING"} <= codes


def test_the_same_inputs_give_the_same_stored_estimate(client, scene):
    _paint(scene)
    first = _estimate(client, scene, expect=(201,))
    again = _estimate(client, scene, expect=(200,))
    assert again["id"] == first["id"]
    # taking the material off and putting it back changes no number, so it is the same estimate
    scene.put([])
    _paint(scene)
    assert _estimate(client, scene, expect=(200,))["id"] == first["id"]


def test_editing_a_rate_changes_the_totals(client, scene):
    _paint(scene)
    before = _estimate(client, scene)
    rows = client.get(f"{PROJECTS}/{scene.project}/rate-overrides", headers=scene.headers).json()[
        "rows"
    ]
    paint = next(r for r in rows if r["slug"] == PAINT)
    assert paint["rate_per_unit_minor"] is None and paint["catalogue_rate_minor"] == 48000

    saved = client.put(
        f"{PROJECTS}/{scene.project}/rate-overrides",
        json={"overrides": [{"material_id": paint["material_id"], "rate_per_unit_minor": 60000}]},
        headers=scene.headers,
    )
    assert saved.status_code == 200
    assert (
        next(r for r in saved.json()["rows"] if r["slug"] == PAINT)["rate_per_unit_minor"] == 60000
    )

    after = _estimate(client, scene, expect=(201,))
    assert after["id"] != before["id"]
    assert after["totals"]["material"] > before["totals"]["material"]
    assert _line(after, "material", "Exterior emulsion")["rate_source"] == "project"
    # a pack costs its size times the rate: 9 L at Rs 600 a litre
    assert _line(after, "material", "Exterior emulsion")["amount_minor"] == 9 * 60000
    # the earlier estimate is still stored as it was, and the latest one is the new one
    assert _latest(client, scene)["id"] == after["id"]


def test_a_labour_rate_and_a_wastage_override_work_too(client, scene):
    _paint(scene)
    base = _estimate(client, scene)
    paint_id = next(
        r["material_id"]
        for r in client.get(
            f"{PROJECTS}/{scene.project}/rate-overrides", headers=scene.headers
        ).json()["rows"]
        if r["slug"] == PAINT
    )
    client.put(
        f"{PROJECTS}/{scene.project}/rate-overrides",
        json={
            "overrides": [{"material_id": paint_id, "labour_rate_minor": 30000, "wastage_pct": 100}]
        },
        headers=scene.headers,
    )
    e = _estimate(client, scene)
    assert _line(e, "labour")["amount_minor"] == money(WALL_NET * 30000)
    assert _line(e, "material", "Exterior emulsion")["amount_minor"] > 432000  # twice the paint
    assert e["totals"]["grand_total"] > base["totals"]["grand_total"]


def test_clearing_an_override_goes_back_to_the_catalogue(client, scene):
    _paint(scene)
    base = _estimate(client, scene)
    rates = f"{PROJECTS}/{scene.project}/rate-overrides"
    paint_id = next(
        r["material_id"]
        for r in client.get(rates, headers=scene.headers).json()["rows"]
        if r["slug"] == PAINT
    )
    client.put(
        rates,
        json={"overrides": [{"material_id": paint_id, "rate_per_unit_minor": 1}]},
        headers=scene.headers,
    )
    client.put(rates, json={"overrides": [{"material_id": paint_id}]}, headers=scene.headers)
    assert _estimate(client, scene)["id"] == base["id"]


def test_unknown_material_in_rates_is_refused(client, scene):
    response = client.put(
        f"{PROJECTS}/{scene.project}/rate-overrides",
        json={
            "overrides": [{"material_id": "00000000-0000-4000-8000-000000000001", "wastage_pct": 5}]
        },
        headers=scene.headers,
    )
    assert (response.status_code, response.json()["error_code"]) == (404, "MATERIAL_NOT_FOUND")


def test_the_rates_list_includes_helpers_bought_with_a_material(client, scene):
    scene.put(
        [
            {
                "region_id": scene.region["custom_zone"],
                "material_id": scene.material["tile-elevation-ceramic"],
            }
        ]
    )
    slugs = {
        r["slug"]
        for r in client.get(
            f"{PROJECTS}/{scene.project}/rate-overrides", headers=scene.headers
        ).json()["rows"]
    }
    assert slugs == {"tile-elevation-ceramic", "adhesive-tile", "grout-tile"}


def test_a_stored_estimate_does_not_change_when_the_catalogue_does(client, db_session, scene):
    from app.models.material import Material

    _paint(scene)
    first = _estimate(client, scene)
    row = db_session.query(Material).filter_by(slug=PAINT).one()
    row.pack_sizes = [{"size": 4, "price_minor": 999999}, {"size": 1, "price_minor": 99999}]
    row.rate_per_unit_minor = 999999
    db_session.commit()

    kept = _latest(client, scene)
    assert kept["id"] == first["id"] and kept["totals"] == first["totals"]  # exactly as stored
    assert kept["stale"] is True  # but the screen can say it is out of date
    fresh = _estimate(client, scene, expect=(201,))
    assert fresh["totals"]["material"] > first["totals"]["material"]


def test_a_change_to_the_design_makes_the_estimate_out_of_date(client, scene):
    _paint(scene)
    _estimate(client, scene)
    assert _latest(client, scene)["stale"] is False
    _paint(scene, colour_hex="#2F4A6B", coats=3)
    assert _latest(client, scene)["stale"] is True


def test_there_is_no_estimate_until_one_is_made(client, scene):
    assert _latest(client, scene) is None


@pytest.mark.parametrize(
    ("mode", "rate", "storeys", "expected"),
    [("none", 0, 2, 0), ("lump_sum", 500000, 2, 1000000)],
)
def test_scaffolding_follows_the_project_settings(client, scene, mode, rate, storeys, expected):
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={
            "version": scene.version(),
            "storeys": storeys,
            "scaffolding_mode": mode,
            "scaffolding_rate_minor": rate,
        },
        headers=scene.headers,
    )
    _paint(scene)
    assert _estimate(client, scene)["totals"]["scaffolding"] == expected


def test_scaffolding_by_area_counts_the_storeys_above_the_ground(client, scene):
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={
            "version": scene.version(),
            "storeys": 2,
            "scaffolding_mode": "per_m2",
            "scaffolding_rate_minor": 2000,
        },
        headers=scene.headers,
    )
    _paint(scene)
    e = _estimate(client, scene)
    assert e["totals"]["scaffolding"] == money(WALL_NET * 0.5 * 2000)
    assert "SCAFFOLDING_ABOVE_GROUND" in {a["code"] for a in e["assumptions"]}


def test_tax_and_contingency_come_from_the_project(client, scene):
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={
            "version": scene.version(),
            "contingency_pct": 0,
            "tax_pct_material": 0,
            "tax_pct_labour": 0,
        },
        headers=scene.headers,
    )
    _paint(scene)
    t = _estimate(client, scene)["totals"]
    assert t["contingency"] == 0 and t["tax"] == 0 and t["grand_total"] == t["subtotal"]


def test_assumptions_name_excluded_and_typed_in_sides(client, scene):
    sides = {
        s["name"]: s["id"]
        for s in client.get(f"{PROJECTS}/{scene.project}/sides", headers=scene.headers).json()
    }
    client.patch(
        f"{PROJECTS}/{scene.project}/sides/{sides['rear']}",
        json={"version": scene.version(), "mode": "excluded"},
        headers=scene.headers,
    )
    client.patch(
        f"{PROJECTS}/{scene.project}",
        json={"version": scene.version(), "surface_condition": "bare_brick"},
        headers=scene.headers,
    )
    _paint(scene)
    codes = [(a["code"], a.get("side")) for a in _estimate(client, scene)["assumptions"]]
    assert ("SIDE_EXCLUDED", "rear") in codes and ("PLASTERING_EXCLUDED", None) in codes


def test_designs_can_be_compared(client, scene):
    _paint(scene)
    second = client.post(
        f"{PROJECTS}/{scene.project}/variants", json={"name": "Stone"}, headers=scene.headers
    ).json()["id"]
    scene.put(
        [{"region_id": scene.region["wall"], "material_id": scene.material["stone-slate-natural"]}],
        variant_id=second,
    )
    response = client.get(
        f"{PROJECTS}/{scene.project}/estimates/compare",
        params={"variants": f"{scene.variant},{second}"},
        headers=scene.headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert [v["name"] for v in body["variants"]] == ["Design 1", "Stone"]
    assert (
        body["categories"] == ["paint", "preparation", "stone_cladding"]
        or "stone_cladding" in body["categories"]
    )
    paint, stone = (v["totals"]["grand_total"] for v in body["variants"])
    assert stone > paint  # slate costs more than paint


def test_comparing_somebody_elses_design_is_refused(client, register, scene):
    other = register()
    theirs = client.post(PROJECTS, json={"name": "Theirs"}, headers=other["headers"]).json()["id"]
    foreign = client.post(
        f"{PROJECTS}/{theirs}/variants", json={"name": "X"}, headers=other["headers"]
    ).json()["id"]
    response = client.get(
        f"{PROJECTS}/{scene.project}/estimates/compare",
        params={"variants": f"{scene.variant},{foreign}"},
        headers=scene.headers,
    )
    assert response.status_code == 404
    assert (
        client.get(
            f"{PROJECTS}/{scene.project}/estimates/compare",
            params={"variants": "nope"},
            headers=scene.headers,
        ).status_code
        == 422
    )


def test_other_people_cannot_see_or_change_the_estimate_or_rates(client, register, scene):
    _paint(scene)
    _estimate(client, scene)
    stranger = register()
    for method, url in (
        ("POST", f"/api/v1/variants/{scene.variant}/estimate"),
        ("GET", f"/api/v1/variants/{scene.variant}/estimate"),
        ("GET", f"{PROJECTS}/{scene.project}/rate-overrides"),
        ("PUT", f"{PROJECTS}/{scene.project}/rate-overrides"),
    ):
        assert (
            client.request(
                method, url, json={"overrides": []}, headers=stranger["headers"]
            ).status_code
            == 404
        )


# ------------------------------------------------------------------ sanity warnings
def _codes(estimate):
    return {a["code"] for a in estimate["assumptions"]}


def test_a_normal_estimate_has_no_sanity_warnings(client, scene):
    _paint(scene)
    codes = _codes(_estimate(client, scene))
    assert not codes & {"COST_PER_AREA_UNUSUAL", "RATE_FAR_FROM_CATALOGUE", "CHECK_MEASUREMENTS"}


def test_a_rate_far_from_the_catalogue_is_flagged(client, scene):
    _paint(scene)
    rates = f"{PROJECTS}/{scene.project}/rate-overrides"
    paint_id = next(
        r["material_id"]
        for r in client.get(rates, headers=scene.headers).json()["rows"]
        if r["slug"] == PAINT
    )
    client.put(
        rates,
        json={"overrides": [{"material_id": paint_id, "rate_per_unit_minor": 48000 * 200}]},
        headers=scene.headers,
    )
    estimate = _estimate(client, scene)
    flagged = [a for a in estimate["assumptions"] if a["code"] == "RATE_FAR_FROM_CATALOGUE"]
    assert (
        flagged and flagged[0]["what"] == "price" and "Exterior emulsion" in flagged[0]["material"]
    )
    assert "COST_PER_AREA_UNUSUAL" in _codes(estimate)  # 200 times the price: far too costly per m2


def test_doubtful_measurements_are_mentioned_in_the_estimate(client, scene):
    _paint(scene)
    regions = [
        {
            "id": scene.region["wall"],
            "label": "wall",
            "points": [[100, 100], [1100, 100], [1100, 800], [100, 800]],
        },
        {
            "id": scene.region["window"],
            "label": "window",
            "points": [[300, 300], [500, 300], [500, 500], [300, 500]],
        },
        {
            "id": scene.region["custom_zone"],
            "label": "custom_zone",
            "points": [[100, 450], [1100, 450], [1100, 800], [100, 800]],
        },
        {"label": "window", "points": [[700, 300], [703, 300], [703, 303], [700, 303]]},
    ]
    client.put(
        f"/api/v1/images/{scene.image}/regions",
        json={"version": scene.version(), "regions": regions},
        headers=scene.headers,
    )
    assert "CHECK_MEASUREMENTS" in _codes(_estimate(client, scene))
