"""Material guidance (plan Phase 11): which materials suit which part of the house.

The advice is data. `data/guidance_rules.json` holds every score, reason and warning; this
module only reads it. How the rules work, and how to add one, is in `docs/material-guidance.md`.

There are two layers:

* Pure functions (`assess`, `rank_materials`, `check_choice`). They take catalogue materials
  (database rows, or any object with the same attributes) and plain values, and touch no
  database, so they are easy to test.
* Database-bound builders (`build_design_guidance`, `build_label_guidance`) that find the
  parts of a project, rank materials for each, and check the materials a design has chosen.

This is general advice for a homeowner, not an engineering opinion.
"""

from __future__ import annotations

import json
import re
import uuid
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.image import Image
from app.models.material import Material
from app.models.plane import Plane
from app.models.project import Project
from app.models.region import Region
from app.models.variant import Assignment, Variant
from app.services import catalogue
from app.services.measurement import ALL_LABELS
from app.services.report.text import LABEL_NAMES
from app.services.report.text import SIDE_NAMES as SIDE_TITLES
from app.services.sides import ensure_sides

RULES_FILE = Path(__file__).resolve().parent.parent / "data" / "guidance_rules.json"

# "none" = the user has not chosen a climate
CLIMATES = ("none", "coastal", "heavy_rain", "hot_dry", "cold")
VERDICTS = ("good", "ok", "caution")
SEVERITIES = ("caution", "note")
# Every part type guidance is given for. An occluder (tree, car) is not part of the house.
GUIDED_LABELS = tuple(label for label in ALL_LABELS if label != "occluder")
RECOMMENDATIONS_PER_PART = 3

# What a rule's `when` block may contain, and the placeholders a message may use
WHEN_KEYS = {
    "materials",
    "labels",
    "climates",
    "storeys_min",
    "heavy",
    "durability_years_min",
    "durability_years_max",
    "weight_kg_m2_min",
    "weight_kg_m2_max",
    "lightness_min",
    "lightness_max",
}
PLACEHOLDERS = {"material", "part", "durability_years", "weight_kg_m2", "storeys", "heavy_kg_m2"}
_PLACEHOLDER = re.compile(r"\{(\w*)\}")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_TEXT = 170  # characters: a short sentence, not a paragraph


class GuidanceRulesError(ValueError):
    """The rules file is broken. Raised when it is loaded, so a typo fails fast."""


