"""The shopping list of one design variant (plan P6.5, 5.5).

Layering (plan P6.5): a `custom_zone` that has a material in this variant is cut out of the
wall it sits on, so the wall's own material is bought only for what is left. A zone with no
material changes nothing. Walls are measured again per variant for that reason.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass

from shapely.ops import unary_union
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.image import Image
from app.models.material import Material
from app.models.plane import Plane
from app.models.project import Project
from app.models.region import Region
from app.models.variant import Assignment, Variant
from app.services import catalogue
from app.services import measurement as m
from app.services import quantity as q
from app.services.geometry_service import plane_geometry
from app.services.project_measurements import MANUAL_BAND
from app.services.sides import ensure_sides

# Parts a wall finish (paint, texture) is applied to, so surface preparation applies
PREP_LABELS = ("wall", "custom_zone", "parapet", "compound_wall", "pillar", "balcony")
HEAVY_LABELS = ("balcony", "parapet")
KIND_MATERIAL, KIND_ACCESSORY, KIND_PREP_MATERIAL, KIND_PREP_LABOUR = (
    "material",
    "accessory",
    "prep_material",
    "prep_labour",
)


@dataclass
class _Target:
    """What an assignment covers: its measure and where it sits."""

    measure: q.Measure
    label: str
    side_name: str | None
    region_id: uuid.UUID | None = None
    side_id: uuid.UUID | None = None


def _measure_of(rm: m.RegionMeasure) -> q.Measure:
    return q.Measure(
        area_m2=rm.area_m2 or 0.0,
        area_low_m2=rm.area_low_m2 or 0.0,
        area_high_m2=rm.area_high_m2 or 0.0,
        length_m=rm.length_m,
        length_low_m=rm.length_low_m,
        length_high_m=rm.length_high_m,
    )


def _material_json(material: Material) -> dict:
    return {
        "id": str(material.id),
        "slug": material.slug,
        "name": material.name,
        "category": material.category,
        "unit": material.unit,
        "swatch_hex": material.swatch_hex,
    }


def region_targets(
    db: Session, project: Project, assigned_region_ids: set[uuid.UUID]
) -> tuple[dict[uuid.UUID, _Target], list[dict]]:
    """Measure the assigned regions, with this variant's zones cut out of their walls."""
    sides = {s.id: s for s in ensure_sides(db, project)}
    image_ids = list(
        db.execute(select(Image.id).where(Image.project_id == project.id)).scalars().all()
    )
    if not image_ids:
        return {}, []
    planes = list(db.execute(select(Plane).where(Plane.image_id.in_(image_ids))).scalars())
    regions = list(db.execute(select(Region).where(Region.image_id.in_(image_ids))).scalars())
    by_plane: dict[uuid.UUID | None, list[Region]] = defaultdict(list)
    for region in regions:
        by_plane[region.plane_id].append(region)

    targets: dict[uuid.UUID, _Target] = {}
    warnings: list[dict] = []
    for plane in planes:
        in_plane = by_plane.get(plane.id, [])
        if not any(r.id in assigned_region_ids for r in in_plane):
            continue
        geometry = plane_geometry(plane)
        side = sides.get(plane.side_id)
        if geometry.calibration is None:
            for r in in_plane:
                if r.id in assigned_region_ids:
                    warnings.append({"code": "REGION_NOT_MEASURED", "region_id": str(r.id)})
            continue
        openings = m.opening_union(
            [
                r.points
                for r in in_plane
                if r.label in m.OPENING_LABELS
                and (r.attributes or {}).get("treat_as_opening", True)
            ],
            geometry,
        )
        zones = [
            m.straighten_polygon(r.points, geometry)
            for r in in_plane
            if r.label == "custom_zone" and r.id in assigned_region_ids
        ]
        zones = [z for z in zones if not z.is_empty]
        cut = unary_union(zones) if zones else None
        for r in in_plane:
            if r.id not in assigned_region_ids:
                continue
            rm = m.measure_region(
                r.label,
                r.geometry_type,
                r.points,
                r.attributes or {},
                geometry,
                openings=openings,
                subtract=cut if r.label == "wall" else None,
            )
            if not rm.measured:
                warnings.append(
                    {"code": "REGION_NOT_MEASURED", "region_id": str(r.id), "reason": rm.note}
                )
                continue
            targets[r.id] = _Target(
                _measure_of(rm), r.label, side.name if side else None, region_id=r.id
            )
    for r in by_plane.get(None, []):
        if r.id in assigned_region_ids:
            warnings.append({"code": "REGION_NOT_ON_A_WALL", "region_id": str(r.id)})
    return targets, warnings


