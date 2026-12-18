"""Synthetic photos for tests: a sharp checkerboard with noise stands in for a house."""

from __future__ import annotations

import io

import numpy as np
from PIL import Image, ImageFilter


def _pattern(width: int, height: int, low: int, high: int, bright_every: int, seed: int):
    rng = np.random.default_rng(seed)
    cell = 12
    cols, rows = width // cell + 1, height // cell + 1
    index = np.arange(rows)[:, None] * 31 + np.arange(cols)[None, :] * 17
    bright = (index % bright_every) == 0
    tile = np.where(bright, high, low).astype(np.float32)
    big = np.kron(tile, np.ones((cell, cell), np.float32))[:height, :width]
    big += rng.normal(0, 3, big.shape)
    return np.clip(big, 0, 255).astype(np.uint8)


def make_photo(
    width: int = 1200,
    height: int = 900,
    kind: str = "sharp",
    seed: int = 1,
) -> Image.Image:
    """kind: sharp | blurry | dark | bright. Different seeds give different pictures."""
    if kind == "dark":
        gray = _pattern(width, height, low=8, high=150, bright_every=7, seed=seed)
    elif kind == "bright":
        gray = _pattern(width, height, low=245, high=100, bright_every=7, seed=seed)
    else:
        gray = _pattern(width, height, low=70, high=190, bright_every=2, seed=seed)
    img = Image.fromarray(gray, "L").convert("RGB")
    if kind == "blurry":
        img = img.filter(ImageFilter.GaussianBlur(14))
    return img


def to_bytes(img: Image.Image, fmt: str = "JPEG", **save_args) -> bytes:
    buffer = io.BytesIO()
    img.save(buffer, format=fmt, **save_args)
    return buffer.getvalue()


def make_jpeg(width: int = 1200, height: int = 900, kind: str = "sharp", seed: int = 1) -> bytes:
    return to_bytes(make_photo(width, height, kind, seed), "JPEG", quality=92)


def exif_with(orientation: int | None = None, gps: bool = False, focal_35mm: int | None = None):
    exif = Image.Exif()
    if orientation is not None:
        exif[0x0112] = orientation
    if focal_35mm is not None:
        exif[0x8769] = {0xA405: focal_35mm}
    if gps:
        exif[0x8825] = {1: "N", 2: (12.0, 58.0, 0.0), 3: "E", 4: (77.0, 35.0, 0.0)}
    return exif
