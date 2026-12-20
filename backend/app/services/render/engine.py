"""The renderer (plan P7.2 to P7.7).

Input: the photo, the walls (a homography and a scale each) and the outlined parts with the
look of the material chosen for each. Output: the photo with those parts redesigned.

- Each part's outline becomes a soft mask; openings are cut out of walls.
- The material is drawn on the wall's straightened plane at real size, then warped into the
  photo through the wall's homography, so a tile has the right size and perspective.
- The photo's own light is kept: its broad light (sun and shade) is separated from its fine
  detail (old paint, stains), the broad light is applied to the new surface and the old
  detail is dropped.
- Stone, tile, panel and texture get relief shading from one guessed light direction,
  soft contact shading near the part's edges, and grain matched to the photo.
- Trees, cars and poles in front are put back from the original pixels, last.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

import cv2
import numpy as np

from app.services.measurement import apply_homography
from app.services.render.textures import SurfaceSpec, canvas_size, make_surface

LIGHTS = {"left": (-0.55, -0.55, 0.63), "right": (0.55, -0.55, 0.63)}
FEATHER_PX = 1.0
# How much of the photo's own shading the new surface takes. 1.0 copies every dark patch,
# including windows and ornament nobody outlined, which turns into blotches; a little less
# keeps real shadows (a balcony's, a neighbour's) and calms the rest.
LIGHT_STRENGTH = 0.7
# Paint keeps the photo's own shading: this share from the pixels, the rest from the smooth light.
PAINT_FINE_SHARE = 0.65
PAINT_MIN_RATIO = 0.18  # the darkest shade a painted wall can have, relative to its lit colour
PAINT_MAX_RATIO = 1.3  # highlights on mouldings may be brighter than the flat wall
SURFACE_LABELS = ("wall", "custom_zone", "parapet", "compound_wall", "roof")
OPENING_LABELS = ("window", "door", "gate")
WALL_LABELS = ("wall", "compound_wall")
# Painted first to last: a zone sits on its wall, small parts on top of both.
LABEL_RANK = {
    "wall": 0, "compound_wall": 0, "custom_zone": 1, "parapet": 1, "roof": 1, "balcony": 2,
    "pillar": 2, "roof_edge": 3, "door": 4, "gate": 4, "window": 4, "railing": 5,
}  # fmt: skip


@dataclass
class PlaneData:
    id: str
    h: np.ndarray  # photo -> straightened plane, 3 x 3
    rect_w: float
    rect_h: float
    scale_x: float  # metres per plane pixel
    scale_y: float


@dataclass
class RegionData:
    id: str
    label: str
    geometry_type: str
    points: list[list[float]]
    z_order: int
    attributes: dict
    plane_id: str | None
    spec: SurfaceSpec | None  # None: nothing chosen, the part keeps its look
    treat_as_opening: bool = True
    railing_kind: str | None = None  # glass | metal


@dataclass
class Scene:
    planes: dict[str, PlaneData]
    regions: list[RegionData]


@dataclass
class RenderResult:
    image: np.ndarray  # uint8 BGR
    warnings: list[dict] = field(default_factory=list)
    seconds: float = 0.0
    lightness_corr: dict[str, float] = field(default_factory=dict)
    drawn: int = 0


# ---------------------------------------------------------------- small helpers
def _lab(bgr_f: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(bgr_f, cv2.COLOR_BGR2LAB)


def _bgr(lab: np.ndarray) -> np.ndarray:
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR), 0, 1)


def _fill(points, shape: tuple[int, int], supersample: int = 2) -> np.ndarray:
    """A polygon as a 0..1 float mask. Drawn larger and shrunk, for smooth edges."""
    h, w = shape
    canvas = np.zeros((h * supersample, w * supersample), np.uint8)
    pts = np.round(np.asarray(points, np.float64) * supersample).astype(np.int32)
    if len(pts) >= 3:
        cv2.fillPoly(canvas, [pts], 255)
    small = cv2.resize(canvas, (w, h), interpolation=cv2.INTER_AREA)
    return small.astype(np.float32) / 255.0


def _soft(mask: np.ndarray) -> np.ndarray:
    return np.clip(cv2.GaussianBlur(mask, (0, 0), FEATHER_PX), 0, 1)


def _masked_blur(channel: np.ndarray, mask: np.ndarray, sigma: float) -> np.ndarray:
    num = cv2.GaussianBlur(channel * mask, (0, 0), sigma)
    den = cv2.GaussianBlur(mask, (0, 0), sigma)
    return num / np.maximum(den, 1e-3)


def _edge_distance(mask: np.ndarray) -> np.ndarray:
    padded = np.pad((mask > 0.5).astype(np.uint8), 1, constant_values=1)
    return cv2.distanceTransform(padded, cv2.DIST_L2, 3)[1:-1, 1:-1]


def _broad_light(l_channel: np.ndarray, mask: np.ndarray, diag: float) -> np.ndarray:
    """The photo's sun and shade with fine detail removed (an edge-preserving blur, so the
    crisp edge of a shadow under a balcony stays crisp). The part is filled outside its
    own mask first so nothing bleeds in from windows or neighbours."""
    h, w = l_channel.shape
    base = _masked_blur(l_channel, mask, sigma=0.01 * diag)
    filled = np.where(mask > 0.5, l_channel, base).astype(np.float32)
    small = cv2.resize(filled, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    sigma_space = max(3.0, 0.012 * diag * 0.25)
    for _ in range(3):
        small = cv2.bilateralFilter(small, 9, 10.0, sigma_space)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def _estimate_noise(l_channel: np.ndarray, mask: np.ndarray) -> float:
    high = l_channel - cv2.GaussianBlur(l_channel, (0, 0), 1.5)
    vals = high[mask > 0.9]
    if vals.size < 50:
        return 0.0
    return float(1.4826 * np.median(np.abs(vals - np.median(vals))))


def _minification(h: np.ndarray, width: int, height: int) -> float:
    """The most the wall's plane is squeezed on its way into the photo (plane pixels per
    photo pixel), over the photo's corners and centre. Above 1, the texture is softened
    first so distant tiles don't shimmer."""
    worst = 1.0
    for x, y in ((0, 0), (width, 0), (0, height), (width, height), (width / 2, height / 2)):
        p = apply_homography(h, [(x, y)])[0]
        px = apply_homography(h, [(x + 1, y)])[0] - p
        py = apply_homography(h, [(x, y + 1)])[0] - p
        worst = max(worst, float(np.hypot(*px)), float(np.hypot(*py)))
    return worst


