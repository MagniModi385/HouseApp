"""Collects everything the report says and turns it into a PDF (plan P9.1, P9.2).

All pictures are read straight from storage and put into the page as data, so the PDF does
not depend on links that expire. They are shrunk for print.
"""

from __future__ import annotations

import base64
import uuid
from datetime import UTC, datetime
from pathlib import Path

import cv2
import numpy as np
from jinja2 import Environment, FileSystemLoader, select_autoescape
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.estimate import Estimate
from app.models.image import Image
from app.models.material import Material
from app.models.project import Project
from app.models.region import Region
from app.models.render import Render
from app.models.variant import Assignment, Variant
from app.services import guidance
from app.services.cost import rupees
from app.services.project_measurements import build_measurements
from app.services.report import text as t
from app.services.report.overlay import COLOURS, draw_overlay
from app.storage import Storage

TEMPLATES = Path(__file__).resolve().parent.parent.parent / "templates"
PRINT_LONG_SIDE = 1100
PRINT_QUALITY = 76


def data_uri(
    image_bgr: np.ndarray, long_side: int = PRINT_LONG_SIDE, quality: int = PRINT_QUALITY
) -> str:
    h, w = image_bgr.shape[:2]
    if max(h, w) > long_side:
        k = long_side / max(h, w)
        image_bgr = cv2.resize(image_bgr, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", image_bgr, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ok:
        raise ValueError("could not encode a picture for the report")
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def _decode(data: bytes) -> np.ndarray:
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("a stored picture could not be read")
    return image


def _hex(colour: tuple[int, int, int]) -> str:
    b, g, r = colour
    return f"#{r:02x}{g:02x}{b:02x}"


def _choice_notes(part_rows: list[dict], guided: dict) -> dict:
    """ "Notes on your choices": per part, why the chosen material suits it (or not), and what
    to watch. Parts with no material yet get the best catalogue fits instead."""
    by_region = {str(p["region_id"]): p for p in guided["parts"] if p["region_id"]}
    by_side = {str(p["side_id"]): p for p in guided["parts"] if p["side_id"]}
    items: list[dict] = []
    nothing_to_offer: list[str] = []
    nothing_note = ""
    for row in part_rows:
        part = by_region.get(row["region_id"] or "") or by_side.get(row["side_id"] or "")
        if part is None:
            continue
        chosen = part["assigned"]
        if chosen is None and not part["recommendations"]:
            nothing_to_offer.append(row["name"])
            nothing_note = part["note"] or nothing_note
            continue
        better = []
        if chosen is None or chosen["verdict"] != "good":
            better = [
                {"name": r["name"], "why": r["pros"][0] if r["pros"] else ""}
                for r in part["recommendations"]
                if chosen is None or r["slug"] != chosen["slug"]
            ]
        items.append(
            {
                "n": row["n"],
                "name": row["name"],
                "material": row["material"],
                "colour": row["colour"],
                "colour_name": row["colour_name"],
                "verdict": chosen["verdict"] if chosen else None,
                "verdict_label": chosen["verdict_label"] if chosen else None,
                "pros": chosen["pros"] if chosen else [],
                "cons": chosen["cons"] if chosen else [],
                "warnings": chosen["warnings"] if chosen else [],
                "better": better,
            }
        )
    return {
        "climate": guided["climate_name"],
        "climate_chosen": guided["climate_chosen"],
        "climate_about": guided["climate_about"],
        "intro": t.NOTES_INTRO,
        "items": items,
        "nothing_to_offer": nothing_to_offer,
        "nothing_note": nothing_note,
    }


def build_context(
    db: Session,
    storage: Storage,
    project: Project,
    variant: Variant,
    estimate: Estimate,
    renders: dict[uuid.UUID, Render],
) -> dict:
    units = project.display_units
    currency = project.currency

    def money(minor: int) -> str:
        return rupees(int(minor), currency)

    measurements = build_measurements(db, project)
    snap = estimate.snapshot

    images = list(
        db.execute(
            select(Image)
            .where(Image.project_id == project.id, Image.status != "rejected")
            .order_by(Image.created_at)
        ).scalars()
    )
    regions = (
        {
            str(r.id): r
            for r in db.execute(
                select(Region).where(Region.image_id.in_([i.id for i in images]))
            ).scalars()
        }
        if images
        else {}
    )
    assignments = {
        (str(a.region_id) if a.region_id else None, str(a.side_id) if a.side_id else None): a
        for a in db.execute(select(Assignment).where(Assignment.variant_id == variant.id)).scalars()
    }
    materials = {m.id: m for m in db.execute(select(Material)).scalars()}

    # number every measured part, in the order of the sides of the house
    numbers: dict[str, int] = {}
    measure_rows: list[dict] = []
    parts_by_image: dict[str, list] = {}
    part_rows: list[dict] = []
    counter = 0
    for side in measurements["sides"]:
        side_name = t.SIDE_NAMES.get(side["name"], side["name"])
        block = {
            "side": side_name,
            "note": None,
            "planes": [],
            "totals": [
                {
                    "label": t.LABEL_NAMES.get(label, label),
                    "count": tot["count"],
                    "area": t.area(tot["area_m2"], units) if tot["area_m2"] else "",
                    "band": t.band(tot["area_low_m2"], tot["area_high_m2"], tot["area_m2"]),
                    "length": t.length(tot["length_m"], units) if tot["length_m"] else "",
                }
                for label, tot in side["totals"].items()
            ],
        }
        if side["mode"] == "copy" and side.get("copy_of"):
            block["note"] = (
                f"Same as the {t.SIDE_NAMES.get(side['copy_of'], side['copy_of']).lower()}."
            )
        elif side["mode"] == "manual":
            block["note"] = "Size typed in."
        elif side["mode"] == "excluded":
            block["note"] = "Left out of the estimate."
        for plane in side["planes"]:
            rows = []
            kinds: dict[str, int] = {}
            for r in plane["regions"]:
                if r["label"] == "occluder":
                    continue
                counter += 1
                numbers[r["id"]] = counter
                kinds[r["label"]] = kinds.get(r["label"], 0) + 1
                reg = regions.get(r["id"])
                if reg is not None:
                    parts_by_image.setdefault(str(reg.image_id), []).append(
                        (counter, r["label"], r["geometry_type"], reg.points)
                    )
                rows.append(
                    {
                        "n": counter,
                        "label": t.LABEL_NAMES.get(r["label"], r["label"]),
                        "gross": t.area(r["gross_m2"], units) if r["gross_m2"] else "",
                        "openings": t.area(r["openings_m2"], units) if r["openings_m2"] else "",
                        "net": t.area(r["net_m2"], units) if r["net_m2"] else "",
                        "length": t.length(r["length_m"], units) if r["length_m"] else "",
                        "result": t.area(r["area_m2"], units) if r["measured"] else "not measured",
                        "band": t.band(r["area_low_m2"], r["area_high_m2"], r["area_m2"])
                        if r["measured"]
                        else "",
                    }
                )
                label_name = t.LABEL_NAMES.get(r["label"], r["label"])
                a = assignments.get((r["id"], None))
                material = materials.get(a.material_id) if a else None
                part_rows.append(
                    {
                        "n": counter,
                        "region_id": r["id"],
                        "side_id": None,
                        "name": f"{side_name}: {label_name} {kinds[r['label']]}",
                        "material": material.name if material else None,
                        "colour": (a.options or {}).get("colour_hex")
                        or (material.swatch_hex if material else None)
                        if a
                        else None,
                        "colour_name": (a.options or {}).get("colour_name") if a else None,
                        "durability": material.durability_years if material else None,
                        "maintenance": material.maintenance if material else None,
                        "suitability": material.suitability if material else None,
                        "weight": t.weight(material.weight_kg_m2, units) if material else "",
                        "area": t.area(r["area_m2"], units)
                        if r["measured"] and r["area_m2"]
                        else "",
                    }
                )
            block["planes"].append(
                {
                    "name": plane["name"],
                    "method": t.METHOD_NAMES.get(plane["method"], "no scale yet")
                    if plane["method"]
                    else "no scale yet",
                    "band": f"±{round((plane['uncertainty_x'] or 0) * 100)}%"
                    if plane["uncertainty_x"]
                    else "",
                    "oblique": plane["oblique"],
                    "rows": rows,
                }
            )
        measure_rows.append(block)
        if side["mode"] == "manual":
            a = assignments.get((None, side["id"]))
            material = materials.get(a.material_id) if a else None
            if material and side["totals"].get("wall"):
                part_rows.append(
                    {
                        "n": None,
                        "region_id": None,
                        "side_id": side["id"],
                        "name": f"{side_name}: whole wall (size typed in)",
                        "material": material.name,
                        "colour": (a.options or {}).get("colour_hex") or material.swatch_hex,
                        "colour_name": (a.options or {}).get("colour_name"),
                        "durability": material.durability_years,
                        "maintenance": material.maintenance,
                        "suitability": material.suitability,
                        "weight": t.weight(material.weight_kg_m2, units),
                        "area": t.area(side["totals"]["wall"]["area_m2"], units),
                    }
                )

    guided = guidance.build_design_guidance(db, project, variant)
    notes = _choice_notes(part_rows, guided)
    # a warning the notes already carry, part by part, is not repeated under "What to buy"
    covered = {(w["code"], w["material"]) for w in guided["warnings"]}

    side_of_image = {
        plane["image_id"]: t.SIDE_NAMES.get(side["name"], side["name"])
        for side in measurements["sides"]
        for plane in side["planes"]
    }
    photos = []
    for image in images:
        parts = parts_by_image.get(str(image.id), [])
        render = renders.get(image.id)
        if not parts and render is None:
            continue
        original = _decode(storage.get_bytes(image.working_key))
        photos.append(
            {
                "title": side_of_image.get(str(image.id), image.filename),
                "original": data_uri(original),
                "overlay": data_uri(draw_overlay(original, parts)) if parts else None,
                "preview": data_uri(_decode(storage.get_bytes(render.key)))
                if render and render.key
                else None,
                "legend": [
                    {
                        "n": n,
                        "label": t.LABEL_NAMES.get(label, label),
                        "colour": _hex(COLOURS.get(label, (0, 0, 0))),
                    }
                    for n, label, _kind, _points in parts
                ],
            }
        )

    # quantities
    q_lines = [
        {
            "where": (
                f"{t.SIDE_NAMES.get(line['side'], line['side'] or '')}: "
                f"{t.LABEL_NAMES.get(line['label'], line['label'])}"
            ),
            "material": line["material"]["name"] if line["material"] else "",
            "kind": line["kind"],
            "working": line["working"],
            "copied_from": t.SIDE_NAMES.get(line["copied_from"], line["copied_from"])
            if line["copied_from"]
            else None,
        }
        for line in snap["quantities"]["lines"]
    ]
    purchase = [
        {
            "name": row["material"]["name"]
            + (f", {row['colour_name']}" if row["colour_name"] else ""),
            "colour": row["colour_hex"] or row["material"]["swatch_hex"],
            "need": f"{row['required']['qty']:,.1f} {row['required']['unit']}",
            "buy": row["purchase_text"],
        }
        for row in snap["quantities"]["purchase_list"]
    ]

    # costs, grouped
    by_cat: dict[str, list] = {}
    for line in estimate.lines:
        by_cat.setdefault(line["category"], []).append(
            {
                "description": line["description"],
                "buy": line["buy"],
                "amount": money(line["amount_minor"]),
                "range": f"{money(line['low_minor'])} to {money(line['high_minor'])}",
                "formula": line["formula"],
            }
        )
    totals = estimate.totals
    cost_summary = [
        ("Materials", totals["material"]),
        ("Labour", totals["labour"]),
        ("Preparation", totals["preparation"]),
        ("Scaffolding", totals["scaffolding"]),
    ]
    rates = [
        {
            "name": slug,
            "rate": money(info["rate_per_unit_minor"]),
            "labour": money(info["labour_rate_minor"]) if info["labour_rate_minor"] else "",
            "waste": f"{info['wastage_pct']:g}%",
            "source": "your own rate" if info["source"] == "project" else info["rates_source"],
            "updated": info["updated_at"][:10] if info.get("updated_at") else "",
        }
        for slug, info in sorted(snap["rates"].items())
    ]
    names = {m.slug: m.name for m in materials.values()}
    for r in rates:
        r["name"] = names.get(r["name"], r["name"])

    return {
        "project": {
            "name": project.name,
            "date": datetime.now(UTC).strftime("%d %b %Y"),
            "version": project.version,
            "design": variant.name,
            "surface": t.SURFACE_NAMES.get(project.surface_condition, project.surface_condition),
            "storeys": project.storeys,
            "units": units,
        },
        "photos": photos,
        "parts": part_rows,
        "notes": notes,
        "measurements": measure_rows,
        "quantity_lines": q_lines,
        "purchase": purchase,
        "cost_groups": [
            {
                "name": t.CATEGORY_NAMES.get(cat, cat),
                "total": money(totals["by_category"].get(cat, 0)),
                "lines": lines,
            }
            for cat, lines in by_cat.items()
        ],
        "cost_summary": [(label, money(v)) for label, v in cost_summary if v],
        "totals": {
            k: money(totals[k])
            for k in ("subtotal", "contingency", "tax", "grand_total", "low", "high")
        },
        "contingency_pct": f"{project.contingency_pct:g}",
        "rates": rates,
        "assumptions": [t.message(t.ASSUMPTIONS, a) for a in estimate.snapshot["assumptions"]],
        "warnings": [
            t.message(t.WARNINGS, w)
            for w in snap["quantities"]["warnings"]
            if w["code"] in t.WARNINGS and (w["code"], w.get("material")) not in covered
        ],
        "limitations": t.LIMITATIONS,
        "disclaimer": t.DISCLAIMER,
        "note_lines": list(range(30)),
    }


def render_pdf(context: dict) -> bytes:
    from weasyprint import HTML  # imported late: it loads Pango and takes a moment

    env = Environment(loader=FileSystemLoader(TEMPLATES), autoescape=select_autoescape(["html"]))
    html = env.get_template("report.html").render(**context)
    return HTML(string=html).write_pdf()
