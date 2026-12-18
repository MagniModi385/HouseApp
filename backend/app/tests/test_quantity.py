"""Every calculation method of plan 5.5, on its own (no database)."""

import pytest

from app.services import quantity as q

pytestmark = pytest.mark.nodb

PACKS = ((1, 52000), (4, 190000), (10, 460000), (20, 880000))


def spec(**kw) -> q.MaterialSpec:
    base = dict(
        slug="x", name="Test", category="paint", calc_method="coverage", unit="L",
        coverage_m2_per_unit_per_coat=12.0, default_coats=2, wastage_pct=10.0, pack_sizes=PACKS,
    )  # fmt: skip
    base.update(kw)
    return q.MaterialSpec(**base)


def area(a: float, band: float = 0.05) -> q.Measure:
    return q.Measure(area_m2=a, area_low_m2=a * (1 - band), area_high_m2=a * (1 + band))


# ------------------------------------------------------------------ coverage
def test_coverage_follows_the_plan_formula():
    required = q.required_quantity(spec(), area(100.0))
    assert required.qty == pytest.approx(100 * 2 / 12 * 1.1)
    assert required.unit == "L"
    assert "2 coats" in required.working
    assert required.low < required.qty < required.high


def test_coats_can_be_changed_for_one_assignment():
    one = q.required_quantity(spec(), area(60.0), coats=1)
    three = q.required_quantity(spec(), area(60.0), coats=3)
    assert three.qty == pytest.approx(one.qty * 3)


def test_the_cheapest_mix_of_packs_is_chosen():
    # 26.1 L with 4 L at 400 and 10 L at 900: 2 x 10 + 2 x 4 = 28 L (2600) beats 3 x 10 (2700)
    packs = q.best_packs(26.1, ((4, 400), (10, 900)))
    assert {(p["size"], p["count"]) for p in packs} == {(10, 2), (4, 2)}
    assert sum(p["size"] * p["count"] for p in packs) == 28


def test_a_pack_bought_whole_can_beat_an_exact_fit():
    # needs 9 L: one 10 L pack (900) is cheaper than 4 + 4 + 1 (1000 + 100)
    packs = q.best_packs(9.0, ((1, 150), (4, 500), (10, 900)))
    assert packs == [{"size": 10, "count": 1, "price_minor": 900}]


def test_equal_cost_prefers_less_over_buying_then_fewer_packs():
    packs = q.best_packs(8.0, ((4, 400), (8, 800)))
    assert [(p["size"], p["count"]) for p in packs] == [(8, 1)]  # same price, one pack


def test_zero_area_buys_nothing_and_does_not_fail():
    required = q.required_quantity(spec(), area(0.0))
    purchase = q.purchase_for(spec(), required)
    assert required.qty == 0
    assert purchase["packs"] == [] and purchase["qty"] == 0 and purchase["cost_minor"] == 0


def test_very_high_wastage_is_applied_as_given():
    required = q.required_quantity(spec(wastage_pct=100.0), area(24.0), coats=1)
    assert required.qty == pytest.approx(24 / 12 * 2.0)


def test_a_coverage_material_without_packs_is_bought_in_whole_units():
    s = spec(pack_sizes=(), rate_per_unit_minor=3000)
    required = q.required_quantity(s, area(50.0))
    purchase = q.purchase_for(s, required)
    assert purchase["qty"] == 10.0  # 9.17 L rounds up
    assert purchase["cost_minor"] == 10 * 3000


def test_a_job_larger_than_the_exact_search_still_gets_an_answer():
    packs = q.best_packs(5000.0, ((20, 8800), (10, 4600)))
    assert sum(p["size"] * p["count"] for p in packs) >= 5000


def test_missing_coverage_is_an_error_not_a_crash():
    with pytest.raises(q.QuantityError) as info:
        q.required_quantity(spec(coverage_m2_per_unit_per_coat=None), area(10.0))
    assert info.value.code == "MATERIAL_INCOMPLETE"