def _line(
    *,
    line_id: str,
    kind: str,
    target: _Target,
    assignment_id: uuid.UUID,
    material: Material,
    spec: q.MaterialSpec,
    required: q.Required,
    options: dict,
    parent: str | None = None,
    labour: dict | None = None,
    note: str | None = None,
) -> dict:
    purchase = q.purchase_for(spec, required)
    return {
        "id": line_id,
        "kind": kind,
        "parent_id": parent,
        "assignment_id": str(assignment_id),
        "region_id": str(target.region_id) if target.region_id else None,
        "side_id": str(target.side_id) if target.side_id else None,
        "side": target.side_name,
        "label": target.label,
        "copied_from": None,
        "material": _material_json(material),
        "options": options,
        "measure": {
            "area_m2": target.measure.area_m2,
            "area_low_m2": target.measure.area_low_m2,
            "area_high_m2": target.measure.area_high_m2,
            "length_m": target.measure.length_m,
        },
        "required": {
            "qty": required.qty,
            "low": required.low,
            "high": required.high,
            "unit": required.unit,
        },
        "purchase": purchase,
        "purchase_text": q.purchase_text(spec, purchase),
        "working": f"{required.working} → {q.purchase_text(spec, purchase)}",
        "labour": labour,
        "note": note,
    }