# ------------------------------------------------------------------ the rules file
def check_rules(rules: dict, known_slugs: set[str] | None = None) -> list[str]:
    """Everything wrong with a rules document, as plain sentences (empty = valid)."""
    problems: list[str] = []

    def bad(message: str) -> None:
        problems.append(message)

    def texts_ok(where: str, values: Any) -> None:
        if not isinstance(values, list):
            bad(f"{where}: must be a list of sentences")
            return
        for text in values:
            if not isinstance(text, str) or not text.strip():
                bad(f"{where}: every sentence must be non-empty text")
                continue
            if len(text) > MAX_TEXT:
                bad(f"{where}: sentence is longer than {MAX_TEXT} characters: {text[:40]}...")
            for name in _PLACEHOLDER.findall(text):
                if name not in PLACEHOLDERS:
                    bad(f"{where}: unknown placeholder {{{name}}} in: {text[:40]}...")

    for key in ("climates", "scoring", "no_material_notes", "suitability", "climate_rules"):
        if key not in rules:
            bad(f"missing section: {key}")
    if "warning_rules" not in rules:
        bad("missing section: warning_rules")
    if problems:
        return problems

    # climates
    if set(rules["climates"]) != set(CLIMATES):
        bad(f"climates must be exactly: {', '.join(CLIMATES)}")
    for name, info in rules["climates"].items():
        if not isinstance(info, dict) or not info.get("name") or not info.get("about"):
            bad(f"climate {name}: needs a name and an about sentence")

    # scoring
    scoring = rules["scoring"]
    whole = True
    for key in ("base", "min", "max", "good_min", "ok_min", "max_reasons"):
        if not isinstance(scoring.get(key), int) or isinstance(scoring.get(key), bool):
            bad(f"scoring.{key} must be a whole number")
            whole = False
    if whole and not (scoring["min"] <= scoring["ok_min"] < scoring["good_min"] <= scoring["max"]):
        bad("scoring: need min <= ok_min < good_min <= max")
    if set(scoring.get("verdict_labels", {})) != set(VERDICTS):
        bad("scoring.verdict_labels must name good, ok and caution")
    if set(scoring.get("severity_default_scores", {})) != set(SEVERITIES):
        bad("scoring.severity_default_scores must name caution and note")

    notes = rules["no_material_notes"]
    if "default" not in notes:
        bad("no_material_notes needs a default")
    for label, text in notes.items():
        if label != "default" and label not in GUIDED_LABELS:
            bad(f"no_material_notes: unknown part {label}")
        texts_ok(f"no_material_notes.{label}", [text])

    seen_ids: set[str] = set()

    def check_when(where: str, when: Any, need_climate: bool, forbid_climate: bool) -> None:
        if not isinstance(when, dict):
            bad(f"{where}: `when` must be an object")
            return
        for key in when:
            if key not in WHEN_KEYS:
                bad(f"{where}: unknown condition {key}")
        mats = when.get("materials")
        if mats is not None:
            if not isinstance(mats, dict) or set(mats) - {"slugs", "categories"}:
                bad(f"{where}: materials takes only slugs and categories")
            else:
                for slug in mats.get("slugs", []):
                    if known_slugs is not None and slug not in known_slugs:
                        bad(f"{where}: unknown material {slug}")
                for category in mats.get("categories", []):
                    if category not in catalogue.CATEGORIES:
                        bad(f"{where}: unknown category {category}")
                if not mats.get("slugs") and not mats.get("categories"):
                    bad(f"{where}: materials is empty")
        for label in when.get("labels", []):
            if label not in GUIDED_LABELS:
                bad(f"{where}: unknown part {label}")
        if "labels" in when and not when["labels"]:
            bad(f"{where}: labels is empty")
        climates = when.get("climates")
        if climates is not None:
            if not isinstance(climates, list) or not climates:
                bad(f"{where}: climates must be a non-empty list")
            else:
                for climate in climates:
                    if climate not in CLIMATES or climate == "none":
                        bad(f"{where}: {climate} is not a climate a rule can name")
        if need_climate and not climates:
            bad(f"{where}: a climate rule must name its climates")
        if forbid_climate and climates:
            bad(f"{where}: a general rule must not name a climate")
        for key in WHEN_KEYS - {"materials", "labels", "climates", "heavy"}:
            if key in when and (
                not isinstance(when[key], int | float) or isinstance(when[key], bool)
            ):
                bad(f"{where}: {key} must be a number")
        if "heavy" in when and when["heavy"] is not True:
            bad(f"{where}: heavy can only be true")
        if "lightness_min" in when and "lightness_max" in when:
            bad(f"{where}: use lightness_min or lightness_max, not both")

    def check_effect(where: str, rule: dict, is_warning: bool) -> None:
        if "score" in rule and (
            not isinstance(rule["score"], int) or isinstance(rule["score"], bool)
        ):
            bad(f"{where}: score must be a whole number")
        for key in ("pros", "cons"):
            if key in rule:
                texts_ok(f"{where}.{key}", rule[key])
        if not is_warning and not (rule.get("score") or rule.get("pros") or rule.get("cons")):
            bad(f"{where}: the rule does nothing")

    for section, need_climate in (("suitability", False), ("climate_rules", True)):
        if not isinstance(rules[section], list):
            bad(f"{section} must be a list")
            continue
        for rule in rules[section]:
            where = f"{section}[{rule.get('id', '?')}]"
            rid = rule.get("id")
            if not isinstance(rid, str) or not rid:
                bad(f"{where}: needs an id")
            elif rid in seen_ids:
                bad(f"{where}: duplicate id")
            else:
                seen_ids.add(rid)
            check_when(where, rule.get("when"), need_climate, not need_climate)
            check_effect(where, rule, is_warning=False)

    codes: set[str] = set()
    for rule in rules["warning_rules"]:
        code = rule.get("code")
        where = f"warning_rules[{code}]"
        if not isinstance(code, str) or not re.fullmatch(r"[A-Z][A-Z0-9_]+", code):
            bad(f"{where}: code must be UPPER_SNAKE_CASE")
        elif code in codes:
            bad(f"{where}: duplicate code")
        else:
            codes.add(code)
        if rule.get("severity") not in SEVERITIES:
            bad(f"{where}: severity must be caution or note")
        texts_ok(where, [rule.get("message")])
        check_when(where, rule.get("when"), need_climate=False, forbid_climate=False)
        check_effect(where, rule, is_warning=True)
    return problems


