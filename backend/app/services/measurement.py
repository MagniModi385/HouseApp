"""Areas and lengths from a photo (plan 5.3 and 5.4). Pure functions, no database.

A *plane* is a flat wall seen in the photo, given by its four corners in image pixels
(top-left, top-right, bottom-right, bottom-left). Its corners are mapped to a rectangle
("straightened"), a known real length on the wall gives the scale, and every outline drawn on
the wall is measured in that straightened space. Output is in metres; the web app shows
square feet first (D1).

Coordinates: image points are pixels (x right, y down). Straightened points are in the
rectangle's own space. Real sizes are metres.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union
from shapely.validation import make_valid

# Per-axis calibration uncertainty, starting values (plan 5.4, ADR-006)
UNCERTAINTY = {"A": 0.03, "B-measured": 0.05, "B-default": 0.10, "C": 0.15}
OBLIQUE_RATIO_LIMIT = 0.7
M2_TO_SQFT = 10.7639
M_TO_FT = 3.28084
MIN_PLANE_AREA_PX = 100.0
EDGE_TOLERANCE = 0.01  # a corner may sit this share of the image size outside the photo

POLYGON_LABELS = (
    "wall",
    "custom_zone",
    "roof",
    "window",
    "door",
    "gate",
    "balcony",
    "parapet",
    "compound_wall",
    "pillar",
    "occluder",
)
POLYLINE_LABELS = ("railing", "roof_edge")
ALL_LABELS = POLYGON_LABELS + POLYLINE_LABELS
OPENING_LABELS = ("window", "door", "gate")
SURFACE_LABELS = ("wall", "custom_zone", "parapet", "compound_wall", "roof")


class GeometryError(ValueError):
    """Bad geometry; `code` is a plan Appendix A code."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


# ------------------------------------------------------------------ homography
def homography(src: list[tuple[float, float]], dst: list[tuple[float, float]]) -> np.ndarray:
    """The 3x3 matrix that maps four source points onto four destination points."""
    rows, rhs = [], []
    for (x, y), (u, v) in zip(src, dst, strict=True):
        rows.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        rhs.append(u)
        rows.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        rhs.append(v)
    try:
        h = np.linalg.solve(np.array(rows, float), np.array(rhs, float))
    except np.linalg.LinAlgError as exc:
        raise GeometryError("PLANE_INVALID", "The four corners do not form a wall") from exc
    return np.append(h, 1.0).reshape(3, 3)


def apply_homography(h: np.ndarray, points) -> np.ndarray:
    pts = np.asarray(points, float).reshape(-1, 2)
    mapped = np.hstack([pts, np.ones((len(pts), 1))]) @ h.T
    return mapped[:, :2] / mapped[:, 2:3]


def order_corners(corners) -> list[tuple[float, float]]:
    """Top-left, top-right, bottom-right, bottom-left, whatever order they were given in."""
    pts = [tuple(map(float, c)) for c in corners]
    tl = min(pts, key=lambda p: p[0] + p[1])
    br = max(pts, key=lambda p: p[0] + p[1])
    tr = max(pts, key=lambda p: p[0] - p[1])
    bl = min(pts, key=lambda p: p[0] - p[1])
    return [tl, tr, br, bl]


def _crosses(ordered) -> list[float]:
    out = []
    for i in range(4):
        a, b, c = ordered[i], ordered[(i + 1) % 4], ordered[(i + 2) % 4]
        out.append((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]))
    return out


