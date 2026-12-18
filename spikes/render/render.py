"""Phase 0 render spike (P0.6): Level 1 and Level 2 code render.

Throwaway spike, not product code. The product version is
backend/app/services/preview_renderer.py (Phase 7). It works on a rectified
(straight-on) wall, so it tests masks, texture, lighting and relief but not
perspective; perspective is the homography already tested in spikes/measure.

Level 1: mask + real-size texture + the photo's shadows kept (lighting transfer).
Level 2: Level 1 + relief shading from a height map lit by a guessed light,
         soft contact shading near region edges, and photo-matched grain.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np


@dataclass
class Material:
    name: str
    texture_bgr: np.ndarray  # float32 0..1, H x W x 3, already at the photo's pixel scale
    height: np.ndarray | None = None  # float32 0..1, H x W (joints low, face high)


@dataclass
class Region:
    mask: np.ndarray  # bool H x W
    material: Material


@dataclass
class RenderStats:
    seconds: float = 0.0
    lightness_corr: dict[str, float] = field(default_factory=dict)
    outside_unchanged: float = 1.0  # share of pixels with zero mask that are bit-identical


# ---------------------------------------------------------------- textures
def _rng(seed: int) -> np.random.Generator:
    return np.random.default_rng(seed)


def paint_material(name: str, bgr: tuple[int, int, int], shape: tuple[int, int], seed=0) -> Material:
    h, w = shape
    base = np.empty((h, w, 3), np.float32)
    base[:] = np.array(bgr, np.float32) / 255.0
    grain = _rng(seed).normal(0, 0.006, (h, w, 1)).astype(np.float32)
    return Material(name, np.clip(base + grain, 0, 1))


def tile_material(
    name: str,
    shape: tuple[int, int],
    px_per_m: float,
    tile_w_m: float,
    tile_h_m: float,
    grout_m: float,
    base_bgr: tuple[int, int, int],
    grout_bgr: tuple[int, int, int] = (150, 150, 150),
    brick_offset: bool = False,
    variance: float = 0.06,
    seed: int = 0,
) -> Material:
    """Procedural tile/brick pattern at real size (no downloaded assets, no licence)."""
    h, w = shape
    rng = _rng(seed)
    tw, th = tile_w_m * px_per_m, tile_h_m * px_per_m
    g = max(1.0, grout_m * px_per_m)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    row = np.floor(yy / th)
    xoff = (row % 2) * (tw / 2) if brick_offset else 0.0
    col = np.floor((xx + xoff) / tw)
    fx = (xx + xoff) - col * tw
    fy = yy - row * th
    in_grout = (fx < g) | (fy < g)
    n_rows, n_cols = int(h / th) + 2, int(w / tw) + 3
    tile_var = rng.normal(0, variance, (n_rows, n_cols)).astype(np.float32)
    var = tile_var[np.clip(row.astype(int), 0, n_rows - 1), np.clip(col.astype(int) + 1, 0, n_cols - 1)]
    base = np.array(base_bgr, np.float32) / 255.0
    tex = np.empty((h, w, 3), np.float32)
    tex[:] = base
    tex *= (1.0 + var)[..., None]
    tex += rng.normal(0, 0.012, (h, w, 1)).astype(np.float32)
    tex[in_grout] = np.array(grout_bgr, np.float32) / 255.0
    height = np.where(in_grout, 0.0, 1.0).astype(np.float32)
    height = cv2.GaussianBlur(height, (0, 0), 0.8)
    return Material(name, np.clip(tex, 0, 1), height)


# ---------------------------------------------------------------- helpers
def _lab(bgr_f: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(bgr_f, cv2.COLOR_BGR2LAB)


def _bgr(lab: np.ndarray) -> np.ndarray:
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2BGR), 0, 1)


def _masked_blur(channel: np.ndarray, mask: np.ndarray, sigma: float) -> np.ndarray:
    num = cv2.GaussianBlur(channel * mask, (0, 0), sigma)
    den = cv2.GaussianBlur(mask, (0, 0), sigma)
    return num / np.maximum(den, 1e-3)


def _soft_mask(mask: np.ndarray, feather_px: float = 1.0) -> np.ndarray:
    return np.clip(cv2.GaussianBlur(mask.astype(np.float32), (0, 0), feather_px), 0, 1)


def _edge_distance(mask: np.ndarray) -> np.ndarray:
    """Distance (px) from each masked pixel to the region's edge; the image border is not an edge."""
    padded = np.pad(mask.astype(np.uint8), 1, constant_values=1)
    dist = cv2.distanceTransform(padded, cv2.DIST_L2, 3)
    return dist[1:-1, 1:-1]


