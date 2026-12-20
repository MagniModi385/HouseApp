"""The renderer on synthetic photos (plan Phase 7 acceptance). No database needed."""

import os
import time
from pathlib import Path

import cv2
import numpy as np
import pytest

from app.services import measurement as m
from app.services.render import textures as tx
from app.services.render.engine import (
    PlaneData,
    RegionData,
    Scene,
    _SurfaceCache,
    render_scene,
)

pytestmark = pytest.mark.nodb

GOLDEN = Path(__file__).parent / "golden"
RED = (182, 92, 58)  # terracotta, RGB


def photo(w=640, h=480, seed=1) -> np.ndarray:
    """A beige wall lit from the left with a dark shadow band across it, plus sensor noise."""
    rng = np.random.default_rng(seed)
    x = np.linspace(1.0, 0.7, w, dtype=np.float32)[None, :]
    y = np.linspace(1.0, 0.9, h, dtype=np.float32)[:, None]
    light = x * y
    light[int(h * 0.55) : int(h * 0.65), :] *= 0.6  # a shadow under a balcony
    base = np.array([150, 190, 215], np.float32)  # BGR, beige
    img = base[None, None, :] * light[..., None] + rng.normal(0, 2.0, (h, w, 1))
    return np.clip(img, 0, 255).astype(np.uint8)


def plane_for(corners, width_m=8.0, height_m=6.0, plane_id="p1") -> PlaneData:
    cal = m.calibrate(corners, "A", width_m=width_m, height_m=height_m)
    geo = m.PlaneGeometry.from_corners(corners, cal)
    return PlaneData(plane_id, geo.h, geo.rect_w, geo.rect_h, cal.scale_x, cal.scale_y)


def region(rid, label, points, spec=None, plane="p1", **kw) -> RegionData:
    return RegionData(
        id=rid, label=label, geometry_type=kw.pop("geometry_type", "polygon"), points=points,
        z_order=kw.pop("z_order", 0), attributes=kw.pop("attributes", {}), plane_id=plane,
        spec=spec, **kw,
    )  # fmt: skip


def rect(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


WALL = rect(40, 40, 600, 440)
FRONT = [(40, 40), (600, 40), (600, 440), (40, 440)]
PAINT = tx.SurfaceSpec("flat", RED)
TILES = tx.SurfaceSpec("tiles", (201, 162, 126), 0.3, 0.6, 0.003, relief=0.6)


def lightness(img: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(img, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32)


def test_the_picture_keeps_its_size_and_is_unchanged_outside_the_part():
    img = photo()
    sub = rect(100, 100, 300, 300)
    scene = Scene({"p1": plane_for(FRONT)}, [region("w", "wall", sub, PAINT)])
    result = render_scene(img, scene)

    assert result.image.shape == img.shape and result.image.dtype == np.uint8
    inside = np.zeros(img.shape[:2], np.uint8)
    cv2.fillPoly(inside, [np.array(sub, np.int32)], 255)
    near = cv2.dilate(inside, np.ones((9, 9), np.uint8)) > 0  # the feather band and a margin
    assert np.array_equal(result.image[~near], img[~near])
    assert (result.image[inside > 0] != img[inside > 0]).any()


def test_no_halo_just_outside_the_edge():
    img = photo()
    sub = rect(100, 100, 300, 300)
    scene = Scene({"p1": plane_for(FRONT)}, [region("w", "wall", sub, PAINT)])
    out = render_scene(img, scene).image
    ring = np.zeros(img.shape[:2], np.uint8)
    cv2.rectangle(ring, (95, 95), (305, 305), 255, 1)  # the pixels 2 to 5 px outside
    outer = np.zeros_like(ring)
    cv2.rectangle(outer, (97, 97), (303, 303), 255, -1)
    outer_ring = cv2.dilate(ring, np.ones((3, 3), np.uint8)) & ~(outer)
    colour_diff = np.abs(out.astype(int) - img.astype(int)).max(axis=-1)
    assert colour_diff[outer_ring > 0].max() <= 2


def test_the_photos_shadow_is_kept_on_the_new_colour():
    img = photo()
    scene = Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, PAINT)])
    result = render_scene(img, scene)
    (corr,) = result.lightness_corr.values()
    assert corr > 0.8
    # the shadow band is still darker than the lit wall above it
    out_l = lightness(result.image)
    assert out_l[int(480 * 0.6), 300] < out_l[int(480 * 0.4), 300] * 0.85


