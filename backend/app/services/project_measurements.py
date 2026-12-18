"""Everything measured in a project, side by side (plan P5.8, 5.4 steps 3 to 7)."""

from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.image import Image
from app.models.plane import Plane
from app.models.project import Project
from app.models.region import Region
from app.services import measurement as m
from app.services.geometry_service import plane_geometry
from app.services.sides import ensure_sides

MANUAL_BAND = 0.03  # a typed wall size is as good as method A


def _region_dict(region: Region, measure: m.RegionMeasure) -> dict:
    return {
        "id": str(region.id),
        "label": region.label,
        "geometry_type": region.geometry_type,
        "measured": measure.measured,
        "note": measure.note,
        "gross_m2": measure.gross_m2,
        "openings_m2": measure.openings_m2,
        "net_m2": measure.net_m2,
        "length_m": measure.length_m,
        "width_m": measure.width_m,
        "height_m": measure.height_m,
        "area_m2": measure.area_m2,
        "area_low_m2": measure.area_low_m2,
        "area_high_m2": measure.area_high_m2,
        "length_low_m": measure.length_low_m,
        "length_high_m": measure.length_high_m,
    }


def _merge(totals_list: list[dict]) -> dict:
    out: dict[str, dict] = {}
    for totals in totals_list:
        for label, t in totals.items():
            o = out.setdefault(
                label,
                {
                    "count": 0,
                    "area_m2": 0.0,
                    "area_low_m2": 0.0,
                    "area_high_m2": 0.0,
                    "length_m": 0.0,
                },
            )
            for key in o:
                o[key] += t[key]
    return out


# Plausible sizes (metres). A wrong typed scale is the commonest error, so these catch it.
WALL_WIDTH_RANGE = (1.0, 40.0)
WALL_HEIGHT_RANGE = (1.0, 25.0)
MAX_STOREY_HEIGHT = 6.0  # a storey plus a gable or parapet
WINDOW_MAX = (4.5, 3.5)  # width, height
DOOR_HEIGHT_RANGE = (1.5, 3.6)
OPENING_SHARE_LIMIT = 0.7
TINY_REGION_M2 = 0.02


def plausibility(
    plane: Plane,
    geometry: m.PlaneGeometry,
    regions: list[Region],
    measures: list[m.RegionMeasure],
    storeys: int,
) -> list[dict]:
    """Warnings for figures that are probably wrong. They never block: the user decides."""
    cal = geometry.calibration
    if cal is None:
        return []
    out: list[dict] = []
    pid = str(plane.id)
    width_m, height_m = geometry.rect_w * cal.scale_x, geometry.rect_h * cal.scale_y
    if not WALL_WIDTH_RANGE[0] <= width_m <= WALL_WIDTH_RANGE[1] or not (
        WALL_HEIGHT_RANGE[0] <= height_m <= WALL_HEIGHT_RANGE[1]
    ):
        out.append(
            {
                "code": "WALL_SIZE_IMPLAUSIBLE",
                "plane_id": pid,
                "width_m": width_m,
                "height_m": height_m,
            }
        )
    elif height_m > MAX_STOREY_HEIGHT * max(1, storeys):
        out.append(
            {
                "code": "WALL_TOO_TALL_FOR_STOREYS",
                "plane_id": pid,
                "height_m": height_m,
                "storeys": storeys,
            }
        )
    wall_area = sum(
        mm.net_m2 or 0.0 for r, mm in zip(regions, measures, strict=True) if r.label == "wall"
    )
    opening_area = sum(
        mm.gross_m2 or 0.0
        for r, mm in zip(regions, measures, strict=True)
        if r.label in m.OPENING_LABELS and mm.measured
    )
    if wall_area > 0 and opening_area / (wall_area + opening_area) > OPENING_SHARE_LIMIT:
        out.append({"code": "OPENINGS_TAKE_MOST_OF_THE_WALL", "plane_id": pid})
    for r, mm in zip(regions, measures, strict=True):
        if not mm.measured:
            continue
        if (
            r.label == "window"
            and mm.width_m
            and mm.height_m
            and (mm.width_m > WINDOW_MAX[0] or mm.height_m > WINDOW_MAX[1])
        ):
            out.append({"code": "WINDOW_SIZE_IMPLAUSIBLE", "region_id": str(r.id)})
        if (
            r.label == "door"
            and mm.height_m
            and not (DOOR_HEIGHT_RANGE[0] <= mm.height_m <= DOOR_HEIGHT_RANGE[1])
        ):
            out.append({"code": "DOOR_HEIGHT_ODD", "region_id": str(r.id), "height_m": mm.height_m})
        if (
            r.geometry_type == "polygon"
            and (mm.gross_m2 or 0.0) < TINY_REGION_M2
            and r.label != "occluder"
        ):
            out.append({"code": "REGION_TINY", "region_id": str(r.id)})
    return out


