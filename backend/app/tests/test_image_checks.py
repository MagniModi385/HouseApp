import io
import struct
import zlib

import numpy as np
import pytest
from PIL import Image

from app.services import image_checks as checks
from app.services.image_checks import ImageRejected, process_upload

from .helpers import exif_with, make_jpeg, make_photo, to_bytes

pytestmark = pytest.mark.nodb


def _rejected(data: bytes, **kwargs) -> str:
    with pytest.raises(ImageRejected) as error:
        process_upload(data, **kwargs)
    return error.value.code


def _png_header_only(width: int, height: int) -> bytes:
    def chunk(kind: bytes, body: bytes) -> bytes:
        crc = zlib.crc32(kind + body) & 0xFFFFFFFF
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IEND", b"")


# ------------------------------------------------------------------ format sniffing
def test_sniff_format_uses_the_first_bytes():
    assert checks.sniff_format(make_jpeg()) == "jpeg"
    assert checks.sniff_format(to_bytes(make_photo(), "PNG")) == "png"
    assert checks.sniff_format(to_bytes(make_photo(), "WEBP")) == "webp"
    assert checks.sniff_format(b"GIF89a....") is None
    assert checks.sniff_format(b"<html>not a photo</html>") is None
    assert checks.sniff_format(b"") is None


def test_heic_is_recognised():
    data = to_bytes(make_photo(), "HEIF")
    assert checks.sniff_format(data) == "heif"


# ------------------------------------------------------------------ a good photo
def test_a_good_photo_is_accepted_without_warnings():
    result = process_upload(make_jpeg(1200, 900))
    assert result.warnings == []
    assert (result.original_width, result.original_height) == (1200, 900)
    assert (result.width, result.height) == (1200, 900)
    assert result.blur_score > checks.BLUR_WARN_BELOW
    assert len(result.phash) == 16


def test_large_photos_get_a_2048_working_copy_and_a_small_thumbnail():
    result = process_upload(make_jpeg(3000, 2000))
    assert (result.original_width, result.original_height) == (3000, 2000)
    assert result.width == 2048
    assert result.height == round(2000 * 2048 / 3000)
    working = Image.open(io.BytesIO(result.working_jpeg))
    thumb = Image.open(io.BytesIO(result.thumb_jpeg))
    original = Image.open(io.BytesIO(result.original_jpeg))
    assert working.size == (result.width, result.height)
    assert max(thumb.size) == checks.THUMB_LONG_SIDE
    assert original.size == (3000, 2000)


def test_small_photos_are_not_enlarged():
    result = process_upload(make_jpeg(1200, 900))
    assert max(Image.open(io.BytesIO(result.working_jpeg)).size) == 1200


@pytest.mark.parametrize("fmt", ["PNG", "WEBP"])
def test_png_and_webp_are_accepted(fmt):
    result = process_upload(to_bytes(make_photo(), fmt))
    assert result.warnings == []
    assert checks.sniff_format(result.original_jpeg) == "jpeg"


def test_a_png_with_transparency_is_flattened():
    rgba = make_photo().convert("RGBA")
    result = process_upload(to_bytes(rgba, "PNG"))
    assert Image.open(io.BytesIO(result.working_jpeg)).mode == "RGB"


def test_heic_is_converted_to_jpeg():
    data = to_bytes(make_photo(), "HEIF", quality=90)
    result = process_upload(data)
    assert checks.sniff_format(result.working_jpeg) == "jpeg"
    assert (result.width, result.height) == (1200, 900)


# ------------------------------------------------------------------ orientation and metadata
def test_a_sideways_phone_photo_is_turned_upright():
    sideways = to_bytes(make_photo(1200, 900), "JPEG", exif=exif_with(orientation=6))
    result = process_upload(sideways)
    assert (result.original_width, result.original_height) == (900, 1200)
    assert (result.width, result.height) == (900, 1200)


def test_gps_and_all_other_metadata_are_removed_from_every_copy():
    exif = exif_with(orientation=1, gps=True, focal_35mm=26)
    source = to_bytes(make_photo(), "JPEG", exif=exif)
    assert Image.open(io.BytesIO(source)).getexif().get_ifd(0x8825)  # the test input has GPS

    result = process_upload(source)
    for name in ("original_jpeg", "working_jpeg", "thumb_jpeg"):
        data = getattr(result, name)
        assert b"Exif" not in data[:4096], name
        read_back = Image.open(io.BytesIO(data)).getexif()
        assert len(read_back) == 0, name
        assert not read_back.get_ifd(0x8825), name


