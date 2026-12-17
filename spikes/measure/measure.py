"""Phase 0 measurement spike (P0.4).

Pure geometry for plan §5.4:
  1. straighten a wall plane from 4 corners (homography to a rectangle)
  2. calibrate the plane with methods A, B-measured, B-default and C
  3. compute region areas (net of openings / higher layers), lengths and bands

Coordinates:
  - image points are pixel (x, y), y down
  - straightened points are in rectangle space (0..W, 0..H), y down
  - all real measurements are in metres

This file is a throwaway spike. The product implementation lives in
backend/app/services/measurement.py (Phase 5).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence

import cv2
import numpy as np
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union
from shapely.validation import make_valid

# Per-axis calibration uncertainty (plan §5.4 table).
UNCERTAINTY_A = 0.03
UNCERTAINTY_B_MEASURED = 0.05
UNCERTAINTY_B_DEFAULT = 0.10
UNCERTAINTY_C = 0.15

# Oblique-plane guard for method C (plan §5.4).
OBLIQUE_RATIO_LIMIT = 0.7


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
    scale_x: float  # metres per straightened pixel
    scale_y: float
    uncertainty_x: float  # relative, e.g. 0.05 = 5%
    uncertainty_y: float

    @property
    def area_band(self) -> float:
        """Relative half-width of the area uncertainty band (§5.4 step 7)."""
        return self.uncertainty_x + self.uncertainty_y


def _edge_length(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.linalg.norm(a - b))


def opposite_edge_ratios(corners: np.ndarray) -> tuple[float, float]:
    """Ratio of shorter to longer edge for each opposite pair.

    ``corners`` are clockwise from top-left: TL, TR, BR, BL.
    """
    pts = np.asarray(corners, dtype=np.float64).reshape(4, 2)
    tl, tr, br, bl = (pts[i] for i in range(4))
    top, bottom = _edge_length(tl, tr), _edge_length(bl, br)
    left, right = _edge_length(tl, bl), _edge_length(tr, br)
    ratio_h = min(top, bottom) / max(top, bottom) if max(top, bottom) else 0.0
    ratio_v = min(left, right) / max(left, right) if max(left, right) else 0.0
    return ratio_h, ratio_v


def is_oblique(corners: np.ndarray) -> bool:
    """True when method C must not be used (§5.4: ratio < 0.7)."""
    ratio_h, ratio_v = opposite_edge_ratios(corners)
    return min(ratio_h, ratio_v) < OBLIQUE_RATIO_LIMIT


def straighten_homography(
    corners: Sequence[Sequence[float]],
) -> tuple[np.ndarray, float, float]:
    """Return (H, rect_w, rect_h).

    The target rectangle's size uses the mean length of each pair of opposite
    image edges (§5.4 step 1). ``H`` maps image pixels to rectangle space.
    """
    pts = np.asarray(corners, dtype=np.float64).reshape(4, 2)
    tl, tr, br, bl = (pts[i] for i in range(4))
    rect_w = (_edge_length(tl, tr) + _edge_length(bl, br)) / 2.0
    rect_h = (_edge_length(tl, bl) + _edge_length(tr, br)) / 2.0
    dst = np.array(
        [[0.0, 0.0], [rect_w, 0.0], [rect_w, rect_h], [0.0, rect_h]],
        dtype=np.float32,
    )
    h = cv2.getPerspectiveTransform(pts.astype(np.float32), dst)
    return h, rect_w, rect_h


def _transform_points(points: Sequence[Sequence[float]], h: np.ndarray) -> np.ndarray:
    arr = np.asarray(points, dtype=np.float64).reshape(-1, 1, 2)
    out = cv2.perspectiveTransform(arr, h)
    return out.reshape(-1, 2)


def _reference_span(ref: Reference, h: np.ndarray) -> float:
    p1, p2 = _transform_points([ref.p1, ref.p2], h)
    if ref.axis == "horizontal":
        return abs(float(p2[0] - p1[0]))
    if ref.axis == "vertical":
        return abs(float(p2[1] - p1[1]))
    raise ValueError(f"unknown reference axis: {ref.axis!r}")


def calibrate_method_a(
    corners: Sequence[Sequence[float]], width_m: float, height_m: float
) -> Calibration:
    """Method A: the user types the plane's real width and height."""
    h, rect_w, rect_h = straighten_homography(corners)
    return Calibration(
        method="A",
        scale_x=width_m / rect_w,
        scale_y=height_m / rect_h,
        uncertainty_x=UNCERTAINTY_A,
        uncertainty_y=UNCERTAINTY_A,
    )


