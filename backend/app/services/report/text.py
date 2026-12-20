"""Words used in the report. Plain language, the same as on screen."""
# ruff: noqa: E501  (sentences read better on one line)

from __future__ import annotations

M2_TO_SQFT = 10.7639
M_TO_FT = 3.28084

LABEL_NAMES = {
    "wall": "Wall",
    "custom_zone": "Part of a wall",
    "window": "Window",
    "door": "Door",
    "gate": "Gate",
    "balcony": "Balcony",
    "parapet": "Parapet",
    "compound_wall": "Compound wall",
    "pillar": "Pillar",
    "railing": "Railing",
    "roof_edge": "Roof edge",
    "roof": "Roof",
    "occluder": "Tree, car or pole in front",
}
SIDE_NAMES = {"front": "Front", "left": "Left side", "right": "Right side", "rear": "Back"}
CATEGORY_NAMES = {
    "paint": "Paint",
    "texture": "Texture finish",
    "stone_cladding": "Stone cladding",
    "tiles": "Tiles",
    "panels": "Panels",
    "glass_railing": "Glass railing",
    "metal_railing": "Metal railing",
    "preparation": "Preparation",
    "scaffolding": "Scaffolding",
}
METHOD_NAMES = {
    "A": "typed width and height",
    "B-measured": "known lengths",
    "B-default": "a standard door as ruler",
    "C": "one known length",
}
SURFACE_NAMES = {
    "new_plaster": "New plaster, not painted yet",
    "painted_good": "Painted, in good condition",
    "painted_peeling": "Painted, peeling",
    "bare_brick": "Bare brick",
}

ASSUMPTIONS = {
    "SAMPLE_RATES": "Some rates are sample values, not real prices.",
    "SIDE_EXCLUDED": "The {side} of the house is left out.",
    "SIDE_TYPED_IN": "The {side} uses the size that was typed in.",
    "DEFAULT_DOOR_SIZE": "A standard door size was used to set the scale on at least one wall (about ±10%).",
    "SINGLE_LENGTH_SCALE": "One length was used to set the scale on at least one wall (about ±15%).",
    "PLASTERING_EXCLUDED": "Bare brick needs plastering first. Plastering is not in this estimate.",
    "NO_SCAFFOLDING": "Scaffolding is not included.",
    "SCAFFOLDING_ABOVE_GROUND": "Scaffolding is priced for the finished area above the ground floor.",
    "COST_PER_AREA_UNUSUAL": "The cost per square metre looks unusual. Check the rates and the quantities.",
    "RATE_FAR_FROM_CATALOGUE": "The {what} rate you entered for {material} is far from the catalogue figure. Check it.",
    "CHECK_MEASUREMENTS": "Some measurements look wrong (a wall or opening of an unusual size). The estimate follows them.",
    "REGION_NOT_MEASURED": "A part has no scale yet, so it is left out.",
    "REGION_NOT_ON_A_WALL": "A part is not on any wall, so it is left out.",
    "SIDE_NOT_MANUAL": "A side has a material but no typed-in size, so it is left out.",
}

WARNINGS = {
    "BARE_BRICK_NEEDS_PLASTER": "Bare brick needs plastering first. Plastering is not included.",
    "HEAVY_MATERIAL_CHECK_STRUCTURE": "{material} is heavy for a balcony or parapet. Check with a structural engineer.",
    "TILES_ON_PARAPET_WATERPROOFING": "{material} on a parapet needs waterproofing under it.",
}

LIMITATIONS = [
    "The measurements come from photos. The ± shown with each figure covers how the scale was set, "
    "not a corner placed in the wrong spot.",
    "The preview is a drawing made from your own photo with the chosen materials applied. It is not a "
    "photograph: real colours, finish and light will differ.",
    "Quantities include the usual waste. A contractor must measure the real surfaces before ordering.",
    "Rates marked as sample values are for illustration only. Prices change by place and time.",
    "Preparation such as plastering, repairs, waterproofing or structural work is not estimated unless a "
    "line says so.",
]
NOTES_INTRO = (
    "These notes are general advice. They follow the climate chosen for the project and the part of "
    "the house. They do not replace a structural, fire-safety or waterproofing opinion from someone "
    "who has seen the building."
)
DISCLAIMER = (
    "This is an advisory estimate, not a quotation. It does not replace a site visit, a structural "
    "opinion or a written quote from a contractor."
)


def area(m2: float, units: str) -> str:
    sqft = f"{m2 * M2_TO_SQFT:,.0f} sq ft"
    sqm = f"{m2:,.1f} m²"
    return f"{sqft} ({sqm})" if units == "imperial" else f"{sqm} ({sqft})"


def length(metres: float, units: str) -> str:
    ft = f"{metres * M_TO_FT:,.1f} ft"
    m = f"{metres:,.2f} m"
    return f"{ft} ({m})" if units == "imperial" else f"{m} ({ft})"


def weight(kg_m2: float | None, units: str) -> str:
    """The catalogue's weight for a square metre of the material, in both units."""
    if not kg_m2:
        return ""
    metric = f"{kg_m2:g} kg/m²"
    per_sqft = kg_m2 / M2_TO_SQFT
    imperial = f"{per_sqft:.1f} kg/sq ft" if per_sqft >= 0.1 else f"{per_sqft:.2f} kg/sq ft"
    return f"{imperial} ({metric})" if units == "imperial" else f"{metric} ({imperial})"


def band(low: float | None, high: float | None, mid: float | None) -> str:
    if not mid or low is None or high is None:
        return ""
    return f"±{round((high - low) / 2 / mid * 100)}%"


def message(table: dict[str, str], item: dict) -> str:
    template = table.get(item["code"], item["code"])
    side = SIDE_NAMES.get(item.get("side", ""), item.get("side", "")).lower()
    return template.format(side=side, material=item.get("material", ""), what=item.get("what", ""))