def test_the_new_colour_is_the_chosen_one_where_the_wall_is_lit():
    img = photo()
    out = render_scene(
        img, Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, PAINT)])
    ).image
    b, g, r = (float(v) for v in out[100:140, 60:100].reshape(-1, 3).mean(axis=0))
    assert r > g > b  # terracotta: red over green over blue
    assert abs(r - RED[0]) < 60


def test_openings_are_left_alone_and_trees_stay_in_front():
    img = photo()
    window = rect(200, 150, 300, 260)
    tree = rect(400, 100, 480, 400)
    scene = Scene(
        {"p1": plane_for(FRONT)},
        [
            region("w", "wall", WALL, PAINT),
            region("win", "window", window),
            region("tree", "occluder", tree, attributes={"kind": "tree"}),
        ],
    )
    out = render_scene(img, scene).image
    wi = (slice(160, 250), slice(210, 290))
    ti = (slice(120, 380), slice(412, 468))
    assert np.array_equal(out[wi], img[wi])  # the window keeps its glass
    assert np.array_equal(out[ti], img[ti])  # the tree is not repainted
    assert not np.array_equal(out[60:90, 60:140], img[60:90, 60:140])  # the wall is


def test_anything_outlined_inside_a_wall_with_no_material_is_left_out_of_its_paint():
    img = photo()
    balcony = rect(200, 150, 300, 260)
    roof = rect(350, 60, 560, 130)
    scene = Scene(
        {"p1": plane_for(FRONT)},
        [
            region("w", "wall", WALL, PAINT),
            region("b", "balcony", balcony, None),  # outlined, "no material"
            region("r", "roof", roof, None),
        ],
    )
    out = render_scene(img, scene).image
    bi = (slice(160, 250), slice(210, 290))
    ri = (slice(70, 120), slice(360, 550))
    assert np.array_equal(out[bi], img[bi])
    assert np.array_equal(out[ri], img[ri])
    assert not np.array_equal(out[300:400, 60:140], img[300:400, 60:140])  # the wall itself is painted


def test_a_roof_with_a_material_is_painted_on_top_of_the_wall():
    img = photo()
    roof = rect(60, 60, 580, 130)
    green = tx.SurfaceSpec("flat", (40, 150, 60))
    scene = Scene(
        {"p1": plane_for(FRONT)},
        [region("w", "wall", WALL, PAINT), region("r", "roof", roof, green)],
    )
    out = render_scene(img, scene).image
    only_wall = render_scene(img, Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, PAINT)])).image
    assert not np.array_equal(out[80:110, 100:500], only_wall[80:110, 100:500])


def test_a_part_with_no_material_is_not_touched_and_a_missing_scale_is_reported():
    img = photo()
    plane = plane_for(FRONT)
    scene = Scene({"p1": plane}, [region("w", "wall", WALL, None)])
    assert np.array_equal(render_scene(img, scene).image, img)

    scene = Scene({}, [region("w", "wall", WALL, PAINT)])  # the wall was never calibrated
    result = render_scene(img, scene)
    assert np.array_equal(result.image, img)
    assert result.warnings == [{"code": "REGION_NOT_RENDERED", "region_id": "w"}]


def test_the_same_inputs_give_the_same_picture():
    img = photo()
    scene = Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, TILES)])
    a = render_scene(img, scene, seed=7).image
    b = render_scene(img, scene, seed=7).image
    assert np.array_equal(a, b)