@lru_cache(maxsize=1)
def load_rules() -> dict:
    rules = json.loads(RULES_FILE.read_text(encoding="utf-8"))
    problems = check_rules(rules)
    if problems:
        raise GuidanceRulesError("guidance_rules.json is invalid:\n" + "\n".join(problems))
    return rules


def climate_name(climate: str, rules: dict | None = None) -> str:
    return (rules or load_rules())["climates"].get(climate, {}).get("name", climate)


def valid_climate(climate: str | None) -> str:
    return climate if climate in CLIMATES else "none"


# ------------------------------------------------------------------ colour
def lightness(hex_colour: str) -> float:
    """How light a colour looks, from 0 (black) to 100 (white): CIE L* of an sRGB colour."""
    r, g, b = (int(hex_colour[i : i + 2], 16) / 255 for i in (1, 3, 5))

    def linear(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    y = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
    if y <= 216 / 24389:
        return y * 24389 / 27
    return 116 * y ** (1 / 3) - 16


# ------------------------------------------------------------------ results
@dataclass
class GuidanceWarning:
    code: str
    message: str
    severity: str  # caution | note


@dataclass
class Assessment:
    """What the rules say about one material on one part."""

    material_id: str | None
    slug: str
    name: str
    category: str
    score: int
    verdict: str  # good | ok | caution
    verdict_label: str
    pros: list[str] = field(default_factory=list)
    cons: list[str] = field(default_factory=list)
    warnings: list[GuidanceWarning] = field(default_factory=list)

    def as_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class Context:
    """What the rules need to know about the project, beside the material and the part."""

    storeys: int = 1
    # None = the catalogue's own threshold (the same one the quantity warning uses)
    heavy_kg_m2: float | None = None
    # the colour the part will have; colour rules only apply when it is known
    colour_hex: str | None = None


# ------------------------------------------------------------------ the engine
def _matches(
    when: dict,
    material: Any,
    label: str,
    climate: str,
    ctx: Context,
    colour_lightness: float | None,
    heavy_kg_m2: float,
) -> bool:
    mats = when.get("materials")
    if mats and not (
        getattr(material, "slug", None) in mats.get("slugs", [])
        or getattr(material, "category", None) in mats.get("categories", [])
    ):
        return False
    if "labels" in when and label not in when["labels"]:
        return False
    if "climates" in when and climate not in when["climates"]:
        return False
    if "storeys_min" in when and ctx.storeys < when["storeys_min"]:
        return False
    weight = getattr(material, "weight_kg_m2", None)
    if when.get("heavy") and not (weight is not None and weight > heavy_kg_m2):
        return False
    values = {
        "durability_years": getattr(material, "durability_years", None),
        "weight_kg_m2": weight,
        "lightness": colour_lightness,
    }
    for name, value in values.items():
        low, high = when.get(f"{name}_min"), when.get(f"{name}_max")
        if low is None and high is None:
            continue
        if (
            value is None
            or (low is not None and value < low)
            or (high is not None and value > high)
        ):
            return False
    return True


class _Safe(dict):
    def __missing__(self, key: str) -> str:
        return ""


def _say(text: str, values: dict) -> str:
    return text.format_map(_Safe(values))


def _unique(items: list[str]) -> list[str]:
    return list(dict.fromkeys(items))


def assess(
    material: Any,
    label: str,
    climate: str,
    context: Context | dict | None = None,
    *,
    rules: dict | None = None,
) -> Assessment:
    """Score one material on one part, with reasons and warnings."""
    rules = rules or load_rules()
    ctx = context if isinstance(context, Context) else Context(**(context or {}))
    climate = valid_climate(climate)
    scoring = rules["scoring"]
    heavy = ctx.heavy_kg_m2 if ctx.heavy_kg_m2 is not None else catalogue.heavy_threshold_kg_m2()
    colour = ctx.colour_hex if ctx.colour_hex and HEX.match(ctx.colour_hex) else None
    colour_lightness = lightness(colour) if colour else None
    values = {
        "material": getattr(material, "name", ""),
        "part": LABEL_NAMES.get(label, label).lower(),
        "durability_years": getattr(material, "durability_years", None) or "",
        "weight_kg_m2": f"{getattr(material, 'weight_kg_m2', None) or 0:g}",
        "storeys": ctx.storeys,
        "heavy_kg_m2": f"{heavy:g}",
    }

    score = scoring["base"]
    pros: list[str] = []
    cons: list[str] = []
    # climate rules first: they are the most specific reasons, so they lead the lists
    for section in ("climate_rules", "suitability"):
        for rule in rules[section]:
            if _matches(rule["when"], material, label, climate, ctx, colour_lightness, heavy):
                score += rule.get("score", 0)
                pros += [_say(t, values) for t in rule.get("pros", [])]
                cons += [_say(t, values) for t in rule.get("cons", [])]

    warnings: list[GuidanceWarning] = []
    for rule in rules["warning_rules"]:
        if _matches(rule["when"], material, label, climate, ctx, colour_lightness, heavy):
            score += rule.get("score", scoring["severity_default_scores"][rule["severity"]])
            pros += [_say(t, values) for t in rule.get("pros", [])]
            cons += [_say(t, values) for t in rule.get("cons", [])]
            warnings.append(
                GuidanceWarning(rule["code"], _say(rule["message"], values), rule["severity"])
            )

    # A warning keeps a material from being called good (note) or even fine (caution), and the
    # score is held inside that band, so the order by score always agrees with the verdict.
    score = max(scoring["min"], min(scoring["max"], score))
    if any(w.severity == "caution" for w in warnings):
        score = min(score, scoring["ok_min"] - 1)
    elif warnings:
        score = min(score, scoring["good_min"] - 1)
    verdict = (
        "good"
        if score >= scoring["good_min"]
        else "ok"
        if score >= scoring["ok_min"]
        else "caution"
    )

    pros, cons = _unique(pros), _unique(cons)
    if not pros and not cons:  # never leave a recommendation without a reason
        text = getattr(material, "suitability", None)
        pros = [text] if text else ["Listed in the catalogue for this part."]
    material_id = getattr(material, "id", None)
    return Assessment(
        material_id=str(material_id) if material_id else None,
        slug=getattr(material, "slug", ""),
        name=getattr(material, "name", ""),
        category=getattr(material, "category", ""),
        score=score,
        verdict=verdict,
        verdict_label=scoring["verdict_labels"][verdict],
        pros=pros[: scoring["max_reasons"]],
        cons=cons[: scoring["max_reasons"]],
        warnings=sorted(warnings, key=lambda w: (w.severity != "caution", w.code)),
    )


def rank_materials(
    materials: list[Any],
    label: str,
    climate: str,
    context: Context | dict | None = None,
    *,
    rules: dict | None = None,
) -> list[Assessment]:
    """The catalogue materials that can go on this part, best first.

    The order is by score, then name, so it never changes between calls. Materials the
    catalogue does not list for this part, or has switched off, are left out.
    """
    rules = rules or load_rules()
    candidates = [
        m
        for m in materials
        if label in (getattr(m, "applicable_labels", None) or []) and getattr(m, "active", True)
    ]
    results = [assess(m, label, climate, context, rules=rules) for m in candidates]
    results.sort(key=lambda a: (-a.score, a.name.lower(), a.slug))
    return results


def check_choice(
    material: Any,
    options: dict | None,
    label: str,
    climate: str,
    storeys: int,
    *,
    rules: dict | None = None,
) -> Assessment:
    """Warnings and a verdict for a material that has been picked for a part.

    The colour is the one chosen; with none chosen it is the material's own swatch, which is
    what the preview shows.
    """
    colour = (options or {}).get("colour_hex") or getattr(material, "swatch_hex", None)
    return assess(
        material,
        label,
        climate,
        Context(storeys=storeys, colour_hex=colour),
        rules=rules,
    )


def recommend(ranked: list[Assessment], limit: int = RECOMMENDATIONS_PER_PART) -> list[Assessment]:
    """The best few. Materials with a verdict of "caution" are left out unless nothing else
    is left, so a part with any material at all always gets at least one."""
    sound = [a for a in ranked if a.verdict != "caution"]
    return (sound or ranked)[:limit]


def no_material_note(label: str, rules: dict | None = None) -> str:
    notes = (rules or load_rules())["no_material_notes"]
    return notes.get(label, notes["default"])


# ------------------------------------------------------------------ the parts of a project
@dataclass
class Part:
    """One thing a material can go on: an outlined region, or a whole typed-in side."""

    label: str
    side: str | None  # front, left, ...; None when the part is not on a known wall
    name: str
    region_id: uuid.UUID | None = None
    side_id: uuid.UUID | None = None


def design_parts(db: Session, project: Project) -> list[Part]:
    """Every outlined part of the house, except trees and cars, in the order of the report."""
    sides = ensure_sides(db, project)
    images = list(
        db.execute(
            select(Image).where(Image.project_id == project.id, Image.status != "rejected")
        ).scalars()
    )
    image_ids = [i.id for i in images]
    planes = (
        list(
            db.execute(
                select(Plane)
                .where(Plane.image_id.in_(image_ids))
                .order_by(Plane.created_at, Plane.id)
            ).scalars()
        )
        if image_ids
        else []
    )
    regions = (
        list(db.execute(select(Region).where(Region.image_id.in_(image_ids))).scalars())
        if image_ids
        else []
    )
    by_plane: dict[uuid.UUID | None, list[Region]] = defaultdict(list)
    for region in regions:
        by_plane[region.plane_id].append(region)

    def name_of(side_name: str | None, label: str, n: int) -> str:
        where = SIDE_TITLES.get(side_name, side_name) if side_name else "Not on a wall"
        return f"{where}: {LABEL_NAMES.get(label, label)} {n}"

    parts: list[Part] = []
    for side in sides:
        if side.mode == "photo":
            for plane in [p for p in planes if p.side_id == side.id]:
                counts: dict[str, int] = defaultdict(int)
                for r in sorted(by_plane.get(plane.id, []), key=lambda r: (r.z_order, str(r.id))):
                    if r.label == "occluder":
                        continue
                    counts[r.label] += 1
                    parts.append(
                        Part(r.label, side.name, name_of(side.name, r.label, counts[r.label]), r.id)
                    )
        elif side.mode == "manual" and side.manual_width_m and side.manual_height_m:
            where = SIDE_TITLES.get(side.name, side.name)
            parts.append(
                Part("wall", side.name, f"{where}: whole wall (size typed in)", side_id=side.id)
            )
    # outlines that sit on no wall, or on a wall with no side, come last
    loose = list(by_plane.get(None, []))
    for plane in planes:
        if plane.side_id is None:
            loose += sorted(by_plane.get(plane.id, []), key=lambda r: (r.z_order, str(r.id)))
    counts = defaultdict(int)
    for r in loose:
        if r.label != "occluder":
            counts[r.label] += 1
            parts.append(Part(r.label, None, name_of(None, r.label, counts[r.label]), r.id))
    return parts


def _catalogue(db: Session) -> tuple[list[Material], dict[uuid.UUID, Material]]:
    """(materials a user can pick, every material by id). Accessories are never picked."""
    every = list(db.execute(select(Material).order_by(Material.slug)).scalars())
    pickable = [m for m in every if m.active and m.category in catalogue.CATEGORIES]
    return pickable, {m.id: m for m in every}


def build_label_guidance(db: Session, project: Project, label: str) -> dict:
    """The catalogue ranked for one type of part, for the project's climate and storeys."""
    rules = load_rules()
    pickable, _ = _catalogue(db)
    climate = valid_climate(project.climate)
    ranked = rank_materials(pickable, label, climate, Context(storeys=project.storeys), rules=rules)
    return {
        "label": label,
        "label_name": LABEL_NAMES.get(label, label),
        "climate": climate,
        "climate_name": climate_name(climate, rules),
        "climate_about": rules["climates"][climate]["about"],
        "climate_chosen": climate != "none",
        "storeys": project.storeys,
        "note": None if ranked else no_material_note(label, rules),
        "materials": [a.as_dict() for a in ranked],
    }


def build_design_guidance(db: Session, project: Project, variant: Variant) -> dict:
    """For every part: the best few materials, and what the rules say about the one chosen."""
    rules = load_rules()
    pickable, by_id = _catalogue(db)
    climate = valid_climate(project.climate)
    ctx = Context(storeys=project.storeys)
    assignments = {
        (a.region_id, a.side_id): a
        for a in db.execute(select(Assignment).where(Assignment.variant_id == variant.id)).scalars()
    }

    ranked_by_label: dict[str, list[Assessment]] = {}
    parts_out: list[dict] = []
    flat: list[dict] = []
    for part in design_parts(db, project):
        if part.label not in ranked_by_label:
            ranked_by_label[part.label] = rank_materials(
                pickable, part.label, climate, ctx, rules=rules
            )
        ranked = ranked_by_label[part.label]
        picked = recommend(ranked)
        assigned = None
        a = assignments.get((part.region_id, part.side_id))
        material = by_id.get(a.material_id) if a else None
        if a is not None and material is not None:
            result = check_choice(
                material, a.options, part.label, climate, project.storeys, rules=rules
            ).as_dict()
            assigned = {**result, "options": dict(a.options or {})}
            for w in result["warnings"]:
                flat.append(
                    {
                        **w,
                        "part": part.name,
                        "region_id": part.region_id,
                        "side_id": part.side_id,
                        "material": material.name,
                        "slug": material.slug,
                    }
                )
        parts_out.append(
            {
                "region_id": part.region_id,
                "side_id": part.side_id,
                "side": part.side,
                "label": part.label,
                "label_name": LABEL_NAMES.get(part.label, part.label),
                "name": part.name,
                "note": None if ranked else no_material_note(part.label, rules),
                "recommendations": [r.as_dict() for r in picked],
                "assigned": assigned,
            }
        )
    return {
        "variant_id": variant.id,
        "project_id": project.id,
        "project_version": project.version,
        "climate": climate,
        "climate_name": climate_name(climate, rules),
        "climate_about": rules["climates"][climate]["about"],
        "climate_chosen": climate != "none",
        "storeys": project.storeys,
        "parts": parts_out,
        "warnings": flat,
    }


__all__ = [
    "CLIMATES",
    "GUIDED_LABELS",
    "Assessment",
    "Context",
    "GuidanceRulesError",
    "Part",
    "assess",
    "build_design_guidance",
    "build_label_guidance",
    "check_choice",
    "check_rules",
    "design_parts",
    "lightness",
    "load_rules",
    "rank_materials",
    "recommend",
]