# ------------------------------------------------------------------ area
def test_area_materials_are_bought_in_steps_of_a_tenth():
    s = spec(
        calc_method="area", unit="m2", wastage_pct=10.0, pack_sizes=(), rate_per_unit_minor=240000
    )
    required = q.required_quantity(s, area(10.0))
    purchase = q.purchase_for(s, required)
    assert required.qty == pytest.approx(11.0)
    assert purchase["qty"] == pytest.approx(11.0)
    assert purchase["cost_minor"] == 11 * 240000


def test_area_materials_sold_as_sheets_round_up_to_whole_sheets():
    s = spec(calc_method="area", unit="sheet", sheet_area_m2=2.98, wastage_pct=0.0,
             pack_sizes=(), rate_per_unit_minor=520000)  # fmt: skip
    purchase = q.purchase_for(s, q.required_quantity(s, area(6.0)))
    assert purchase["sheets"] == 3  # 6 / 2.98 = 2.01
    assert purchase["cost_minor"] == 3 * 520000
    assert q.purchase_text(s, purchase) == "3 sheets"


# ------------------------------------------------------------------ pieces
TILE = dict(
    calc_method="pieces", unit="box", piece_w_m=0.3, piece_h_m=0.6, pieces_per_box=6,
    wastage_pct=0.0, pack_sizes=(), rate_per_unit_minor=125000,
    tile_sizes=(q.Tile("300x300", 0.3, 0.3, 11), q.Tile("600x600", 0.6, 0.6, 4)),
)  # fmt: skip


def test_tiles_round_pieces_up_then_boxes_up():
    s = spec(**TILE)
    required = q.required_quantity(s, area(5.5))
    purchase = q.purchase_for(s, required)
    assert required.qty == 31  # 5.5 / 0.18 = 30.56
    assert purchase["boxes"] == 6 and purchase["pieces_bought"] == 36
    assert purchase["cost_minor"] == 6 * 125000


def test_float_noise_does_not_buy_an_extra_piece():
    s = spec(**TILE)
    assert q.required_quantity(s, area(5.4)).qty == 30  # 5.4 / 0.18 is 30.000000000000004


def test_a_different_tile_size_changes_the_count():
    s = spec(**TILE)
    small = q.required_quantity(s, area(9.0), tile_key="300x300")
    big = q.required_quantity(s, area(9.0), tile_key="600x600")
    assert small.qty == 100 and big.qty == 25
    assert q.purchase_for(s, small)["boxes"] == 10  # 11 a box
    assert q.purchase_for(s, big)["boxes"] == 7  # 4 a box


def test_an_unknown_tile_size_is_refused():
    with pytest.raises(q.QuantityError) as info:
        q.required_quantity(spec(**TILE), area(9.0), tile_key="1200x1200")
    assert info.value.code == "OPTION_INVALID"


# ------------------------------------------------------------------ length and count
def test_running_length_is_rounded_up_to_a_tenth_of_a_metre():
    s = spec(
        calc_method="length", unit="m", wastage_pct=5.0, pack_sizes=(), rate_per_unit_minor=620000
    )
    measure = q.Measure(area_m2=12.0, length_m=12.34, length_low_m=11.7, length_high_m=13.0)
    required = q.required_quantity(s, measure)
    purchase = q.purchase_for(s, required)
    assert required.qty == pytest.approx(12.957)
    assert purchase["qty"] == pytest.approx(13.0)
    assert required.low < required.qty < required.high


def test_a_length_material_needs_a_length():
    s = spec(calc_method="length", unit="m", pack_sizes=())
    with pytest.raises(q.QuantityError) as info:
        q.required_quantity(s, area(5.0))
    assert info.value.code == "NOT_A_LENGTH"


def test_count_items_round_up():
    s = spec(
        calc_method="count",
        unit="items",
        wastage_pct=10.0,
        pack_sizes=(),
        rate_per_unit_minor=45000,
    )
    required = q.required_quantity(s, area(0.0))
    assert required.qty == 2  # 1 x 1.10, rounded up
    assert q.purchase_for(s, required)["cost_minor"] == 90000


# ------------------------------------------------------------------ words
def test_the_purchase_reads_like_a_shopping_list():
    s = spec()
    purchase = q.purchase_for(s, q.Required(26.1, 24, 28, "L", ""))
    assert q.purchase_text(s, purchase).endswith("L")
    assert " × " in q.purchase_text(s, purchase)
