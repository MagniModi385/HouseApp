"""Procedural surfaces at real size (plan P7.3, P7.8).

Each surface is drawn in a wall's straightened plane, where one pixel is `1 / ppm` metres, so
a 600 x 300 mm tile is 600 x 300 mm on the wall whatever the photo's perspective. The caller
then warps it back into the photo. Everything is generated from numbers (no downloaded
assets, so no licences); the random parts are seeded so the same inputs give the same image.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import cv2
import numpy as np

MAX_CANVAS_PX = 6_000_000


@dataclass(frozen=True)
class SurfaceSpec:
    """What a material looks like. Plain data, so it can go into the render's input hash."""

    kind: str  # flat | grain | tiles | stone | panel
    colour: tuple[int, int, int]  # RGB 0..255
    piece_w_m: float = 0.0
    piece_h_m: float = 0.0
    joint_m: float = 0.0
    offset: bool = False  # brick bond: every other row shifted by half a piece
    grain_m: float = 0.0  # size of the grain of a texture finish
    relief: float = 0.0  # how strongly the surface is shaped (0 = flat paint)
    streaks: bool = False  # wood-like grain along the length of a plank
    seed: int = 0

    def as_dict(self) -> dict:
        return asdict(self)


def _hex_to_rgb(value: str | None, fallback: tuple[int, int, int]) -> tuple[int, int, int]:
    if value and len(value) == 7 and value.startswith("#"):
        try:
            return int(value[1:3], 16), int(value[3:5], 16), int(value[5:7], 16)
        except ValueError:
            pass
    return fallback


def spec_for(
    *,
    category: str,
    texture_key: str | None,
    swatch_hex: str | None,
    options: dict,
    piece_w_m: float | None,
    piece_h_m: float | None,
    tile_sizes: list[dict],
    texture_size_m: float | None,
    sheet_area_m2: float | None,
    slug: str,
) -> SurfaceSpec | None:
    """How a catalogue material is drawn, from its fields and the user's choices."""
    colour = _hex_to_rgb(options.get("colour_hex") or swatch_hex, (200, 200, 200))
    seed = int.from_bytes(slug.encode()[:4].ljust(4, b"\0"), "little") % 100000
    key = texture_key or ""

    if category == "paint":
        return SurfaceSpec("flat", colour, seed=seed)
    if category == "texture":
        grain = 0.012 if "sand" in key else 0.03
        return SurfaceSpec(
            "grain", colour, grain_m=grain, relief=0.5 if "rough" in key else 0.25, seed=seed
        )
    if category == "stone_cladding":
        if "slate" in key:
            return SurfaceSpec("stone", colour, 0.6, 0.2, 0.004, relief=0.9, seed=seed)
        return SurfaceSpec("stone", colour, 0.3, 0.12, 0.01, relief=0.7, seed=seed)
    if category == "tiles":
        w, h = piece_w_m or 0.3, piece_h_m or 0.6
        chosen = options.get("tile_size")
        for t in tile_sizes:
            if t.get("key") == chosen:
                w, h = float(t["piece_w_m"]), float(t["piece_h_m"])
        brick = "brick" in key or options.get("pattern") == "brick"
        return SurfaceSpec(
            "tiles", colour, w, h, 0.008 if brick else 0.003, offset=brick, relief=0.6, seed=seed
        )
    if category == "panels":
        if "wood" in key:
            return SurfaceSpec(
                "panel", colour, 0.2, 2.9, 0.003, relief=0.4, streaks=True, seed=seed
            )
        w = 1.22 if (sheet_area_m2 or 2.98) > 1.5 else 0.6
        return SurfaceSpec("panel", colour, w, 2.44, 0.008, relief=0.3, seed=seed)
    return None


def _noise(shape: tuple[int, int], cell_px: float, rng: np.random.Generator) -> np.ndarray:
    """Smooth noise in 0..1 whose features are about `cell_px` wide."""
    h, w = shape
    cell = max(1.0, cell_px)
    small = rng.random((max(2, int(h / cell) + 2), max(2, int(w / cell) + 2))).astype(np.float32)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)


def canvas_size(rect_w: float, rect_h: float) -> tuple[int, int, float]:
    """The texture canvas for a wall (width, height, shrink). Very large walls are shrunk."""
    w, h = max(8, int(round(rect_w))), max(8, int(round(rect_h)))
    shrink = 1.0
    if w * h > MAX_CANVAS_PX:
        shrink = (MAX_CANVAS_PX / (w * h)) ** 0.5
        w, h = max(8, int(w * shrink)), max(8, int(h * shrink))
    return w, h, shrink