# ---------------------------------------------------------------- one wall's surface in the photo
class _SurfaceCache:
    def __init__(self, shape: tuple[int, int]) -> None:
        self.shape = shape
        self._items: dict[tuple, tuple[np.ndarray, np.ndarray | None]] = {}

    def get(self, plane: PlaneData, spec: SurfaceSpec) -> tuple[np.ndarray, np.ndarray | None]:
        key = (plane.id, tuple(sorted(spec.as_dict().items())))
        if key in self._items:
            return self._items[key]
        h, w = self.shape
        cw, ch, shrink = canvas_size(plane.rect_w, plane.rect_h)
        ppm_x = shrink / plane.scale_x
        ppm_y = shrink / plane.scale_y
        colour, height = make_surface(spec, cw, ch, ppm_x, ppm_y)
        # the canvas may be smaller than the plane when the wall is huge: scale the map to match
        m = plane.h.copy()
        m = np.diag([shrink, shrink, 1.0]) @ m
        squeeze = _minification(m, w, h)
        if squeeze > 1.05:
            sigma = min(6.0, 0.55 * (squeeze - 1.0))
            colour = cv2.GaussianBlur(colour, (0, 0), sigma)
            if height is not None:
                height = cv2.GaussianBlur(height, (0, 0), sigma)
        flags = cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP
        tex = cv2.warpPerspective(colour, m, (w, h), flags=flags, borderMode=cv2.BORDER_REPLICATE)
        hgt = None
        if height is not None:
            hgt = cv2.warpPerspective(
                height, m, (w, h), flags=flags, borderMode=cv2.BORDER_REPLICATE
            )
        self._items[key] = (tex, hgt)
        return tex, hgt