def _broad_light(l_channel: np.ndarray, mask: np.ndarray, diag: float) -> np.ndarray:
    """The photo's broad light (shadows, sun and shade) with fine detail removed.

    An edge-preserving blur, so the crisp edge of a shadow (for example under a
    balcony) stays crisp instead of turning into a smudge. The region is filled
    outside its mask first so nothing bleeds in from windows or neighbours.
    """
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
    vals = high[mask]
    if vals.size < 50:
        return 0.0
    return float(1.4826 * np.median(np.abs(vals - np.median(vals))))


# ---------------------------------------------------------------- render
def render(
    image_bgr: np.ndarray,
    regions: list[Region],
    level: int = 1,
    light: tuple[float, float, float] = (-0.55, -0.55, 0.63),
    seed: int = 0,
    stats: RenderStats | None = None,
) -> np.ndarray:
    """Return the redesigned image (uint8 BGR). `level` is 1 or 2."""
    import time

    t0 = time.perf_counter()
    h, w = image_bgr.shape[:2]
    orig_f = image_bgr.astype(np.float32) / 255.0
    out = orig_f.copy()
    diag = float(np.hypot(h, w))
    rng = _rng(seed)
    light_v = np.array(light, np.float32)
    light_v /= np.linalg.norm(light_v)

    lab_orig = _lab(orig_f)
    for region in regions:
        mask = region.mask
        if not mask.any():
            continue
        soft = _soft_mask(mask)
        l_orig = lab_orig[..., 0]

        # lighting transfer: keep the photo's broad light (shadows), drop its fine detail
        low = _broad_light(l_orig, mask.astype(np.float32), diag)
        # the brightest part of the wall keeps the material's own colour; shade darkens it
        ref = float(np.percentile(low[mask], 90))
        ratio = np.clip(low / max(ref, 1e-3), 0.35, 1.08)

        tex_lab = _lab(region.material.texture_bgr)
        new_l = tex_lab[..., 0] * ratio

        if level >= 2:
            height = region.material.height
            if height is not None:
                gx = cv2.Sobel(height, cv2.CV_32F, 1, 0, ksize=3)
                gy = cv2.Sobel(height, cv2.CV_32F, 0, 1, ksize=3)
                nz = np.ones_like(gx)
                n = np.stack([-gx * 1.2, -gy * 1.2, nz], -1)
                n /= np.linalg.norm(n, axis=-1, keepdims=True)
                shade = n @ light_v / float(light_v[2])  # 1.0 for a flat surface
                new_l *= np.clip(1.0 + 0.9 * (shade - 1.0), 0.6, 1.25)
            # soft contact shading near region edges and recesses
            d = _edge_distance(mask)
            new_l *= 1.0 - 0.16 * np.exp(-d / (0.006 * diag))
            # grain matched to the photo
            sigma_noise = _estimate_noise(l_orig, mask)
            if sigma_noise > 0:
                new_l += rng.normal(0, 0.8 * sigma_noise, new_l.shape).astype(np.float32)

        new_lab = tex_lab.copy()
        new_lab[..., 0] = np.clip(new_l, 0, 100)
        new_bgr = _bgr(new_lab)
        out = out * (1.0 - soft[..., None]) + new_bgr * soft[..., None]

        if stats is not None:
            # correlation of the broad light only, so joints and grain don't count against it
            out_l = _lab(out.astype(np.float32))[..., 0]
            sigma = 0.01 * diag
            a = cv2.GaussianBlur(l_orig, (0, 0), sigma)[mask]
            b = cv2.GaussianBlur(out_l, (0, 0), sigma)[mask]
            stats.lightness_corr[region.material.name] = float(np.corrcoef(a, b)[0, 1])

    result = np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8)
    union = np.zeros((h, w), bool)
    for region in regions:
        union |= _soft_mask(region.mask) > 0
    if stats is not None:
        outside = ~union
        stats.outside_unchanged = (
            float(np.all(result[outside] == image_bgr[outside], axis=-1).mean()) if outside.any() else 1.0
        )
        stats.seconds = time.perf_counter() - t0
    return result
