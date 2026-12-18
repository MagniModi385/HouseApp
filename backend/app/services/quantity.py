"""How much of each material to buy (plan 5.5). Pure functions, no database.

Money is in minor units (paise). Every line keeps its working: the inputs, the formula and
the result, written so a customer can follow it.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

# Natural-stone style materials are sold by the area; bought in steps of this much.
AREA_STEP_M2 = 0.1
LENGTH_STEP_M = 0.1
# Above this many hundredths of a unit the exact pack search gives way to a quick estimate.
MAX_EXACT_SEARCH = 100_000

CALC_METHODS = ("coverage", "area", "pieces", "length", "count")


class QuantityError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _ceil(value: float) -> int:
    """Round up, ignoring float noise (12.000000000001 is 12)."""
    return int(math.ceil(value - 1e-9))


def _n(value: float, digits: int = 2) -> str:
    """A number for the working text: no trailing zeros."""
    text = f"{value:.{digits}f}".rstrip("0").rstrip(".")
    return text or "0"


@dataclass(frozen=True)
class Tile:
    key: str
    piece_w_m: float
    piece_h_m: float
    pieces_per_box: int


@dataclass(frozen=True)
class MaterialSpec:
    slug: str
    name: str
    category: str
    calc_method: str
    unit: str
    coverage_m2_per_unit_per_coat: float | None = None
    default_coats: int = 1
    piece_w_m: float | None = None
    piece_h_m: float | None = None
    pieces_per_box: int | None = None
    sheet_area_m2: float | None = None
    pack_sizes: tuple[tuple[float, int], ...] = ()  # (size in `unit`, price in minor units)
    rate_per_unit_minor: int = 0
    wastage_pct: float = 10.0
    labour_unit: str = "m2"
    labour_rate_minor: int = 0
    accessories: tuple[str, ...] = ()
    weight_kg_m2: float | None = None
    tile_sizes: tuple[Tile, ...] = ()


@dataclass(frozen=True)
class Measure:
    """What was measured for one assignment: an area, a length or one item."""

    area_m2: float = 0.0
    area_low_m2: float = 0.0
    area_high_m2: float = 0.0
    length_m: float | None = None
    length_low_m: float | None = None
    length_high_m: float | None = None


@dataclass
class Required:
    qty: float  # in the unit of the calculation: units, m2, pieces, m or items
    low: float
    high: float
    unit: str
    working: str
    tile: Tile | None = None
    extra: dict = field(default_factory=dict)


def pick_tile(spec: MaterialSpec, key: str | None) -> Tile | None:
    if spec.calc_method != "pieces":
        return None
    if key:
        for tile in spec.tile_sizes:
            if tile.key == key:
                return tile
        raise QuantityError("OPTION_INVALID", f"{spec.name} has no tile size {key}")
    if spec.piece_w_m and spec.piece_h_m and spec.pieces_per_box:
        return Tile("default", spec.piece_w_m, spec.piece_h_m, spec.pieces_per_box)
    raise QuantityError("MATERIAL_INCOMPLETE", f"{spec.name} has no tile size")


def required_quantity(
    spec: MaterialSpec,
    measure: Measure,
    *,
    coats: int | None = None,
    tile_key: str | None = None,
    wastage_pct: float | None = None,
) -> Required:
    """The amount the job needs, before rounding up to what is sold (plan 5.5 table)."""
    waste = (spec.wastage_pct if wastage_pct is None else wastage_pct) / 100.0
    factor = 1.0 + waste
    method = spec.calc_method

    if method == "coverage":
        if not spec.coverage_m2_per_unit_per_coat or spec.coverage_m2_per_unit_per_coat <= 0:
            raise QuantityError("MATERIAL_INCOMPLETE", f"{spec.name} has no coverage")
        n_coats = coats or spec.default_coats
        per = spec.coverage_m2_per_unit_per_coat

        def calc(area: float) -> float:
            return area * n_coats / per * factor

        qty = calc(measure.area_m2)
        working = (
            f"{_n(measure.area_m2, 1)} m² × {n_coats} coat{'s' if n_coats != 1 else ''} "
            f"÷ {_n(per)} m²/{spec.unit} × {_n(factor)} = {_n(qty, 1)} {spec.unit}"
        )
        return Required(
            qty, calc(measure.area_low_m2), calc(measure.area_high_m2), spec.unit, working
        )

    if method == "area":

        def calc(area: float) -> float:
            return area * factor

        qty = calc(measure.area_m2)
        working = f"{_n(measure.area_m2, 1)} m² × {_n(factor)} = {_n(qty, 1)} m²"
        return Required(qty, calc(measure.area_low_m2), calc(measure.area_high_m2), "m²", working)

    if method == "pieces":
        tile = pick_tile(spec, tile_key)
        assert tile is not None
        piece_area = tile.piece_w_m * tile.piece_h_m
        if piece_area <= 0:
            raise QuantityError("MATERIAL_INCOMPLETE", f"{spec.name} has a zero-size tile")

        def calc(area: float) -> float:
            return float(_ceil(area / piece_area * factor))

        qty = calc(measure.area_m2)
        working = (
            f"{_n(measure.area_m2, 1)} m² ÷ ({_n(tile.piece_w_m * 1000, 0)} × "
            f"{_n(tile.piece_h_m * 1000, 0)} mm = {_n(piece_area, 3)} m²) × {_n(factor)} "
            f"= {int(qty)} pieces"
        )
        return Required(
            qty, calc(measure.area_low_m2), calc(measure.area_high_m2), "pieces", working, tile
        )

    if method == "length":
        if measure.length_m is None:
            raise QuantityError("NOT_A_LENGTH", f"{spec.name} is priced per metre")
        low = measure.length_low_m if measure.length_low_m is not None else measure.length_m
        high = measure.length_high_m if measure.length_high_m is not None else measure.length_m
        qty = measure.length_m * factor
        working = f"{_n(measure.length_m, 1)} m × {_n(factor)} = {_n(qty, 1)} m"
        return Required(qty, low * factor, high * factor, "m", working)

    if method == "count":
        qty = float(_ceil(1 * factor))
        working = f"1 item × {_n(factor)} = {int(qty)} item{'s' if qty != 1 else ''}"
        return Required(qty, qty, qty, "items", working)

    raise QuantityError("MATERIAL_INCOMPLETE", f"{spec.name}: unknown calculation {method}")


# ------------------------------------------------------------------ what is bought
def best_packs(required: float, packs: tuple[tuple[float, int], ...]) -> list[dict]:
    """The cheapest mix of pack sizes that covers `required` (ties: least over-buying, then
    fewest packs). Returns [{size, count, price_minor}] with the unit price of each pack."""
    if required <= 1e-9:
        return []
    usable = sorted({(size, price) for size, price in packs if size > 0})
    if not usable:
        return []
    scale = 100  # sizes are exact to 0.01
    sizes = [round(size * scale) for size, _ in usable]
    prices = [price for _, price in usable]
    target = _ceil(required * scale)
    biggest = max(sizes)

    if target > MAX_EXACT_SEARCH:  # a very large job: fill with the best value pack
        best = min(range(len(sizes)), key=lambda i: prices[i] / sizes[i])
        count = _ceil(target / sizes[best])
        return [{"size": usable[best][0], "count": count, "price_minor": prices[best]}]

    limit = target + biggest
    inf = float("inf")
    cost = [inf] * (limit + 1)
    count = [0] * (limit + 1)
    take = [-1] * (limit + 1)
    cost[0] = 0
    for x in range(1, limit + 1):
        for i, size in enumerate(sizes):
            if size <= x and cost[x - size] + prices[i] < cost[x] - 1e-9:
                cost[x] = cost[x - size] + prices[i]
                count[x] = count[x - size] + 1
                take[x] = i
            elif (
                size <= x
                and abs(cost[x - size] + prices[i] - cost[x]) <= 1e-9
                and count[x - size] + 1 < count[x]
            ):
                count[x] = count[x - size] + 1
                take[x] = i
    best_x = min(
        (x for x in range(target, limit + 1) if cost[x] < inf),
        key=lambda x: (cost[x], x, count[x]),
    )
    used: dict[int, int] = {}
    x = best_x
    while x > 0:
        i = take[x]
        used[i] = used.get(i, 0) + 1
        x -= sizes[i]
    return [
        {"size": usable[i][0], "count": n, "price_minor": prices[i]}
        for i, n in sorted(used.items(), key=lambda kv: -usable[kv[0]][0])
    ]


def purchase_for(spec: MaterialSpec, required: Required) -> dict:
    """What to buy for `required`: whole packs, boxes, sheets or steps of the sale unit."""
    qty = required.qty
    out: dict = {"unit": spec.unit, "packs": [], "qty": 0.0, "cost_minor": 0}
    method = spec.calc_method

    if method == "coverage":
        if spec.pack_sizes:
            packs = best_packs(qty, spec.pack_sizes)
            bought = sum(p["size"] * p["count"] for p in packs)
            out.update(
                packs=packs,
                qty=bought,
                cost_minor=sum(p["price_minor"] * p["count"] for p in packs),
            )
        else:
            bought = float(_ceil(qty))
            out.update(qty=bought, cost_minor=round(bought * spec.rate_per_unit_minor))
    elif method == "area":
        if spec.sheet_area_m2:
            sheets = _ceil(qty / spec.sheet_area_m2)
            out.update(
                unit="sheet",
                qty=float(sheets),
                sheets=sheets,
                area_bought_m2=sheets * spec.sheet_area_m2,
                cost_minor=sheets * spec.rate_per_unit_minor,
            )
        else:
            bought = _ceil(qty / AREA_STEP_M2) * AREA_STEP_M2
            out.update(unit="m²", qty=bought, cost_minor=round(bought * spec.rate_per_unit_minor))
    elif method == "pieces":
        tile = required.tile
        assert tile is not None
        boxes = _ceil(qty / tile.pieces_per_box)
        out.update(
            unit="box",
            qty=float(boxes),
            boxes=boxes,
            pieces=int(qty),
            pieces_bought=boxes * tile.pieces_per_box,
            cost_minor=boxes * spec.rate_per_unit_minor,
        )
    elif method == "length":
        bought = _ceil(qty / LENGTH_STEP_M) * LENGTH_STEP_M
        out.update(unit="m", qty=bought, cost_minor=round(bought * spec.rate_per_unit_minor))
    elif method == "count":
        bought = float(_ceil(qty))
        out.update(unit="items", qty=bought, cost_minor=round(bought * spec.rate_per_unit_minor))
    return out


def purchase_text(spec: MaterialSpec, purchase: dict) -> str:
    """The purchase in words, e.g. '2 × 10 L + 2 × 4 L = 28 L'."""
    if purchase["packs"]:
        parts = [f"{p['count']} × {_n(p['size'])} {spec.unit}" for p in purchase["packs"]]
        return f"{' + '.join(parts)} = {_n(purchase['qty'])} {spec.unit}"
    if "boxes" in purchase:
        return f"{purchase['boxes']} box{'es' if purchase['boxes'] != 1 else ''}"
    if "sheets" in purchase:
        return f"{purchase['sheets']} sheet{'s' if purchase['sheets'] != 1 else ''}"
    return f"{_n(purchase['qty'], 1)} {purchase['unit']}"


def labour_quantity(spec: MaterialSpec, measure: Measure, required: Required) -> float:
    """How much work the labour rate applies to, in `spec.labour_unit`."""
    if spec.labour_unit == "m":
        return measure.length_m if measure.length_m is not None else 0.0
    if spec.labour_unit == "piece":
        return required.qty if required.unit == "pieces" else 0.0
    return measure.area_m2
