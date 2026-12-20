"""Saving outlines and walls (plan P5.3, P5.7): validation, calibration, wall assignment."""

from __future__ import annotations

import uuid

import numpy as np
from shapely.geometry import LineString, Polygon

from app.models.plane import Plane
from app.services import measurement as m


def clamp_points(points, image_w: float, image_h: float) -> list[list[float]]:
    """Points inside the photo (up to 1 % outside is pulled back in), or GeometryError."""
    out = []
    tol_x, tol_y = image_w * m.EDGE_TOLERANCE, image_h * m.EDGE_TOLERANCE
    for point in points:
        try:
            x, y = float(point[0]), float(point[1])
        except (TypeError, ValueError, IndexError) as exc:
            raise m.GeometryError("REGION_INVALID", "Points must be pairs of numbers") from exc
        if not (np.isfinite(x) and np.isfinite(y)):
            raise m.GeometryError("REGION_INVALID", "Points must be numbers")
        if not (-tol_x <= x <= image_w + tol_x and -tol_y <= y <= image_h + tol_y):
            raise m.GeometryError("OUTSIDE_IMAGE", "Every point must be inside the photo")
        out.append([min(max(x, 0.0), image_w), min(max(y, 0.0), image_h)])
    return out


def clean_outline(geometry_type: str, points, image_w: float, image_h: float) -> list[list[float]]:
    """Validated points for a region: polygons repaired, polylines checked."""
    pts = clamp_points(points, image_w, image_h)
    if geometry_type == "polygon":
        return [list(p) for p in m.repair_polygon(pts)]
    if len(pts) < 2:
        raise m.GeometryError("REGION_INVALID", "A line needs at least two points")
    if LineString(pts).length < 1e-6:
        raise m.GeometryError("REGION_INVALID", "That line has no length")
    return pts


def assign_plane(
    geometry_type: str, points, planes: list[Plane], label: str | None = None
) -> uuid.UUID | None:
    """The wall an outline sits on: the one it overlaps most (plan P5.3).

    A roof sits above its wall and often overlaps none, so it joins the nearest wall."""
    best, best_amount = None, 0.0
    for plane in planes:
        quad = Polygon(plane.corners)
        if not quad.is_valid:
            continue
        if geometry_type == "polyline":
            amount = LineString(points).intersection(quad).length
        else:
            shape = m.make_valid(Polygon(points))
            amount = shape.intersection(quad).area
        if amount > best_amount:
            best, best_amount = plane.id, amount
    if best is None and label == "roof" and geometry_type == "polygon":
        shape = m.make_valid(Polygon(points))
        near = [(shape.distance(Polygon(p.corners)), p.id) for p in planes if Polygon(p.corners).is_valid]
        if near:
            best = min(near, key=lambda t: t[0])[1]
    return best


def calibration_from_input(corners, spec: dict | None) -> tuple[m.Calibration | None, dict | None]:
    """The scale a user's calibration input gives, plus the input kept for editing."""
    if not spec:
        return None, None
    references = [
        m.Reference(tuple(r["p1"]), tuple(r["p2"]), r["axis"], r["length_m"])
        for r in spec.get("references", [])
    ]
    calibration = m.calibrate(
        corners,
        spec["method"],
        width_m=spec.get("width_m"),
        height_m=spec.get("height_m"),
        references=references,
    )
    kept = {
        "method": spec["method"],
        "width_m": spec.get("width_m"),
        "height_m": spec.get("height_m"),
        "references": [
            {"p1": list(r.p1), "p2": list(r.p2), "axis": r.axis, "length_m": r.length_m}
            for r in references
        ],
    }
    return calibration, kept


def fill_plane(plane: Plane, corners, spec: dict | None) -> None:
    """Set a plane's corners and everything computed from them."""
    h, rect_w, rect_h = m.straighten(corners)
    plane.corners = [list(c) for c in corners]
    plane.homography = h.tolist()
    plane.rect_w, plane.rect_h = rect_w, rect_h
    calibration, kept = calibration_from_input(corners, spec)
    plane.calibration = kept
    if calibration is None:
        plane.scale_x = plane.scale_y = plane.uncertainty_x = plane.uncertainty_y = None
        plane.status = "uncalibrated"
    else:
        plane.scale_x, plane.scale_y = calibration.scale_x, calibration.scale_y
        plane.uncertainty_x = calibration.uncertainty_x
        plane.uncertainty_y = calibration.uncertainty_y
        plane.status = "calibrated"


def plane_geometry(plane: Plane) -> m.PlaneGeometry:
    corners = [tuple(c) for c in plane.corners]
    calibration = None
    if plane.status == "calibrated" and plane.scale_x and plane.scale_y:
        method = (plane.calibration or {}).get("method", "A")
        calibration = m.Calibration(
            method,
            plane.scale_x,
            plane.scale_y,
            plane.uncertainty_x or 0.0,
            plane.uncertainty_y or 0.0,
        )
    return m.PlaneGeometry.from_corners(corners, calibration)
