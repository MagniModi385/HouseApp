"""What it costs (plan 5.6). Pure functions over the quantities of Phase 6; money in paise.

material_cost = what the shopping list costs (packs, boxes, sheets or metres)
labour_cost   = labour quantity x labour rate, per kind of work
prep_cost     = surface preparation labour (the materials for it are in material_cost)
scaffolding   = none | rate x finished area above the ground floor | rate x storeys x sides
subtotal      = material + labour + prep + scaffolding
contingency   = contingency % x subtotal
tax           = material tax % x material + labour tax % x (labour + prep + scaffolding)
grand_total   = subtotal + contingency + tax
low / high    = the whole estimate again with every area and length at the low or high end
"""

from __future__ import annotations

import math
from dataclasses import dataclass

SURFACE_LABELS = ("wall", "custom_zone", "parapet", "compound_wall", "pillar", "balcony")
PREPARATION = "preparation"
SCAFFOLDING = "scaffolding"


@dataclass(frozen=True)
class CostParams:
    contingency_pct: float = 5.0
    tax_pct_material: float = 18.0
    tax_pct_labour: float = 18.0
    scaffolding_mode: str = "none"  # none | per_m2 | lump_sum
    scaffolding_rate_minor: int = 0
    storeys: int = 1
    currency: str = "INR"


def money(value: float) -> int:
    """Round to whole paise, halves up (never banker's rounding, so totals are predictable)."""
    return int(math.floor(value + 0.5))


