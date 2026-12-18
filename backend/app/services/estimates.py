"""Estimates of a design: rates, the stored snapshot, staleness and comparison (plan P8.2, P8.3)."""

from __future__ import annotations

import hashlib
import json
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.estimate import Estimate
from app.models.estimate import RateOverride as RateOverrideRow
from app.models.image import Image
from app.models.material import Material
from app.models.plane import Plane
from app.models.project import Project
from app.models.variant import Variant
from app.services import catalogue
from app.services.cost import CostParams, cost_from_quantities
from app.services.project_measurements import build_measurements
from app.services.sides import ensure_sides
from app.services.variant_quantities import build_quantities

ESTIMATE_VERSION = "1.0.0"
PLAUSIBILITY_CODES = {
    "WALL_SIZE_IMPLAUSIBLE",
    "WALL_TOO_TALL_FOR_STOREYS",
    "OPENINGS_TAKE_MOST_OF_THE_WALL",
    "WINDOW_SIZE_IMPLAUSIBLE",
    "DOOR_HEIGHT_ODD",
    "REGION_TINY",
}


def load_overrides(db: Session, project: Project) -> dict[uuid.UUID, catalogue.RateOverride]:
    rows = db.execute(
        select(RateOverrideRow).where(RateOverrideRow.project_id == project.id)
    ).scalars()
    return {
        r.material_id: catalogue.RateOverride(
            r.rate_per_unit_minor, r.labour_rate_minor, r.wastage_pct
        )
        for r in rows
    }


def params_of(project: Project) -> CostParams:
    return CostParams(
        contingency_pct=project.contingency_pct,
        tax_pct_material=project.tax_pct_material,
        tax_pct_labour=project.tax_pct_labour,
        scaffolding_mode=project.scaffolding_mode,
        scaffolding_rate_minor=project.scaffolding_rate_minor,
        storeys=project.storeys,
        currency=project.currency,
    )


# Cost per square metre outside this range (in paise) is probably a mistake in a rate or a quantity.
COST_PER_M2_RANGE = (10_000, 800_000)
RATE_FACTOR_LIMIT = 5.0


def _sanity(quantities: dict, totals: dict, rates: dict, catalogue_rates: dict) -> list[dict]:
    """Warnings about figures that look wrong. They never stop an estimate being made."""
    out: list[dict] = []
    area = sum(
        line["measure"]["area_m2"] for line in quantities["lines"] if line["kind"] == "material"
    )
    if area >= 5 and totals["grand_total"] > 0:
        per_m2 = totals["grand_total"] / area
        if not COST_PER_M2_RANGE[0] <= per_m2 <= COST_PER_M2_RANGE[1]:
            out.append({"code": "COST_PER_AREA_UNUSUAL"})
    for slug, info in rates.items():
        base = catalogue_rates.get(slug)
        if info["source"] != "project" or not base:
            continue
        for key, label in (("rate_per_unit_minor", "price"), ("labour_rate_minor", "labour")):
            if base[key] and info[key]:
                ratio = info[key] / base[key]
                if ratio > RATE_FACTOR_LIMIT or ratio < 1 / RATE_FACTOR_LIMIT:
                    out.append(
                        {"code": "RATE_FAR_FROM_CATALOGUE", "material": base["name"], "what": label}
                    )
    return out


def _assumptions(db: Session, project: Project, quantities: dict, rates: dict) -> list[dict]:
    """What the estimate takes for granted, so the screen and the report can say so."""
    out: list[dict] = []
    if any(info.get("is_sample") for info in rates.values()):
        out.append({"code": "SAMPLE_RATES"})
    for side in ensure_sides(db, project):
        if side.mode == "excluded":
            out.append({"code": "SIDE_EXCLUDED", "side": side.name})
        elif side.mode == "manual":
            out.append({"code": "SIDE_TYPED_IN", "side": side.name})
    image_ids = list(
        db.execute(select(Image.id).where(Image.project_id == project.id)).scalars().all()
    )
    planes = (
        list(db.execute(select(Plane).where(Plane.image_id.in_(image_ids))).scalars())
        if image_ids
        else []
    )
    if any((p.calibration or {}).get("method") == "B-default" for p in planes):
        out.append({"code": "DEFAULT_DOOR_SIZE"})
    if any((p.calibration or {}).get("method") == "C" for p in planes):
        out.append({"code": "SINGLE_LENGTH_SCALE"})
    if project.surface_condition == "bare_brick":
        out.append({"code": "PLASTERING_EXCLUDED"})
    if project.scaffolding_mode == "none":
        out.append({"code": "NO_SCAFFOLDING"})
    elif project.scaffolding_mode == "per_m2":
        out.append({"code": "SCAFFOLDING_ABOVE_GROUND"})
    measurement_warnings = build_measurements(db, project)["warnings"]
    if any(w["code"] in PLAUSIBILITY_CODES for w in measurement_warnings):
        out.append({"code": "CHECK_MEASUREMENTS"})
    for warning in quantities["warnings"]:
        if warning["code"] in ("REGION_NOT_MEASURED", "REGION_NOT_ON_A_WALL", "SIDE_NOT_MANUAL"):
            out.append({"code": warning["code"]})
    seen: set[str] = set()
    unique = []
    for a in out:
        key = json.dumps(a, sort_keys=True)
        if key not in seen:
            seen.add(key)
            unique.append(a)
    return unique