def calibrate_method_b(
    corners: Sequence[Sequence[float]],
    references: Iterable[Reference],
    method: str = "B-measured",
) -> Calibration:
    """Method B: one horizontal and one vertical reference length.

    ``method`` is a label ("B-measured" or "B-default") that sets uncertainty.
    """
    h, _, _ = straighten_homography(corners)
    refs = list(references)
    horizontal = [r for r in refs if r.axis == "horizontal"]
    vertical = [r for r in refs if r.axis == "vertical"]
    if not horizontal or not vertical:
        raise ValueError("method B needs one horizontal and one vertical reference")
    sx = float(np.mean([r.length_m / _reference_span(r, h) for r in horizontal]))
    sy = float(np.mean([r.length_m / _reference_span(r, h) for r in vertical]))
    unc = UNCERTAINTY_B_DEFAULT if method == "B-default" else UNCERTAINTY_B_MEASURED
    return Calibration(
        method=method, scale_x=sx, scale_y=sy, uncertainty_x=unc, uncertainty_y=unc
    )


def calibrate_method_c(
    corners: Sequence[Sequence[float]], reference: Reference
) -> Calibration:
    """Method C: one reference, one uniform scale for both axes.

    Refused on oblique planes (§5.4); the caller must check ``is_oblique``.
    """
    if is_oblique(corners):
        raise ValueError("method C is not allowed on an oblique plane")
    h, _, _ = straighten_homography(corners)
    span = _reference_span(reference, h)
    scale = reference.length_m / span
    return Calibration(
        method="C",
        scale_x=scale,
        scale_y=scale,
        uncertainty_x=UNCERTAINTY_C,
        uncertainty_y=UNCERTAINTY_C,
    )


def _straightened_polygon(
    points: Sequence[Sequence[float]], h: np.ndarray, rect_w: float, rect_h: float
) -> Polygon:
    pts = _transform_points(points, h)
    geom = make_valid(Polygon(pts))
    return geom.intersection(box(0.0, 0.0, rect_w, rect_h))


def region_area(
    corners: Sequence[Sequence[float]],
    points: Sequence[Sequence[float]],
    calibration: Calibration,
) -> float:
    """Gross area of a region in m², clipped to its plane rectangle."""
    h, rect_w, rect_h = straighten_homography(corners)
    geom = _straightened_polygon(points, h, rect_w, rect_h)
    return float(geom.area) * calibration.scale_x * calibration.scale_y


def net_area(
    corners: Sequence[Sequence[float]],
    points: Sequence[Sequence[float]],
    calibration: Calibration,
    subtracted: Iterable[Sequence[Sequence[float]]] = (),
) -> float:
    """Net area in m² after subtracting openings and higher layers (§5.4 step 4)."""
    h, rect_w, rect_h = straighten_homography(corners)
    base = _straightened_polygon(points, h, rect_w, rect_h)
    cuts = [_straightened_polygon(p, h, rect_w, rect_h) for p in subtracted]
    if cuts:
        base = base.difference(unary_union(cuts))
    return float(base.area) * calibration.scale_x * calibration.scale_y


def polyline_length(
    corners: Sequence[Sequence[float]],
    points: Sequence[Sequence[float]],
    calibration: Calibration,
) -> float:
    """Real length (m) of a polyline drawn on the plane."""
    h, _, _ = straighten_homography(corners)
    pts = _transform_points(points, h)
    line = LineString(pts)
    coords = np.asarray(line.coords)
    dx = np.diff(coords[:, 0]) * calibration.scale_x
    dy = np.diff(coords[:, 1]) * calibration.scale_y
    return float(np.sqrt(dx * dx + dy * dy).sum())


def uncertainty_band(
    value: float, calibration: Calibration, *, length: bool = False
) -> tuple[float, float]:
    """(low, high) band for an area (or a horizontal length)."""
    band = calibration.uncertainty_x + calibration.uncertainty_y
    if length:
        band = calibration.uncertainty_x
    return value * (1.0 - band), value * (1.0 + band)