def test_flipping_the_light_changes_relief_shading_only():
    img = photo()
    scene = Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, TILES)])
    left = render_scene(img, scene, "left", seed=3).image
    right = render_scene(img, scene, "right", seed=3).image
    assert not np.array_equal(left, right)
    flat = Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, PAINT)])
    assert np.array_equal(
        render_scene(img, flat, "left", 3).image, render_scene(img, flat, "right", 3).image
    )


# ---------------------------------------------------------------- real size and perspective
def joint_columns(height_row: np.ndarray, level: float | None = None) -> np.ndarray:
    """Pixel columns where the surface dips to a joint (by default, below the row's midpoint)."""
    if level is None:
        level = float(height_row.min() + height_row.max()) / 2
    low = height_row < level
    edges = np.flatnonzero(np.diff(low.astype(int)) == 1)
    return edges


def test_tiles_are_drawn_at_their_real_size_on_the_plane():
    spec = tx.SurfaceSpec("tiles", (201, 162, 126), 0.3, 0.6, 0.003, relief=0.6)
    ppm = 100.0  # 100 canvas px per metre: a 300 mm tile is 30 px wide
    _colour, height = tx.make_surface(spec, 320, 240, ppm, ppm)
    cols = joint_columns(height[100])
    assert np.diff(cols).tolist() == [30] * (len(cols) - 1)
    rows = joint_columns(height[:, 50])
    assert np.diff(rows).tolist() == [60] * (len(rows) - 1)  # 600 mm tall


def test_the_pattern_follows_perspective():
    # a wall that is narrower at the top (seen from below): tiles must be smaller there
    corners = [(180, 60), (460, 60), (600, 440), (40, 440)]
    plane = plane_for(corners, 8.0, 6.0)
    spec = tx.SurfaceSpec("tiles", (201, 162, 126), 0.8, 0.8, 0.08, relief=0.6)
    cache = _SurfaceCache((480, 640))
    _tex, height = cache.get(plane, spec)
    assert height is not None
    top = np.diff(joint_columns(height[90, 200:440])).mean()
    bottom = np.diff(joint_columns(height[420, 60:580])).mean()
    assert top < bottom * 0.75


def test_a_big_job_is_fast_enough():
    img = cv2.resize(photo(), (2048, 1536))
    corners = [(130, 130), (1920, 130), (1920, 1400), (130, 1400)]
    plane = plane_for(corners, 10.0, 7.0)
    scene = Scene(
        {"p1": plane},
        [
            region("w", "wall", rect(130, 130, 1920, 1400), TILES),
            region("win", "window", rect(500, 400, 800, 800)),
            region("z", "custom_zone", rect(130, 900, 1920, 1400), tx.SurfaceSpec("stone", (160, 150, 140), 0.3, 0.12, 0.01, relief=0.7), z_order=1),
            region("r", "railing", [[300, 850], [1700, 850]], tx.SurfaceSpec("flat", (40, 40, 40)), geometry_type="polyline", railing_kind="metal", attributes={"height_m": 1.0}),
        ],
    )  # fmt: skip
    started = time.perf_counter()
    result = render_scene(img, scene)
    elapsed = time.perf_counter() - started
    assert result.image.shape == img.shape
    assert elapsed < 5.0, f"took {elapsed:.1f}s"


def test_railings_draw_only_along_their_band():
    img = photo()
    plane = plane_for(FRONT, 8.0, 6.0)
    line = [[100, 400], [500, 400]]
    glass = region("g", "railing", line, tx.SurfaceSpec("flat", (200, 200, 200)), geometry_type="polyline", railing_kind="glass", attributes={"height_m": 1.0})  # fmt: skip
    out = render_scene(img, Scene({"p1": plane}, [glass])).image
    changed = (out != img).any(axis=-1)
    ys, xs = np.nonzero(changed)
    assert ys.size > 500
    assert ys.min() > 400 - 120 and ys.max() < 410  # one metre is about 67 px on this wall
    assert xs.min() >= 95 and xs.max() <= 505

    metal = region("m", "railing", line, tx.SurfaceSpec("flat", (40, 40, 40)), geometry_type="polyline", railing_kind="metal", attributes={"height_m": 1.0})  # fmt: skip
    out2 = render_scene(img, Scene({"p1": plane}, [metal])).image
    assert (out2 != img).any()