def _plane_block(
    plane: Plane, regions: list[Region], storeys: int = 1
) -> tuple[dict, dict, list[dict]]:
    """(plane json, totals by label, warnings) for one wall."""
    geometry = plane_geometry(plane)
    warnings: list[dict] = []
    if geometry.calibration is None:
        warnings.append({"code": "PLANE_NOT_CALIBRATED", "plane_id": str(plane.id)})
    openings = m.opening_union(
        [
            r.points
            for r in regions
            if r.label in m.OPENING_LABELS and (r.attributes or {}).get("treat_as_opening", True)
        ],
        geometry,
    )
    measures = []
    region_json = []
    for region in sorted(regions, key=lambda r: (r.z_order, str(r.id))):
        measure = m.measure_region(
            region.label,
            region.geometry_type,
            region.points,
            region.attributes or {},
            geometry,
            openings=openings,
        )
        measures.append(measure)
        region_json.append(_region_dict(region, measure))
    cal = geometry.calibration
    warnings.extend(
        plausibility(
            plane,
            geometry,
            sorted(regions, key=lambda r: (r.z_order, str(r.id))),
            measures,
            storeys,
        )
    )
    block = {
        "id": str(plane.id),
        "image_id": str(plane.image_id),
        "name": plane.name,
        "status": plane.status,
        "method": cal.method if cal else None,
        "scale_x": cal.scale_x if cal else None,
        "scale_y": cal.scale_y if cal else None,
        "uncertainty_x": cal.uncertainty_x if cal else None,
        "uncertainty_y": cal.uncertainty_y if cal else None,
        "oblique": m.is_oblique([tuple(c) for c in plane.corners]),
        "regions": region_json,
    }
    return block, m.sum_by_label(measures), warnings


def build_measurements(db: Session, project: Project) -> dict:
    sides = ensure_sides(db, project)
    images = list(db.execute(select(Image).where(Image.project_id == project.id)).scalars())
    image_ids = [i.id for i in images]
    planes = (
        list(db.execute(select(Plane).where(Plane.image_id.in_(image_ids))).scalars())
        if image_ids
        else []
    )
    regions = (
        list(db.execute(select(Region).where(Region.image_id.in_(image_ids))).scalars())
        if image_ids
        else []
    )
    by_plane: dict[uuid.UUID | None, list[Region]] = {}
    for region in regions:
        by_plane.setdefault(region.plane_id, []).append(region)

    warnings: list[dict] = []
    side_totals: dict[uuid.UUID, dict] = {}
    side_json: dict[uuid.UUID, dict] = {}

    # photos first, so that copies can read them
    for side in sides:
        block = {
            "id": str(side.id),
            "name": side.name,
            "mode": side.mode,
            "copy_of": None,
            "manual_width_m": side.manual_width_m,
            "manual_height_m": side.manual_height_m,
            "manual_openings_m2": side.manual_openings_m2,
            "planes": [],
            "totals": {},
            "warnings": [],
        }
        side_json[side.id] = block
        side_totals[side.id] = {}
        if side.mode != "photo":
            continue
        totals_list = []
        for plane in [p for p in planes if p.side_id == side.id]:
            plane_json, totals, plane_warnings = _plane_block(
                plane, by_plane.get(plane.id, []), project.storeys
            )
            block["planes"].append(plane_json)
            block["warnings"].extend(plane_warnings)
            totals_list.append(totals)
        side_totals[side.id] = _merge(totals_list)
        if not any(p["status"] == "calibrated" for p in block["planes"]):
            block["warnings"].append({"code": "SIDE_HAS_NO_MEASUREMENT", "side": side.name})

    for side in sides:
        block = side_json[side.id]
        if side.mode == "excluded":
            block["warnings"].append({"code": "SIDE_EXCLUDED", "side": side.name})
        elif side.mode == "copy":
            source = next((s for s in sides if s.id == side.copy_of_side_id), None)
            if source is None or source.mode == "copy" or source.id == side.id:
                block["warnings"].append({"code": "COPY_SOURCE_MISSING", "side": side.name})
            else:
                block["copy_of"] = source.name
                side_totals[side.id] = side_totals[source.id]
        elif side.mode == "manual":
            if not side.manual_width_m or not side.manual_height_m:
                block["warnings"].append({"code": "MANUAL_SIZE_MISSING", "side": side.name})
            else:
                area = max(
                    0.0,
                    side.manual_width_m * side.manual_height_m - (side.manual_openings_m2 or 0.0),
                )
                side_totals[side.id] = {
                    "wall": {
                        "count": 1,
                        "area_m2": area,
                        "area_low_m2": area * (1 - MANUAL_BAND),
                        "area_high_m2": area * (1 + MANUAL_BAND),
                        "length_m": 0.0,
                    }
                }
        block["totals"] = side_totals[side.id]
        warnings.extend(block["warnings"])

    for plane in planes:
        if plane.side_id is None:
            warnings.append({"code": "PLANE_HAS_NO_SIDE", "plane_id": str(plane.id)})
    for region in by_plane.get(None, []):
        warnings.append(
            {"code": "REGION_NOT_ON_A_WALL", "region_id": str(region.id), "label": region.label}
        )

    return {
        "project_version": project.version,
        "units": {"m2_to_sqft": m.M2_TO_SQFT, "m_to_ft": m.M_TO_FT},
        "sides": [side_json[s.id] for s in sides],
        "totals": _merge([side_totals[s.id] for s in sides]),
        "warnings": warnings,
    }