def build_quantities(
    db: Session,
    project: Project,
    variant: Variant,
    overrides: dict[uuid.UUID, catalogue.RateOverride] | None = None,
) -> dict:
    overrides = overrides or {}
    sides = ensure_sides(db, project)
    side_by_id = {s.id: s for s in sides}
    assignments = list(
        db.execute(select(Assignment).where(Assignment.variant_id == variant.id)).scalars()
    )
    materials = {mat.id: mat for mat in db.execute(select(Material)).scalars()}
    by_slug = {mat.slug: mat for mat in materials.values()}
    targets, warnings = region_targets(
        db, project, {a.region_id for a in assignments if a.region_id}
    )

    # a manually sized side covers its whole wall
    for a in assignments:
        if a.side_id is None:
            continue
        side = side_by_id.get(a.side_id)
        if (
            side is None
            or side.mode != "manual"
            or not side.manual_width_m
            or not side.manual_height_m
        ):
            warnings.append({"code": "SIDE_NOT_MANUAL", "side_id": str(a.side_id)})
            continue
        area = max(
            0.0, side.manual_width_m * side.manual_height_m - (side.manual_openings_m2 or 0.0)
        )
        targets[a.side_id] = _Target(
            q.Measure(area, area * (1 - MANUAL_BAND), area * (1 + MANUAL_BAND)),
            "wall",
            side.name,
            side_id=side.id,
        )

    rules = catalogue.prep_rules().get(project.surface_condition, {"items": []})
    heavy = catalogue.heavy_threshold_kg_m2()
    records: list[tuple[dict, q.MaterialSpec, q.Required]] = []
    notes: set[tuple[str, str | None]] = set()
    bare_brick = False

    def add(line: dict, spec: q.MaterialSpec, required: q.Required) -> None:
        records.append((line, spec, required))

    for a in assignments:
        material = materials.get(a.material_id)
        target = targets.get(a.region_id or a.side_id)
        if material is None or target is None:
            continue
        spec = catalogue.spec_of(material, overrides.get(material.id))
        options = a.options or {}
        try:
            required = q.required_quantity(
                spec,
                target.measure,
                coats=options.get("coats"),
                tile_key=options.get("tile_size"),
            )
        except q.QuantityError as exc:
            warnings.append({"code": exc.code, "assignment_id": str(a.id), "message": exc.message})
            continue
        main_id = f"{a.id}:main"
        labour = None
        if spec.labour_rate_minor:
            labour_qty = q.labour_quantity(spec, target.measure, required)
            low_ratio, high_ratio = _band_ratios(spec, target.measure, required)
            labour = {
                "unit": spec.labour_unit,
                "qty": labour_qty,
                "qty_low": labour_qty * low_ratio,
                "qty_high": labour_qty * high_ratio,
                "rate_minor": spec.labour_rate_minor,
                "description": f"Fixing {material.name}",
            }
        add(
            _line(
                line_id=main_id,
                kind=KIND_MATERIAL,
                target=target,
                assignment_id=a.id,
                material=material,
                spec=spec,
                required=required,
                options=options,
                labour=labour,
            ),
            spec,
            required,
        )

        # accessories listed on the material (primer, adhesive, grout)
        present = set()
        for slug in spec.accessories:
            acc = by_slug.get(slug)
            if acc is None or not acc.active:
                warnings.append({"code": "ACCESSORY_MISSING", "slug": slug})
                continue
            acc_spec = catalogue.spec_of(acc, overrides.get(acc.id))
            acc_required = q.required_quantity(acc_spec, target.measure)
            present.add(slug)
            add(
                _line(
                    line_id=f"{a.id}:acc:{slug}",
                    kind=KIND_ACCESSORY,
                    target=target,
                    assignment_id=a.id,
                    material=acc,
                    spec=acc_spec,
                    required=acc_required,
                    options={},
                    parent=main_id,
                ),
                acc_spec,
                acc_required,
            )

        # surface preparation (plan 5.5): depends on the condition of the wall
        if material.category in ("paint", "texture") and target.label in PREP_LABELS:
            if rules.get("warning"):
                bare_brick = True
            for index, item in enumerate(rules.get("items", [])):
                if material.category not in item["applies_to"]:
                    continue
                if "material" in item:
                    slug = item["material"]
                    acc = by_slug.get(slug)
                    if slug in present or acc is None or not acc.active:
                        continue  # already bought as an accessory, or not in the catalogue
                    acc_spec = catalogue.spec_of(acc, overrides.get(acc.id))
                    acc_required = q.required_quantity(
                        acc_spec, target.measure, coats=item.get("coats")
                    )
                    add(
                        _line(
                            line_id=f"{a.id}:prep:{index}",
                            kind=KIND_PREP_MATERIAL,
                            target=target,
                            assignment_id=a.id,
                            material=acc,
                            spec=acc_spec,
                            required=acc_required,
                            options={"coats": item.get("coats")} if item.get("coats") else {},
                            parent=main_id,
                            note=f"Preparation: {project.surface_condition.replace('_', ' ')}",
                        ),
                        acc_spec,
                        acc_required,
                    )
                if "labour" in item:
                    rate = item["labour"]["rate_minor_per_m2"]
                    area = target.measure.area_m2
                    records.append(
                        (
                            {
                                "id": f"{a.id}:prep:{index}:labour",
                                "kind": KIND_PREP_LABOUR,
                                "parent_id": main_id,
                                "assignment_id": str(a.id),
                                "region_id": str(target.region_id) if target.region_id else None,
                                "side_id": str(target.side_id) if target.side_id else None,
                                "side": target.side_name,
                                "label": target.label,
                                "copied_from": None,
                                "material": None,
                                "options": {},
                                "measure": {
                                    "area_m2": area,
                                    "area_low_m2": target.measure.area_low_m2,
                                    "area_high_m2": target.measure.area_high_m2,
                                    "length_m": None,
                                },
                                "required": None,
                                "purchase": None,
                                "purchase_text": None,
                                "working": f"{item['labour']['description']}: {q._n(area, 1)} m²",
                                "labour": {
                                    "unit": "m2",
                                    "qty": area,
                                    "qty_low": target.measure.area_low_m2,
                                    "qty_high": target.measure.area_high_m2,
                                    "rate_minor": rate,
                                    "description": item["labour"]["description"],
                                },
                                "note": None,
                            },
                            None,
                            None,
                        )
                    )

        if spec.weight_kg_m2 and spec.weight_kg_m2 > heavy and target.label in HEAVY_LABELS:
            notes.add(("HEAVY_MATERIAL_CHECK_STRUCTURE", material.slug))
        if material.category == "tiles" and target.label == "parapet":
            notes.add(("TILES_ON_PARAPET_WATERPROOFING", material.slug))

    for code, slug in sorted(notes):
        warnings.append({"code": code, "material": by_slug[slug].name if slug in by_slug else slug})
    if bare_brick:
        warnings.append({"code": "BARE_BRICK_NEEDS_PLASTER"})

    lines = [r[0] for r in records]
    # a side that copies another buys the same materials again
    copied = []
    for side in sides:
        if side.mode != "copy" or side.copy_of_side_id not in side_by_id:
            continue
        source = side_by_id[side.copy_of_side_id]
        for line, spec, required in records:
            if line["side"] != source.name or line["copied_from"]:
                continue
            clone = {
                **line,
                "id": f"{line['id']}@{side.name}",
                "parent_id": f"{line['parent_id']}@{side.name}" if line["parent_id"] else None,
                "region_id": None,
                "side_id": str(side.id),
                "side": side.name,
                "copied_from": source.name,
            }
            copied.append((clone, spec, required))
    records.extend(copied)
    lines = [r[0] for r in records]

    return {
        "variant_id": str(variant.id),
        "project_version": project.version,
        "surface_condition": project.surface_condition,
        "lines": lines,
        "purchase_list": _purchase_list(records),
        "warnings": warnings,
    }


