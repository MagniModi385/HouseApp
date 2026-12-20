"""The material catalogue: seed data, the shape the calculations use, and assignment options."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, replace
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.material import Material
from app.services.quantity import MaterialSpec, QuantityError, Tile

SEED_FILE = Path(__file__).resolve().parent.parent / "data" / "default_materials.json"
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_COATS = 4

# Categories a user picks from, in the order the screen shows them. "accessory" is bought
# automatically (primer, putty, adhesive, grout) and is never assigned to a region.
CATEGORIES = (
    "paint",
    "texture",
    "stone_cladding",
    "tiles",
    "panels",
    "glass_railing",
    "metal_railing",
)


@lru_cache(maxsize=1)
def load_seed() -> dict:
    return json.loads(SEED_FILE.read_text(encoding="utf-8"))


def prep_rules() -> dict:
    return load_seed()["prep_rules"]


def heavy_threshold_kg_m2() -> float:
    return float(load_seed()["meta"]["heavy_threshold_kg_m2"])


def seed_materials(db: Session) -> int:
    """Add catalogue entries that are missing. Existing rows, and any edits to them, stay."""
    existing = list(db.execute(select(Material)).scalars())
    have = {m.slug for m in existing}
    for m in existing:  # a roof takes the materials a roof edge does (added 2026-12-20)
        labels = list(m.applicable_labels or [])
        if "roof_edge" in labels and "roof" not in labels:
            m.applicable_labels = [*labels, "roof"]
    added = 0
    for entry in load_seed()["materials"]:
        if entry["slug"] in have:
            continue
        data = dict(entry)
        if data.get("rates_updated_at"):
            data["rates_updated_at"] = datetime.fromisoformat(data["rates_updated_at"])
        db.add(Material(**data))
        added += 1
    db.commit()
    return added


@dataclass(frozen=True)
class RateOverride:
    """A project's own figures for one material. None means "as in the catalogue"."""

    rate_per_unit_minor: int | None = None
    labour_rate_minor: int | None = None
    wastage_pct: float | None = None


def spec_of(material: Material, override: RateOverride | None = None) -> MaterialSpec:
    spec = _spec_of(material)
    if override is None:
        return spec
    changes: dict = {}
    if override.rate_per_unit_minor is not None:
        changes["rate_per_unit_minor"] = override.rate_per_unit_minor
        if (
            spec.pack_sizes
        ):  # a unit rate replaces the pack prices: a pack costs its size times the rate
            changes["pack_sizes"] = tuple(
                (size, round(size * override.rate_per_unit_minor))
                for size, _price in spec.pack_sizes
            )
    if override.labour_rate_minor is not None:
        changes["labour_rate_minor"] = override.labour_rate_minor
    if override.wastage_pct is not None:
        changes["wastage_pct"] = override.wastage_pct
    return replace(spec, **changes)


def _spec_of(material: Material) -> MaterialSpec:
    return MaterialSpec(
        slug=material.slug,
        name=material.name,
        category=material.category,
        calc_method=material.calc_method,
        unit=material.unit,
        coverage_m2_per_unit_per_coat=material.coverage_m2_per_unit_per_coat,
        default_coats=material.default_coats,
        piece_w_m=material.piece_w_m,
        piece_h_m=material.piece_h_m,
        pieces_per_box=material.pieces_per_box,
        sheet_area_m2=material.sheet_area_m2,
        pack_sizes=tuple(
            (float(p["size"]), int(p["price_minor"])) for p in (material.pack_sizes or [])
        ),
        rate_per_unit_minor=int(material.rate_per_unit_minor or 0),
        wastage_pct=float(material.wastage_pct),
        labour_unit=material.labour_unit,
        labour_rate_minor=int(material.labour_rate_minor or 0),
        accessories=tuple(material.accessories or []),
        weight_kg_m2=material.weight_kg_m2,
        tile_sizes=tuple(
            Tile(
                key=t["key"],
                piece_w_m=float(t["piece_w_m"]),
                piece_h_m=float(t["piece_h_m"]),
                pieces_per_box=int(t["pieces_per_box"]),
            )
            for t in (material.tile_sizes or [])
        ),
    )


def normalize_options(material: Material, options: dict | None) -> dict:
    """The options an assignment may carry: colour, coats and tile size. Others are dropped."""
    raw = options or {}
    out: dict = {}
    colour = raw.get("colour_hex")
    if colour is not None:
        if not isinstance(colour, str) or not HEX.match(colour):
            raise QuantityError("OPTION_INVALID", "Colour must look like #A1B2C3")
        out["colour_hex"] = colour.upper()
        name = raw.get("colour_name")
        if name is not None:
            if not isinstance(name, str) or len(name) > 40:
                raise QuantityError("OPTION_INVALID", "Colour name is too long")
            out["colour_name"] = name.strip()
    coats = raw.get("coats")
    if coats is not None:
        if material.calc_method != "coverage":
            raise QuantityError("OPTION_INVALID", f"{material.name} is not applied in coats")
        if isinstance(coats, bool) or not isinstance(coats, int) or not (1 <= coats <= MAX_COATS):
            raise QuantityError("OPTION_INVALID", f"Coats must be a whole number, 1 to {MAX_COATS}")
        out["coats"] = coats
    tile = raw.get("tile_size")
    if tile is not None:
        keys = {t["key"] for t in (material.tile_sizes or [])}
        if tile not in keys:
            raise QuantityError("OPTION_INVALID", f"{material.name} has no tile size {tile}")
        out["tile_size"] = tile
    pattern = raw.get("pattern")
    if pattern is not None:
        if pattern not in ("straight", "brick", "diagonal"):
            raise QuantityError("OPTION_INVALID", "Pattern must be straight, brick or diagonal")
        out["pattern"] = pattern
    return out