def make_surface(
    spec: SurfaceSpec, w: int, h: int, ppm_x: float, ppm_y: float
) -> tuple[np.ndarray, np.ndarray | None]:
    """(colour BGR float32 0..1, height float32 0..1 or None) on a w x h canvas.

    `ppm_x`, `ppm_y` are canvas pixels per metre along each axis (they differ a little when the
    wall's scale was set from a door of default size).
    """
    rng = np.random.default_rng(spec.seed)
    base = np.array(spec.colour[::-1], np.float32) / 255.0  # BGR

    if spec.kind == "flat":
        tex = np.empty((h, w, 3), np.float32)
        tex[:] = base
        tex += rng.normal(0, 0.005, (h, w, 1)).astype(np.float32)
        return np.clip(tex, 0, 1), None

    if spec.kind == "grain":
        cell = max(1.5, spec.grain_m * ppm_x)
        n = _noise((h, w), cell, rng)
        fine = rng.normal(0, 0.02, (h, w, 1)).astype(np.float32)
        tex = base * (1.0 + 0.22 * (n - 0.5))[..., None] + fine
        return np.clip(tex, 0, 1), n.astype(np.float32)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    pw, ph = max(2.0, spec.piece_w_m * ppm_x), max(2.0, spec.piece_h_m * ppm_y)
    jx, jy = max(1.0, spec.joint_m * ppm_x), max(1.0, spec.joint_m * ppm_y)

    if spec.kind == "tiles" or spec.kind == "panel":
        row = np.floor(yy / ph)
        xoff = (row % 2) * (pw / 2) if spec.offset else 0.0
        col = np.floor((xx + xoff) / pw)
        fx = (xx + xoff) - col * pw
        fy = yy - row * ph
        joint = (fx < jx) | (fy < jy)
        n_rows, n_cols = int(h / ph) + 2, int(w / pw) + 3
        spread = 0.055 if spec.kind == "tiles" else 0.02
        tone = rng.normal(0, spread, (n_rows, n_cols)).astype(np.float32)
        tile_tone = tone[
            np.clip(row.astype(int), 0, n_rows - 1), np.clip(col.astype(int) + 1, 0, n_cols - 1)
        ]
        tex = np.empty((h, w, 3), np.float32)
        tex[:] = base
        tex *= (1.0 + tile_tone)[..., None]
        if spec.streaks:  # long wood-like streaks along each plank
            streak = cv2.resize(
                rng.random((max(2, h // 40), w)).astype(np.float32),
                (w, h),
                interpolation=cv2.INTER_CUBIC,
            )
            tex *= (1.0 + 0.16 * (streak - 0.5))[..., None]
        tex += rng.normal(0, 0.01, (h, w, 1)).astype(np.float32)
        joint_colour = (
            np.array([0.35, 0.35, 0.35], np.float32)
            if spec.kind == "panel"
            else np.array([0.58, 0.58, 0.58], np.float32)
        )
        tex[joint] = joint_colour
        height = np.where(joint, 0.0, 1.0).astype(np.float32)
        return np.clip(tex, 0, 1), cv2.GaussianBlur(height, (0, 0), 0.8)

    if spec.kind == "stone":
        tex = np.empty((h, w, 3), np.float32)
        tex[:] = base * 0.55  # the joints show through where no block is drawn
        height = np.zeros((h, w), np.float32)
        y = 0.0
        while y < h:
            row_h = ph * float(rng.uniform(0.7, 1.35))
            x = -float(rng.uniform(0, pw))
            y0, y1 = int(y), int(min(h, y + row_h))
            while x < w:
                block_w = pw * float(rng.uniform(0.6, 1.5))
                x0, x1 = int(max(0, x)), int(min(w, x + block_w))
                top, bottom = int(y0 + jy), y1
                left, right = int(x0 + jx), x1
                if x1 > x0 and y1 > y0 and bottom > top and right > left:
                    tone = 1.0 + float(rng.normal(0, 0.11))
                    tex[top:bottom, left:right] = base * tone
                    height[top:bottom, left:right] = 0.75 + float(rng.uniform(0, 0.25))
                x += block_w
            y += row_h
        speck = _noise((h, w), max(2.0, 0.02 * ppm_x), rng)
        tex *= (1.0 + 0.2 * (speck - 0.5))[..., None]
        tex += rng.normal(0, 0.012, (h, w, 1)).astype(np.float32)
        height = cv2.GaussianBlur(height, (0, 0), 1.2) + 0.08 * speck
        return np.clip(tex, 0, 1), np.clip(height, 0, 1).astype(np.float32)

    raise ValueError(f"unknown surface kind {spec.kind}")