_VOLATILE = ("id", "parent_id", "assignment_id")  # new every time an assignment is re-saved


def hash_of(snapshot: dict) -> str:
    """A fingerprint of everything the estimate depends on (not of row ids)."""
    stable = json.loads(json.dumps(snapshot, default=str))
    for line in stable["quantities"]["lines"]:
        for key in _VOLATILE:
            line.pop(key, None)
    text = json.dumps(stable, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()


def compute(db: Session, project: Project, variant: Variant) -> dict:
    """Everything about the estimate as it would be written now: snapshot, lines, totals, hash."""
    overrides = load_overrides(db, project)
    quantities = build_quantities(db, project, variant, overrides)
    slugs = {r["material"]["slug"] for r in quantities["purchase_list"]}
    slugs |= {
        line["material"]["slug"]
        for line in quantities["lines"]
        if line["material"] and (line.get("labour") or {}).get("rate_minor")
    }
    materials = {
        m.slug: m for m in db.execute(select(Material).where(Material.slug.in_(slugs))).scalars()
    }
    overridden = {materials[s].id for s in slugs if s in materials} & set(overrides)
    rates = {}
    for slug, material in materials.items():
        spec = catalogue.spec_of(material, overrides.get(material.id))
        rates[slug] = {
            "source": "project" if material.id in overridden else "catalogue",
            "rate_per_unit_minor": spec.rate_per_unit_minor,
            "labour_rate_minor": spec.labour_rate_minor,
            "wastage_pct": spec.wastage_pct,
            "updated_at": material.rates_updated_at.isoformat()
            if material.rates_updated_at
            else None,
            "rates_source": material.rates_source,
            "is_sample": material.rates_source.startswith("sample"),
        }
    params = params_of(project)
    result = cost_from_quantities(quantities, params, rates)
    catalogue_rates = {
        slug: {
            "name": materials[slug].name,
            "rate_per_unit_minor": materials[slug].rate_per_unit_minor,
            "labour_rate_minor": materials[slug].labour_rate_minor,
        }
        for slug in rates
        if slug in materials
    }
    snapshot = {
        "version": ESTIMATE_VERSION,
        "variant": {"id": str(variant.id), "name": variant.name},
        "project": {
            "id": str(project.id),
            "name": project.name,
            "storeys": project.storeys,
            "surface_condition": project.surface_condition,
            "display_units": project.display_units,
            "currency": project.currency,
            "contingency_pct": project.contingency_pct,
            "tax_pct_material": project.tax_pct_material,
            "tax_pct_labour": project.tax_pct_labour,
            "scaffolding_mode": project.scaffolding_mode,
            "scaffolding_rate_minor": project.scaffolding_rate_minor,
        },
        "rates": rates,
        "quantities": {
            "lines": quantities["lines"],
            "purchase_list": quantities["purchase_list"],
            "warnings": quantities["warnings"],
        },
        "assumptions": _assumptions(db, project, quantities, rates)
        + _sanity(quantities, result["totals"], rates, catalogue_rates),
    }
    digest = hash_of(snapshot)
    return {
        "snapshot": snapshot,
        "lines": result["lines"],
        "totals": result["totals"],
        "hash": digest,
    }


def latest(db: Session, variant: Variant) -> Estimate | None:
    return db.execute(
        select(Estimate)
        .where(Estimate.variant_id == variant.id)
        .order_by(Estimate.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()


def save(db: Session, variant: Variant, computed: dict) -> tuple[Estimate, bool]:
    """Write the estimate, or return the one already stored for the same inputs."""
    existing = (
        db.execute(
            select(Estimate).where(
                Estimate.variant_id == variant.id, Estimate.input_hash == computed["hash"]
            )
        )
        .scalars()
        .first()
    )
    if existing is not None:
        return existing, False
    row = Estimate(
        variant_id=variant.id,
        input_hash=computed["hash"],
        snapshot=computed["snapshot"],
        lines=computed["lines"],
        totals=computed["totals"],
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row, True