def validate_plane_corners(corners, image_w: float, image_h: float) -> list[tuple[float, float]]:
    """The corners in top-left, top-right, bottom-right, bottom-left order, or a GeometryError.

    The order the user gave is kept when it already makes a clockwise four-sided shape.
    """
    if len(corners) != 4:
        raise GeometryError("PLANE_INVALID", "A wall needs exactly four corners")
    given = [tuple(map(float, c)) for c in corners]
    if len(set(given)) < 4:
        raise GeometryError("PLANE_INVALID", "The four corners must be different points")
    for x, y in given:
        if not (math.isfinite(x) and math.isfinite(y)):
            raise GeometryError("PLANE_INVALID", "The corners must be numbers")
    tol_x, tol_y = image_w * EDGE_TOLERANCE, image_h * EDGE_TOLERANCE
    for x, y in given:
        if not (-tol_x <= x <= image_w + tol_x and -tol_y <= y <= image_h + tol_y):
            raise GeometryError("OUTSIDE_IMAGE", "The corners must be inside the photo")

    ordered = given if all(c > 0 for c in _crosses(given)) else order_corners(given)
    if len(set(ordered)) < 4 or not all(c > 0 for c in _crosses(ordered)):
        raise GeometryError(
            "PLANE_INVALID", "The corners must make a four-sided shape with no twist"
        )
    if Polygon(ordered).area < MIN_PLANE_AREA_PX:
        raise GeometryError("PLANE_INVALID", "The wall is too small to measure")
    return ordered


def _dist(a, b) -> float:
    return float(math.hypot(a[0] - b[0], a[1] - b[1]))


def rect_size(corners) -> tuple[float, float]:
    """Width and height of the straightened rectangle: mean of each pair of opposite edges."""
    tl, tr, br, bl = corners
    return (_dist(tl, tr) + _dist(bl, br)) / 2.0, (_dist(tl, bl) + _dist(tr, br)) / 2.0


def opposite_edge_ratios(corners) -> tuple[float, float]:
    tl, tr, br, bl = corners
    top, bottom, left, right = _dist(tl, tr), _dist(bl, br), _dist(tl, bl), _dist(tr, br)
    return min(top, bottom) / max(top, bottom), min(left, right) / max(left, right)


def is_oblique(corners) -> bool:
    return min(opposite_edge_ratios(corners)) < OBLIQUE_RATIO_LIMIT


def straighten(corners) -> tuple[np.ndarray, float, float]:
    """(H, width, height): H maps image pixels to the straightened rectangle."""
    w, h = rect_size(corners)
    dst = [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]
    return homography(list(corners), dst), w, h


# ------------------------------------------------------------------ calibration
@dataclass(frozen=True)
class Reference:
    """A known real length between two image points on the plane."""

    p1: tuple[float, float]
    p2: tuple[float, float]
    axis: str  # "horizontal" | "vertical"
    length_m: float


@dataclass(frozen=True)
class Calibration:
    method: str
    scale_x: float  # metres per straightened unit
    scale_y: float
    uncertainty_x: float  # relative: 0.05 = 5%
    uncertainty_y: float

    @property
    def area_band(self) -> float:
        return self.uncertainty_x + self.uncertainty_y


def _span(ref: Reference, h: np.ndarray) -> float:
    a, b = apply_homography(h, [ref.p1, ref.p2])
    if ref.axis == "horizontal":
        span = abs(float(b[0] - a[0]))
    elif ref.axis == "vertical":
        span = abs(float(b[1] - a[1]))
    else:
        raise GeometryError("CALIBRATION_INVALID", "A reference must be horizontal or vertical")
    if span < 1e-6:
        raise GeometryError("CALIBRATION_INVALID", "A reference line has no length on the wall")
    return span


def _positive(value, name: str) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError) as exc:
        raise GeometryError("CALIBRATION_INVALID", f"{name} must be a number") from exc
    if not (number > 0 and math.isfinite(number)):
        raise GeometryError("CALIBRATION_INVALID", f"{name} must be more than zero")
    return number