def test_the_35mm_focal_length_is_kept_as_a_number():
    source = to_bytes(make_photo(), "JPEG", exif=exif_with(focal_35mm=26))
    assert process_upload(source).focal_35mm == 26.0
    assert process_upload(make_jpeg()).focal_35mm is None


# ------------------------------------------------------------------ rejections
def test_a_file_over_the_limit_is_rejected():
    assert _rejected(make_jpeg(), max_bytes=1000) == "FILE_TOO_LARGE"


def test_unsupported_and_corrupt_files_are_rejected():
    assert _rejected(b"GIF89a" + b"0" * 100) == "UNSUPPORTED_FORMAT"
    assert _rejected(b"just some text") == "UNSUPPORTED_FORMAT"
    assert _rejected(b"\xff\xd8\xff\xe0" + b"not really a jpeg" * 10) == "UNSUPPORTED_FORMAT"


def test_an_enormous_image_is_refused_before_it_is_decoded():
    assert _rejected(_png_header_only(9000, 7000)) == "IMAGE_TOO_LARGE"


def test_tiny_photos_are_rejected_and_the_answer_says_how_small_and_how_small_is_ok():
    assert _rejected(make_jpeg(600, 400)) == "RESOLUTION_TOO_LOW"  # short side under 480
    with pytest.raises(ImageRejected) as error:
        process_upload(make_jpeg(600, 400))
    assert error.value.details == {
        "width": 600,
        "height": 400,
        "min_long_side": 640,
        "min_short_side": 480,
    }
    assert "600 x 400" in error.value.message and "640 x 480" in error.value.message


def test_a_small_but_usable_photo_is_kept_with_a_note_and_not_enlarged():
    result = process_upload(make_jpeg(640, 480))
    assert "SMALL_PHOTO" in result.warnings
    assert (result.width, result.height) == (640, 480)
    assert "SMALL_PHOTO" not in process_upload(make_jpeg(1200, 900)).warnings


def test_portrait_photos_are_not_penalised():
    result = process_upload(make_jpeg(800, 1100))
    assert (result.width, result.height) == (800, 1100)


def test_a_blurry_photo_is_rejected():
    assert _rejected(make_jpeg(kind="blurry")) == "IMAGE_BLURRY"


# ------------------------------------------------------------------ warnings
def test_a_dark_photo_gets_a_warning_not_a_rejection():
    result = process_upload(make_jpeg(kind="dark"))
    assert "TOO_DARK" in result.warnings
    assert result.mean_luma < checks.DARK_MEAN_BELOW


def test_a_washed_out_photo_gets_a_warning():
    result = process_upload(make_jpeg(kind="bright"))
    assert "OVEREXPOSED" in result.warnings


# ------------------------------------------------------------------ duplicates
def _scene(seed: int) -> Image.Image:
    """Big flat shapes, like walls and windows: stable under resizing, unlike pixel noise."""
    rng = np.random.default_rng(seed)
    arr = np.tile(np.linspace(60, 200, 1200, dtype=np.float32), (900, 1))
    for _ in range(9):
        x, y = int(rng.integers(0, 900)), int(rng.integers(0, 650))
        w, h = int(rng.integers(150, 350)), int(rng.integers(120, 250))
        arr[y : y + h, x : x + w] = rng.integers(20, 240)
    return Image.fromarray(arr.astype(np.uint8), "L").convert("RGB")


def test_the_same_picture_is_a_duplicate_even_after_resizing_and_recompressing():
    original = _scene(3)
    smaller = original.resize((1000, 750))
    recompressed = Image.open(io.BytesIO(to_bytes(smaller, "JPEG", quality=70)))
    assert checks.is_duplicate(checks.dhash(recompressed), [checks.dhash(original)])


def test_different_pictures_are_not_duplicates():
    assert not checks.is_duplicate(checks.dhash(_scene(9)), [checks.dhash(_scene(3))])
    assert not checks.is_duplicate(checks.dhash(_scene(3)), [])


def test_each_processed_photo_gets_a_hash():
    first = process_upload(make_jpeg(1200, 900, seed=3))
    other = process_upload(make_jpeg(1200, 900, kind="dark", seed=9))
    assert first.phash != other.phash


def test_laplacian_variance_is_zero_for_a_flat_image_and_high_for_edges():
    flat = np.full((100, 100), 128, np.uint8)
    edges = np.tile(np.array([0, 255], np.uint8), (100, 50))
    assert checks.laplacian_variance(flat) == 0.0
    assert checks.laplacian_variance(edges) > 1000