# ---------------------------------------------------------------- golden images
def _golden_scenes():
    img = photo(320, 240, seed=5)
    corners = [(20, 20), (300, 20), (300, 220), (20, 220)]
    plane = plane_for(corners, 8.0, 6.0)
    wall = rect(20, 20, 300, 220)
    window = rect(80, 60, 140, 120)
    yield (
        "paint",
        img,
        Scene(
            {"p1": plane},
            [region("w", "wall", wall, PAINT), region("win", "window", window)],
        ),
    )
    yield "tiles", img, Scene(
        {"p1": plane},
        [
            region("w", "wall", wall, tx.SurfaceSpec("flat", (235, 217, 180))),
            region("z", "custom_zone", rect(20, 140, 300, 220), tx.SurfaceSpec("tiles", (201, 162, 126), 0.3, 0.6, 0.003, relief=0.6), z_order=1),
        ],
    )  # fmt: skip
    yield "stone_railing", img, Scene(
        {"p1": plane},
        [
            region("w", "wall", wall, tx.SurfaceSpec("stone", (140, 140, 150), 0.3, 0.12, 0.01, relief=0.7)),
            region("r", "railing", [[40, 200], [280, 200]], tx.SurfaceSpec("flat", (30, 30, 30)), geometry_type="polyline", railing_kind="metal", attributes={"height_m": 1.0}),
        ],
    )  # fmt: skip


@pytest.mark.parametrize("name", ["paint", "tiles", "stone_railing"])
def test_golden_images(name):
    case = {n: (i, s) for n, i, s in _golden_scenes()}[name]
    out = render_scene(case[0], case[1], "left", seed=11).image
    path = GOLDEN / f"{name}.png"
    if os.environ.get("UPDATE_GOLDEN") or not path.exists():
        cv2.imwrite(str(path), out)
    golden = cv2.imread(str(path))
    diff = np.abs(out.astype(int) - golden.astype(int))
    assert diff.mean() < 2.0 and np.percentile(diff, 99.5) < 25


# ------------------------------------------------------------------ paint keeps the photo's shading
def _wall_with_detail():
    """A lit wall with a thin bright frame line and a big dark patch (a window nobody outlined)."""
    img = photo()
    img[100:380, 300:303] = (230, 235, 240)  # a 3 px bright line, like a moulding or frame
    img[150:260, 420:540] = (40, 45, 50)  # a dark patch
    return img


def test_paint_keeps_fine_detail_and_dark_areas_of_the_photo():
    img = _wall_with_detail()
    out = render_scene(
        img, Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, PAINT)])
    ).image
    before, after = lightness(img), lightness(out)

    line_before = before[200:300, 300:303].mean() - before[200:300, 292:296].mean()
    line_after = after[200:300, 300:303].mean() - after[200:300, 292:296].mean()
    assert line_after > 0.4 * line_before > 0  # the frame line is still there, not smoothed away

    patch_before = before[190:230, 450:510].mean() - before[190:230, 560:600].mean()
    patch_after = after[190:230, 450:510].mean() - after[190:230, 560:600].mean()
    assert patch_after < 0.4 * patch_before < 0  # a dark area is still clearly darker than the wall
    # and it is a darker shade of the new colour, not black or grey
    b, g, r = (float(v) for v in out[190:230, 450:510].reshape(-1, 3).mean(axis=0))
    assert r > b


def test_paint_changes_the_colour_but_not_the_drawing_of_light_and_shade():
    img = photo()
    out = render_scene(
        img, Scene({"p1": plane_for(FRONT)}, [region("w", "wall", WALL, PAINT)])
    ).image
    corr = np.corrcoef(
        lightness(img)[60:420, 60:580].ravel(), lightness(out)[60:420, 60:580].ravel()
    )[0, 1]
    assert corr > 0.9
