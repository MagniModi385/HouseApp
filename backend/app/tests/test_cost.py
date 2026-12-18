"""The cost formulas on their own (plan 5.6)."""

import pytest

from app.services import cost

pytestmark = pytest.mark.nodb


def test_rupees_use_indian_grouping_and_show_paise_only_when_there_are_some():
    assert cost.rupees(0) == "₹0"
    assert cost.rupees(432000) == "₹4,320"
    assert cost.rupees(123456789) == "₹12,34,567.89"
    assert cost.rupees(100000000) == "₹10,00,000"
    assert cost.rupees(50) == "₹0.50"
    assert cost.rupees(-250000) == "-₹2,500"
    assert cost.rupees(1000, "USD") == "USD 10"


def test_money_rounds_halves_up():
    assert [cost.money(x) for x in (0.4, 0.5, 1.5, 2.5, 1234.49999)] == [0, 1, 2, 3, 1234]


def test_totals_follow_the_plan_formula():
    p = cost.CostParams(contingency_pct=5, tax_pct_material=18, tax_pct_labour=12)
    t = cost._totals(material=100000, labour=40000, prep=10000, scaffolding=5000, p=p)
    assert t["subtotal"] == 155000
    assert t["contingency"] == 7750  # 5% of the subtotal
    assert t["tax_material"] == 18000  # 18% of material only
    assert t["tax_labour"] == 6600  # 12% of labour + preparation + scaffolding (55,000)
    assert t["grand_total"] == 155000 + 7750 + 18000 + 6600


def test_nothing_in_nothing_out():
    empty = {"lines": [], "purchase_list": [], "warnings": []}
    result = cost.cost_from_quantities(empty, cost.CostParams(), {})
    assert result["lines"] == []
    assert result["totals"]["grand_total"] == 0 and result["totals"]["low"] == 0


def test_scaffolding_per_area_counts_only_storeys_above_the_ground():
    lines = [{"kind": "material", "label": "wall", "side": "front",
              "measure": {"area_m2": 100.0, "area_low_m2": 90.0, "area_high_m2": 110.0}}]  # fmt: skip
    q = {"lines": lines}
    p = cost.CostParams(scaffolding_mode="per_m2", scaffolding_rate_minor=2000, storeys=2)
    assert cost.scaffolding_amounts(q, p)[:3] == (100000, 90000, 110000)  # 50 m² of 100
    one = cost.CostParams(scaffolding_mode="per_m2", scaffolding_rate_minor=2000, storeys=1)
    assert cost.scaffolding_amounts(q, one)[:3] == (0, 0, 0)
    lump = cost.CostParams(scaffolding_mode="lump_sum", scaffolding_rate_minor=500000, storeys=2)
    assert cost.scaffolding_amounts(q, lump)[:3] == (1000000,) * 3  # 2 storeys x 1 side
    off = cost.CostParams()
    assert cost.scaffolding_amounts(q, off) == (0, 0, 0, None)