def rupees(minor: int, currency: str = "INR") -> str:
    sign = "-" if minor < 0 else ""
    whole, paise = divmod(abs(minor), 100)
    digits = f"{whole:,}"
    # Indian digit grouping: 12,34,567
    if whole >= 1000:
        head, tail = str(whole)[:-3], str(whole)[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        digits = ",".join([*groups, tail])
    symbol = "₹" if currency == "INR" else f"{currency} "
    return f"{sign}{symbol}{digits}" + (f".{paise:02d}" if paise else "")


def _totals(material: int, labour: int, prep: int, scaffolding: int, p: CostParams) -> dict:
    subtotal = material + labour + prep + scaffolding
    contingency = money(subtotal * p.contingency_pct / 100.0)
    tax_material = money(material * p.tax_pct_material / 100.0)
    tax_labour = money((labour + prep + scaffolding) * p.tax_pct_labour / 100.0)
    return {
        "material": material,
        "labour": labour,
        "preparation": prep,
        "scaffolding": scaffolding,
        "subtotal": subtotal,
        "contingency": contingency,
        "tax_material": tax_material,
        "tax_labour": tax_labour,
        "tax": tax_material + tax_labour,
        "grand_total": subtotal + contingency + tax_material + tax_labour,
    }


def _material_formula(row: dict, currency: str) -> str:
    purchase = row["purchase"]
    if purchase["packs"]:
        parts = [f"{p['count']} × {rupees(p['price_minor'], currency)}" for p in purchase["packs"]]
        return f"{' + '.join(parts)} = {rupees(purchase['cost_minor'], currency)}"
    qty = purchase["qty"]
    unit = purchase["unit"]
    each = round(purchase["cost_minor"] / qty) if qty else 0
    return (
        f"{math.floor(qty * 10 + 0.5) / 10:g} {unit} × {rupees(each, currency)}"
        f" = {rupees(purchase['cost_minor'], currency)}"
    )


def scaffolding_amounts(quantities: dict, p: CostParams) -> tuple[int, int, int, str | None]:
    """(mid, low, high, formula) for scaffolding."""
    if p.scaffolding_mode == "per_m2" and p.scaffolding_rate_minor:
        main = [
            line
            for line in quantities["lines"]
            if line["kind"] == "material" and line["label"] in SURFACE_LABELS
        ]
        above = max(0, p.storeys - 1) / max(1, p.storeys)
        mid = sum(line["measure"]["area_m2"] for line in main) * above
        low = sum(line["measure"]["area_low_m2"] for line in main) * above
        high = sum(line["measure"]["area_high_m2"] for line in main) * above
        rate = p.scaffolding_rate_minor
        formula = f"{mid:.1f} m² above the ground floor × {rupees(rate, p.currency)} per m²"
        return money(mid * rate), money(low * rate), money(high * rate), formula
    if p.scaffolding_mode == "lump_sum" and p.scaffolding_rate_minor:
        sides = {line["side"] for line in quantities["lines"] if line["side"]}
        amount = p.scaffolding_rate_minor * p.storeys * len(sides)
        formula = (
            f"{rupees(p.scaffolding_rate_minor, p.currency)} × {p.storeys} storey"
            f"{'s' if p.storeys != 1 else ''} × {len(sides)} side{'s' if len(sides) != 1 else ''}"
        )
        return amount, amount, amount, formula
    return 0, 0, 0, None


def cost_from_quantities(quantities: dict, p: CostParams, rates: dict[str, dict]) -> dict:
    """The cost lines and totals for one design. `rates` maps a material slug to
    {"source": "catalogue" or "project", "updated_at", "rates_source", "is_sample"}."""
    lines: list[dict] = []
    by_category: dict[str, int] = {}
    mat = [0, 0, 0]  # mid, low, high
    lab = [0, 0, 0]
    prep = [0, 0, 0]

    def add_category(category: str, amount: int) -> None:
        by_category[category] = by_category.get(category, 0) + amount

    for row in quantities["purchase_list"]:
        slug = row["material"]["slug"]
        mid, low, high = (
            row["purchase"]["cost_minor"],
            row["purchase_low"]["cost_minor"],
            row["purchase_high"]["cost_minor"],
        )
        mat[0] += mid
        mat[1] += low
        mat[2] += high
        category = row["material"]["category"]
        add_category(category, mid)
        info = rates.get(slug, {})
        name = row["material"]["name"] + (f", {row['colour_name']}" if row["colour_name"] else "")
        lines.append(
            {
                "kind": "material",
                "category": category,
                "description": name,
                "buy": row["purchase_text"],
                "qty": row["purchase"]["qty"],
                "unit": row["purchase"]["unit"],
                "amount_minor": mid,
                "low_minor": low,
                "high_minor": high,
                "formula": _material_formula(row, p.currency),
                "rate_source": info.get("source", "catalogue"),
                "rates_updated_at": info.get("updated_at"),
                "is_sample": bool(info.get("is_sample")),
                "slug": slug,
            }
        )

    # labour, grouped by the work and its rate so that one rounding covers a whole kind of work
    groups: dict[tuple, dict] = {}
    for line in quantities["lines"]:
        work = line.get("labour")
        if not work or not work["rate_minor"] or not work["qty"]:
            continue
        category = PREPARATION if line["kind"] == "prep_labour" else line["material"]["category"]
        key = (category, work["description"], work["unit"], work["rate_minor"])
        g = groups.setdefault(key, {"qty": 0.0, "low": 0.0, "high": 0.0})
        g["qty"] += work["qty"]
        g["low"] += work.get("qty_low", work["qty"])
        g["high"] += work.get("qty_high", work["qty"])
    unit_names = {"m2": "m²", "m": "m", "piece": "pieces"}
    for (category, description, unit, rate), g in sorted(groups.items()):
        mid, low, high = money(g["qty"] * rate), money(g["low"] * rate), money(g["high"] * rate)
        bucket = prep if category == PREPARATION else lab
        bucket[0] += mid
        bucket[1] += low
        bucket[2] += high
        add_category(category, mid)
        lines.append(
            {
                "kind": "preparation" if category == PREPARATION else "labour",
                "category": category,
                "description": description,
                "buy": None,
                "qty": round(g["qty"], 2),
                "unit": unit_names.get(unit, unit),
                "amount_minor": mid,
                "low_minor": low,
                "high_minor": high,
                "formula": (
                    f"{g['qty']:.1f} {unit_names.get(unit, unit)} × {rupees(rate, p.currency)}"
                    f" = {rupees(mid, p.currency)}"
                ),
                "rate_source": "catalogue",
                "rates_updated_at": None,
                "is_sample": False,
                "slug": None,
            }
        )

    s_mid, s_low, s_high, s_formula = scaffolding_amounts(quantities, p)
    if s_formula:
        add_category(SCAFFOLDING, s_mid)
        lines.append(
            {
                "kind": "scaffolding",
                "category": SCAFFOLDING,
                "description": "Scaffolding",
                "buy": None,
                "qty": None,
                "unit": None,
                "amount_minor": s_mid,
                "low_minor": s_low,
                "high_minor": s_high,
                "formula": f"{s_formula} = {rupees(s_mid, p.currency)}",
                "rate_source": "project",
                "rates_updated_at": None,
                "is_sample": False,
                "slug": None,
            }
        )

    totals = _totals(mat[0], lab[0], prep[0], s_mid, p)
    totals["low"] = _totals(mat[1], lab[1], prep[1], s_low, p)["grand_total"]
    totals["high"] = _totals(mat[2], lab[2], prep[2], s_high, p)["grand_total"]
    totals["by_category"] = by_category
    return {"lines": lines, "totals": totals}