def _band_ratios(
    spec: q.MaterialSpec, measure: q.Measure, required: q.Required
) -> tuple[float, float]:
    """How much the labour quantity moves when the measurement is at its low or high end."""
    if spec.labour_unit == "m":
        base, low, high = measure.length_m or 0.0, measure.length_low_m, measure.length_high_m
    elif spec.labour_unit == "piece":
        base, low, high = required.qty, required.low, required.high
    else:
        base, low, high = measure.area_m2, measure.area_low_m2, measure.area_high_m2
    if not base or low is None or high is None:
        return 1.0, 1.0
    return low / base, high / base


def _purchase_list(
    records: list[tuple[dict, q.MaterialSpec | None, q.Required | None]],
) -> list[dict]:
    """One row per material (and colour or tile size): the packs are rounded up once for the
    whole job, not once per wall."""
    groups: dict[tuple, dict] = {}
    for line, spec, required in records:
        if spec is None or required is None:
            continue
        opts = line["options"] or {}
        key = (spec.slug, opts.get("colour_hex", ""), opts.get("tile_size", ""))
        g = groups.setdefault(
            key,
            {
                "spec": spec,
                "material": line["material"],
                "colour_hex": opts.get("colour_hex"),
                "colour_name": opts.get("colour_name"),
                "tile_size": opts.get("tile_size"),
                "qty": 0.0,
                "low": 0.0,
                "high": 0.0,
                "unit": required.unit,
                "tile": required.tile,
                "lines": 0,
            },
        )
        g["qty"] += required.qty
        g["low"] += required.low
        g["high"] += required.high
        g["lines"] += 1
    rows = []
    for g in groups.values():
        spec = g["spec"]
        required = q.Required(g["qty"], g["low"], g["high"], g["unit"], "", g["tile"])
        purchase = q.purchase_for(spec, required)
        low_required = q.Required(g["low"], g["low"], g["low"], g["unit"], "", g["tile"])
        high_required = q.Required(g["high"], g["high"], g["high"], g["unit"], "", g["tile"])
        rows.append(
            {
                "purchase_low": q.purchase_for(spec, low_required),
                "purchase_high": q.purchase_for(spec, high_required),
                "material": g["material"],
                "colour_hex": g["colour_hex"],
                "colour_name": g["colour_name"],
                "tile_size": g["tile_size"],
                "required": {
                    "qty": g["qty"],
                    "low": g["low"],
                    "high": g["high"],
                    "unit": g["unit"],
                },
                "purchase": purchase,
                "purchase_text": q.purchase_text(spec, purchase),
                "lines": g["lines"],
            }
        )
    rows.sort(key=lambda r: (r["material"]["category"], r["material"]["name"]))
    return rows