# ---------------------------------------------------------------- drawing a part
def _paint_region(
    out: np.ndarray,
    lab_orig: np.ndarray,
    mask: np.ndarray,
    tex_bgr: np.ndarray,
    height: np.ndarray | None,
    spec: SurfaceSpec,
    light_v: np.ndarray,
    cast: np.ndarray,
    rng: np.random.Generator,
    diag: float,
    lightness_corr: dict[str, float],
    name: str,
) -> None:
    ys, xs = np.nonzero(mask > 0.01)
    if ys.size == 0:
        return
    margin = int(0.06 * diag)
    y0, y1 = max(0, ys.min() - margin), min(mask.shape[0], ys.max() + margin + 1)
    x0, x1 = max(0, xs.min() - margin), min(mask.shape[1], xs.max() + margin + 1)
    sl = (slice(y0, y1), slice(x0, x1))
    m = mask[sl]
    soft = _soft(m)
    inside = m > 0.5
    if not inside.any():
        return
    l_orig = lab_orig[sl][..., 0]

    low = _broad_light(l_orig, m, diag)
    ref = float(np.percentile(low[inside], 90))
    if spec.kind == "flat":
        # Paint is a recolour: every shadow, frame, moulding and plinth band of the photo stays,
        # only the colour changes. Mostly the photo's own pixel lightness, with a little of the
        # smooth broad light so that sensor noise and old grime do not show through.
        outside_filled = np.where(m > 0.5, l_orig, low)  # nothing bleeds in from beyond the part
        fine = cv2.GaussianBlur(outside_filled, (0, 0), 0.7)
        ratio_fine = np.clip(fine / max(ref, 1e-3), PAINT_MIN_RATIO, PAINT_MAX_RATIO)
        ratio_broad = np.clip(low / max(ref, 1e-3), PAINT_MIN_RATIO, 1.08)
        ratio = PAINT_FINE_SHARE * ratio_fine + (1.0 - PAINT_FINE_SHARE) * ratio_broad
    else:
        # shade darkens, the brightest wall keeps its colour; a little less than the photo's full
        # shading, because unoutlined windows and ornament would otherwise turn into dark blotches
        ratio = np.clip(low / max(ref, 1e-3), 0.35, 1.08)
        ratio = 1.0 - LIGHT_STRENGTH * (1.0 - ratio)

    tex_lab = _lab(tex_bgr[sl])
    tex_lab[..., 1:] += cast  # the new colour is lit by the same light as the photo
    new_l = tex_lab[..., 0] * ratio

    if spec.relief > 0 and height is not None:
        hmap = height[sl]
        gx = cv2.Sobel(hmap, cv2.CV_32F, 1, 0, ksize=3)
        gy = cv2.Sobel(hmap, cv2.CV_32F, 0, 1, ksize=3)
        n = np.stack([-gx * 1.2, -gy * 1.2, np.ones_like(gx)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        shade = n @ light_v / float(light_v[2])  # 1.0 on a flat surface
        new_l *= np.clip(1.0 + 0.9 * spec.relief * (shade - 1.0), 0.6, 1.25)
    if spec.relief > 0:
        d = _edge_distance(m)
        new_l *= 1.0 - 0.16 * np.exp(-d / (0.006 * diag))  # contact shading near the edge
        sigma_noise = _estimate_noise(l_orig, m)
        if sigma_noise > 0:  # grain like the photo's own
            new_l += rng.normal(0, 0.8 * sigma_noise, new_l.shape).astype(np.float32)

    tex_lab[..., 0] = np.clip(new_l, 0, 100)
    new_bgr = _bgr(tex_lab)
    region_out = out[sl]
    out[sl] = region_out * (1.0 - soft[..., None]) + new_bgr * soft[..., None]

    out_l = _lab(out[sl].astype(np.float32))[..., 0]
    sigma = 0.01 * diag
    a = cv2.GaussianBlur(l_orig, (0, 0), sigma)[inside]
    b = cv2.GaussianBlur(out_l, (0, 0), sigma)[inside]
    if a.size > 10 and a.std() > 1e-3 and b.std() > 1e-3:
        lightness_corr[name] = float(np.corrcoef(a, b)[0, 1])


def _railing_band(
    points, plane: PlaneData, height_m: float
) -> tuple[np.ndarray, np.ndarray] | None:
    """The photo-space polygon of a railing (its line, raised by its height on the wall's plane)
    and its line in plane space."""
    if len(points) < 2:
        return None
    inv = np.linalg.inv(plane.h)
    line = apply_homography(plane.h, points)
    up = height_m / plane.scale_y
    top = line + np.array([0.0, -up])
    ring = np.vstack([line, top[::-1]])
    return apply_homography(inv, ring), line


def _draw_railing(
    out: np.ndarray, region: RegionData, plane: PlaneData, colour_bgr: np.ndarray, sky: np.ndarray
) -> bool:
    height_m = float((region.attributes or {}).get("height_m", 1.0))
    band = _railing_band(region.points, plane, height_m)
    if band is None:
        return False
    ring, line = band
    h, w = out.shape[:2]
    n = len(line)
    if region.railing_kind == "glass":
        mask = _fill(ring, (h, w))
        tint = 0.16
        soft = _soft(mask)
        out[:] = out * (1 - tint * soft[..., None]) + sky * (tint * soft[..., None])
        edge = np.round(ring[:n] * 1).astype(np.int32)
        cv2.polylines(out, [edge.reshape(-1, 1, 2)], False, (0.85, 0.85, 0.85), 1, cv2.LINE_AA)
        top = np.round(ring[n:]).astype(np.int32)
        cv2.polylines(out, [top.reshape(-1, 1, 2)], False, (0.8, 0.8, 0.8), 2, cv2.LINE_AA)
        return True

    # metal: a top rail, a base rail and uprights every 12 cm along the line
    inv = np.linalg.inv(plane.h)
    up = height_m / plane.scale_y
    seg = np.hypot(*np.diff(line, axis=0).T)
    along = np.concatenate([[0.0], np.cumsum(seg)])
    total_px = float(along[-1])
    if total_px <= 0:
        return False
    spacing_px = 0.12 / plane.scale_x
    count = max(2, int(total_px / spacing_px) + 1)
    thickness = max(1, int(round(0.014 / plane.scale_x * _px_scale(inv, line))))
    colour = tuple(float(c) for c in colour_bgr)
    for s in np.linspace(0, total_px, count):
        i = int(np.clip(np.searchsorted(along, s) - 1, 0, n - 2))
        t = (s - along[i]) / max(seg[i], 1e-6)
        base = line[i] * (1 - t) + line[i + 1] * t
        pair = apply_homography(inv, [base, base + np.array([0.0, -up])])
        cv2.line(out, tuple(np.round(pair[0]).astype(int)), tuple(np.round(pair[1]).astype(int)),
                 colour, thickness, cv2.LINE_AA)  # fmt: skip
    for offset, scale in ((0.0, 2), (-up, 2)):
        rail = apply_homography(inv, line + np.array([0.0, offset]))
        cv2.polylines(out, [np.round(rail).astype(np.int32).reshape(-1, 1, 2)], False, colour,
                      thickness * scale, cv2.LINE_AA)  # fmt: skip
    return True


def _px_scale(inv: np.ndarray, line: np.ndarray) -> float:
    """Photo pixels per plane pixel near the middle of a line."""
    mid = line[len(line) // 2]
    p = apply_homography(inv, [mid, mid + np.array([1.0, 0.0])])
    return float(np.hypot(*(p[1] - p[0])))


# ---------------------------------------------------------------- the render
def render_scene(
    photo_bgr: np.ndarray, scene: Scene, light: str = "left", seed: int = 0
) -> RenderResult:
    t0 = time.perf_counter()
    h, w = photo_bgr.shape[:2]
    result = RenderResult(image=photo_bgr)
    orig = photo_bgr.astype(np.float32) / 255.0
    out = orig.copy()
    diag = float(np.hypot(h, w))
    rng = np.random.default_rng(seed)
    light_v = np.array(LIGHTS.get(light, LIGHTS["left"]), np.float32)
    light_v /= np.linalg.norm(light_v)
    lab_orig = _lab(orig)
    cast = np.array([lab_orig[..., 1].mean(), lab_orig[..., 2].mean()], np.float32) * 0.3
    sky = np.array([0.9, 0.85, 0.78], np.float32) * float(np.clip(orig.mean() * 1.6, 0.5, 1.0))
    cache = _SurfaceCache((h, w))

    openings_by_plane: dict[str | None, np.ndarray] = {}
    occluder = np.zeros((h, w), np.float32)
    # Anything else outlined inside a wall is left out of the wall's paint: a balcony or roof set
    # to "no material" stays as photographed, and one with a material is painted on top by itself.
    other_parts = np.zeros((h, w), np.float32)
    for r in scene.regions:
        if r.label == "occluder" and r.geometry_type == "polygon":
            occluder = np.maximum(occluder, _fill(r.points, (h, w)))
        elif (
            r.geometry_type == "polygon"
            and r.label not in WALL_LABELS
            and r.label not in OPENING_LABELS
        ):
            other_parts = np.maximum(other_parts, _fill(r.points, (h, w)))
        elif r.label in OPENING_LABELS and r.treat_as_opening and r.geometry_type == "polygon":
            cur = openings_by_plane.get(r.plane_id)
            fill = _fill(r.points, (h, w))
            openings_by_plane[r.plane_id] = fill if cur is None else np.maximum(cur, fill)

    ordered = sorted(
        (r for r in scene.regions if r.spec is not None or r.railing_kind),
        key=lambda r: (LABEL_RANK.get(r.label, 3), r.z_order),
    )
    for region in ordered:
        plane = scene.planes.get(region.plane_id) if region.plane_id else None
        if plane is None or not plane.scale_x or not plane.scale_y:
            result.warnings.append({"code": "REGION_NOT_RENDERED", "region_id": region.id})
            continue
        if region.geometry_type == "polyline":
            if region.railing_kind and region.spec is not None:
                colour = np.array(region.spec.colour[::-1], np.float32) / 255.0
                if _draw_railing(out, region, plane, colour, sky):
                    result.drawn += 1
            continue
        assert region.spec is not None
        mask = _fill(region.points, (h, w))
        if region.label in SURFACE_LABELS:
            openings = openings_by_plane.get(region.plane_id)
            if openings is not None:
                mask = np.clip(mask - openings, 0, 1)
            if region.label in WALL_LABELS and other_parts.any():
                mask = np.clip(mask - other_parts, 0, 1)
        tex, height = cache.get(plane, region.spec)
        _paint_region(
            out, lab_orig, mask, tex, height, region.spec, light_v, cast, rng, diag,
            result.lightness_corr, f"{region.label}:{region.id[:8]}",
        )  # fmt: skip
        result.drawn += 1

    if occluder.any():  # trees, cars and poles stay in front
        keep = _soft(occluder)[..., None]
        out = out * (1.0 - keep) + orig * keep

    result.image = np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)
    # outside every drawn part the picture is the original, bit for bit
    untouched = np.abs(out - orig).max(axis=-1) == 0
    result.image[untouched] = photo_bgr[untouched]
    result.seconds = time.perf_counter() - t0
    return result