def calibrate(
    corners, method: str, width_m=None, height_m=None, references: list[Reference] | None = None
) -> Calibration:
    """Scale and uncertainty for a plane (plan 5.4 step 2)."""
    if method not in UNCERTAINTY:
        raise GeometryError("CALIBRATION_INVALID", f"unknown calibration method {method!r}")
    h, rect_w, rect_h = straighten(corners)
    u = UNCERTAINTY[method]
    refs = references or []

    if method == "A":
        sx = _positive(width_m, "The wall width") / rect_w
        sy = _positive(height_m, "The wall height") / rect_h
    elif method in ("B-measured", "B-default"):
        horizontal = [r for r in refs if r.axis == "horizontal"]
        vertical = [r for r in refs if r.axis == "vertical"]
        if not horizontal or not vertical:
            raise GeometryError(
                "CALIBRATION_INVALID", "Give one horizontal and one vertical known length"
            )
        sx = float(np.mean([_positive(r.length_m, "A length") / _span(r, h) for r in horizontal]))
        sy = float(np.mean([_positive(r.length_m, "A length") / _span(r, h) for r in vertical]))
    else:  # C: one reference, the same scale both ways
        if is_oblique(corners):
            raise GeometryError(
                "PLANE_TOO_OBLIQUE",
                "This wall is seen too much from the side for one length; "
                "give its width and height",
            )
        if len(refs) < 1:
            raise GeometryError("CALIBRATION_INVALID", "Give one known length")
        ref = refs[0]
        sx = sy = _positive(ref.length_m, "A length") / _span(ref, h)
    return Calibration(method, sx, sy, u, u)


# ------------------------------------------------------------------ regions
@dataclass
class PlaneGeometry:
    h: np.ndarray
    rect_w: float
    rect_h: float
    calibration: Calibration | None

    @classmethod
    def from_corners(cls, corners, calibration: Calibration | None = None) -> PlaneGeometry:
        h, w, rh = straighten(corners)
        return cls(h, w, rh, calibration)


def straighten_polygon(points, plane: PlaneGeometry, clip: bool = True):
    """The outline in straightened space, repaired if it crosses itself, clipped to the wall.

    A roof lies above its wall, so it is measured on the wall's scale without clipping."""
    pts = apply_homography(plane.h, points)
    geom = make_valid(Polygon(pts))
    if not clip:
        return geom
    return geom.intersection(box(0.0, 0.0, plane.rect_w, plane.rect_h))


def repair_polygon(points) -> list[tuple[float, float]]:
    """A valid outline from the user's points, or GeometryError. Self-crossings are repaired."""
    if len(points) < 3:
        raise GeometryError("REGION_INVALID", "A shape needs at least three points")
    geom = make_valid(Polygon([tuple(map(float, p)) for p in points]))
    if geom.is_empty:
        raise GeometryError("REGION_INVALID", "That shape has no area")
    parts = [g for g in getattr(geom, "geoms", [geom]) if isinstance(g, Polygon) and g.area > 0]
    if not parts:
        raise GeometryError("REGION_INVALID", "That shape has no area")
    largest = max(parts, key=lambda g: g.area)
    coords = list(largest.exterior.coords)[:-1]
    return [(float(x), float(y)) for x, y in coords]


@dataclass
class RegionMeasure:
    label: str
    measured: bool = False
    note: str | None = None
    gross_m2: float | None = None
    openings_m2: float | None = None
    net_m2: float | None = None
    length_m: float | None = None
    width_m: float | None = None
    height_m: float | None = None
    area_m2: float | None = None  # the quantity for this label (plan 5.3)
    area_low_m2: float | None = None
    area_high_m2: float | None = None
    length_low_m: float | None = None
    length_high_m: float | None = None
    extra: dict = field(default_factory=dict)


def _num(attributes: dict, key: str, default: float) -> float:
    try:
        return float(attributes.get(key, default))
    except (TypeError, ValueError):
        return default


def opening_union(openings: list[list], plane: PlaneGeometry):
    """The openings (windows, doors, gates) on a plane as one shape in straightened space."""
    shapes = [straighten_polygon(points, plane) for points in openings]
    shapes = [s for s in shapes if not s.is_empty]
    return unary_union(shapes) if shapes else None


