"""Stage 1 of the photo checks (plan section 6): local, synchronous, no AI.

`process_upload` validates one uploaded file and builds the three stored copies. Every
stored copy is a fresh JPEG made from the decoded pixels, so no metadata (GPS included)
survives; the EXIF orientation is applied, and the 35 mm focal length is kept separately.
"""

from __future__ import annotations

import io
from dataclasses import dataclass, field

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

try:  # HEIC / HEIF from iPhones
    import pillow_heif

    pillow_heif.register_heif_opener()
except ImportError:  # pragma: no cover - the dependency is declared
    pillow_heif = None

MAX_PIXELS = 60_000_000
# The least we can work with (pixels). Below the comfortable size a photo is kept with a note:
# the app never makes a photo bigger (that adds no detail), it only works at 2048 px or less.
MIN_SHORT_SIDE = 480
MIN_LONG_SIDE = 640
COMFORT_SHORT_SIDE = 720
COMFORT_LONG_SIDE = 1000
# Starting values; ADR-006 records the calibration on real photos.
BLUR_REJECT_BELOW = 60.0
BLUR_WARN_BELOW = 120.0
DARK_MEAN_BELOW = 40.0
BRIGHT_MEAN_ABOVE = 220.0
CLIPPED_SHARE_ABOVE = 0.30
DUPLICATE_MAX_DISTANCE = 5
WORKING_LONG_SIDE = 2048
THUMB_LONG_SIDE = 320
BLUR_CHECK_LONG_SIDE = 1024

HEIF_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"mif1", b"msf1"}


class ImageRejected(Exception):
    """The upload can't be used; `code` is a plan Appendix A code."""

    def __init__(self, code: str, message: str, details: dict | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details


@dataclass
class ProcessedImage:
    original_jpeg: bytes
    working_jpeg: bytes
    thumb_jpeg: bytes
    original_width: int
    original_height: int
    width: int  # working copy, the coordinate system for everything later (plan 5.2)
    height: int
    focal_35mm: float | None
    phash: str
    blur_score: float
    mean_luma: float
    warnings: list[str] = field(default_factory=list)


def sniff_format(data: bytes) -> str | None:
    """The real format from the first bytes, not from the file name."""
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[4:8] == b"ftyp" and data[8:12] in HEIF_BRANDS:
        return "heif"
    return None


def _focal_35mm(img: Image.Image) -> float | None:
    try:
        value = img.getexif().get_ifd(0x8769).get(0xA405)  # FocalLengthIn35mmFilm
    except Exception:
        return None
    try:
        focal = float(value)
    except (TypeError, ValueError):
        return None
    return focal if focal > 0 else None


def laplacian_variance(gray: np.ndarray) -> float:
    """Variance of the Laplacian: low means blurry."""
    g = gray.astype(np.float32)
    lap = 4 * g[1:-1, 1:-1] - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]
    return float(lap.var())


def dhash(img: Image.Image) -> str:
    """64-bit difference hash as 16 hex digits; similar photos differ in few bits."""
    small = img.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    px = np.asarray(small, dtype=np.int16)
    bits = (px[:, 1:] > px[:, :-1]).flatten()
    value = 0
    for bit in bits:
        value = (value << 1) | int(bit)
    return f"{value:016x}"


def hamming(a: str, b: str) -> int:
    return bin(int(a, 16) ^ int(b, 16)).count("1")


def is_duplicate(phash: str, others: list[str]) -> bool:
    return any(hamming(phash, other) <= DUPLICATE_MAX_DISTANCE for other in others if other)


def _jpeg(img: Image.Image, long_side: int | None, quality: int) -> tuple[bytes, tuple[int, int]]:
    out = img
    if long_side is not None and max(img.size) > long_side:
        out = img.copy()
        out.thumbnail((long_side, long_side), Image.Resampling.LANCZOS)
    buffer = io.BytesIO()
    out.save(buffer, format="JPEG", quality=quality, optimize=True)  # no exif, no icc: stripped
    return buffer.getvalue(), out.size


def _to_rgb(img: Image.Image) -> Image.Image:
    if img.mode in ("RGBA", "LA", "P"):
        rgba = img.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.split()[-1])
        return background
    return img.convert("RGB")


def process_upload(data: bytes, max_bytes: int = 15 * 1024 * 1024) -> ProcessedImage:
    """Validate an upload and build the stripped original, working copy and thumbnail."""
    if len(data) > max_bytes:
        raise ImageRejected("FILE_TOO_LARGE", "The file is over 15 MB")
    if sniff_format(data) is None:
        raise ImageRejected("UNSUPPORTED_FORMAT", "Use a JPEG, PNG, WebP or HEIC photo")

    try:
        img = Image.open(io.BytesIO(data))
        width, height = img.size
        if width * height > MAX_PIXELS:
            raise ImageRejected("IMAGE_TOO_LARGE", "The image is too large to process")
        focal = _focal_35mm(img)
        img.load()
    except ImageRejected:
        raise
    except Image.DecompressionBombError as exc:
        raise ImageRejected("IMAGE_TOO_LARGE", "The image is too large to process") from exc
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise ImageRejected("UNSUPPORTED_FORMAT", "That file could not be read as a photo") from exc

    img = ImageOps.exif_transpose(img)  # a sideways phone photo becomes upright
    img = _to_rgb(img)
    width, height = img.size
    if min(width, height) < MIN_SHORT_SIDE or max(width, height) < MIN_LONG_SIDE:
        raise ImageRejected(
            "RESOLUTION_TOO_LOW",
            f"The photo is only {width} x {height} pixels; the smallest we can use is "
            f"{MIN_LONG_SIDE} x {MIN_SHORT_SIDE}",
            {
                "width": width,
                "height": height,
                "min_long_side": MIN_LONG_SIDE,
                "min_short_side": MIN_SHORT_SIDE,
            },
        )

    warnings: list[str] = []
    if min(width, height) < COMFORT_SHORT_SIDE or max(width, height) < COMFORT_LONG_SIDE:
        warnings.append("SMALL_PHOTO")

    gray_img = img.convert("L")
    gray_img.thumbnail((BLUR_CHECK_LONG_SIDE, BLUR_CHECK_LONG_SIDE), Image.Resampling.BILINEAR)
    gray = np.asarray(gray_img)
    blur = laplacian_variance(gray)
    if blur < BLUR_REJECT_BELOW:
        raise ImageRejected("IMAGE_BLURRY", "The photo is blurry")
    if blur < BLUR_WARN_BELOW:
        warnings.append("IMAGE_BLURRY")

    mean_luma = float(gray.mean())
    dark_clipped = float((gray <= 5).mean())
    bright_clipped = float((gray >= 250).mean())
    if mean_luma < DARK_MEAN_BELOW or dark_clipped > CLIPPED_SHARE_ABOVE:
        warnings.append("TOO_DARK")
    elif mean_luma > BRIGHT_MEAN_ABOVE or bright_clipped > CLIPPED_SHARE_ABOVE:
        warnings.append("OVEREXPOSED")

    original, _ = _jpeg(img, None, 92)
    working, working_size = _jpeg(img, WORKING_LONG_SIDE, 90)
    thumb, _ = _jpeg(img, THUMB_LONG_SIDE, 80)

    return ProcessedImage(
        original_jpeg=original,
        working_jpeg=working,
        thumb_jpeg=thumb,
        original_width=width,
        original_height=height,
        width=working_size[0],
        height=working_size[1],
        focal_35mm=focal,
        phash=dhash(img),
        blur_score=round(blur, 1),
        mean_luma=round(mean_luma, 1),
        warnings=warnings,
    )