def measure_region(
    label: str,
    geometry_type: str,
    points,
    attributes: dict,
    plane: PlaneGeometry,
    openings=None,
    subtract=None,
) -> RegionMeasure:
    """Measure one outline (plan 5.3). `openings` is the plane's opening_union();
    `subtract` is any further shape to cut out (regions layered above, from Phase 6)."""
    result = RegionMeasure(label=label)
    cal = plane.calibration
    if cal is None:
        result.note = "PLANE_NOT_CALIBRATED"
        return result
    if label == "occluder":
        result.note = "NOT_MEASURED"
        return result

    sx, sy = cal.scale_x, cal.scale_y
    band = cal.area_band

    if geometry_type == "polyline":
        pts = apply_homography(plane.h, points)
        coords = np.asarray(LineString(pts).coords)
        dx = np.diff(coords[:, 0]) * sx
        dy = np.diff(coords[:, 1]) * sy
        length = float(np.sqrt(dx * dx + dy * dy).sum())
        height = _num(
            attributes,
            "height_m" if label == "railing" else "fascia_height_m",
            1.0 if label == "railing" else 0.3,
        )
        result.measured = True
        result.length_m = length
        result.length_low_m = length * (1 - cal.uncertainty_x)
        result.length_high_m = length * (1 + cal.uncertainty_x)
        result.height_m = height
        result.area_m2 = length * height
        result.area_low_m2 = result.area_m2 * (1 - band)
        result.area_high_m2 = result.area_m2 * (1 + band)
        return result

    geom = straighten_polygon(points, plane, clip=label != "roof")
    if geom.is_empty:
        result.note = "OUTSIDE_PLANE"
        return result
    gross = float(geom.area) * sx * sy
    minx, miny, maxx, maxy = geom.bounds
    width, height = (maxx - minx) * sx, (maxy - miny) * sy

    cut = geom
    removed = 0.0
    if label in SURFACE_LABELS:
        shapes = [s for s in (openings, subtract) if s is not None and not s.is_empty]
        if shapes:
            cut = geom.difference(unary_union(shapes))
            removed = gross - float(cut.area) * sx * sy
    net = float(cut.area) * sx * sy

    if label in ("wall", "custom_zone"):
        area = net
    elif label in ("parapet", "compound_wall"):
        both = attributes.get("both_sides", label == "compound_wall")
        area = net * (2 if both else 1)
    elif label in OPENING_LABELS:
        area = gross
    elif label == "balcony":
        area = gross + width * _num(attributes, "soffit_depth_m", 0.0)
    elif label == "pillar":
        if attributes.get("shape", "square") == "round":
            area = math.pi * width * height
        else:
            faces = int(_num(attributes, "exposed_faces", 4))
            area = height * width * max(1, min(4, faces))
    else:
        area = net

    result.measured = True
    result.gross_m2, result.openings_m2, result.net_m2 = gross, removed, net
    result.width_m, result.height_m = width, height
    result.area_m2 = area
    result.area_low_m2, result.area_high_m2 = area * (1 - band), area * (1 + band)
    return result


def sum_by_label(measures: list[RegionMeasure]) -> dict[str, dict]:
    """Totals per label: area, length and count, with the low and high ends."""
    totals: dict[str, dict] = {}
    for m in measures:
        if not m.measured:
            continue
        t = totals.setdefault(
            m.label,
            {"count": 0, "area_m2": 0.0, "area_low_m2": 0.0, "area_high_m2": 0.0, "length_m": 0.0},
        )
        t["count"] += 1
        t["area_m2"] += m.area_m2 or 0.0
        t["area_low_m2"] += m.area_low_m2 or 0.0
        t["area_high_m2"] += m.area_high_m2 or 0.0
        t["length_m"] += m.length_m or 0.0
    return totals
