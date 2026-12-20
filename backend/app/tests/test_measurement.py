import math

import numpy as np
import pytest

from app.services import measurement as m

pytestmark = pytest.mark.nodb

W, H = 8.0, 6.0  # a real wall, in metres


def project(real_points, quad):
    """Where points on a real W x H wall appear in the photo when its corners land on `quad`."""
    to_image = m.homography([(0, 0), (W, 0), (W, H), (0, H)], quad)
    return [tuple(p) for p in m.apply_homography(to_image, real_points)]


# a frontal-ish view and a steep angle (the far side much smaller)
GENTLE = [(200, 150), (1000, 190), (990, 790), (210, 760)]
STEEP = [(200, 100), (700, 260), (700, 640), (200, 800)]


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def plane(quad, method="A", **kwargs):
    corners = m.order_corners(quad)
    if method == "A":
        cal = m.calibrate(corners, "A", width_m=W, height_m=H)
    else:
        cal = m.calibrate(corners, method, **kwargs)
    return corners, m.PlaneGeometry.from_corners(corners, cal)


# ------------------------------------------------------------------ geometry basics
def test_homography_maps_the_source_points_onto_the_destination():
    src = [(10, 10), (300, 20), (310, 250), (5, 240)]
    dst = [(0, 0), (100, 0), (100, 80), (0, 80)]
    mapped = m.apply_homography(m.homography(src, dst), src)
    assert np.allclose(mapped, dst, atol=1e-6)


def test_corners_are_put_in_order_whatever_order_they_come_in():
    ordered = m.order_corners([(900, 700), (100, 100), (100, 700), (900, 100)])
    assert ordered == [(100, 100), (900, 100), (900, 700), (100, 700)]


def test_good_corners_are_accepted_and_bad_ones_explained():
    assert m.validate_plane_corners(GENTLE, 1200, 900)
    with pytest.raises(m.GeometryError) as e:
        m.validate_plane_corners(GENTLE[:3], 1200, 900)
    assert e.value.code == "PLANE_INVALID"
    with pytest.raises(m.GeometryError) as e:
        m.validate_plane_corners([(100, 100), (5000, 100), (5000, 800), (100, 800)], 1200, 900)
    assert e.value.code == "OUTSIDE_IMAGE"
    with pytest.raises(m.GeometryError) as e:  # one corner pushed inside the others
        m.validate_plane_corners([(100, 100), (800, 100), (450, 200), (100, 700)], 1200, 900)
    assert e.value.code == "PLANE_INVALID"
    with pytest.raises(m.GeometryError):  # a flat sliver
        m.validate_plane_corners([(0, 0), (100, 0), (100, 0.5), (0, 0.5)], 1200, 900)
    with pytest.raises(m.GeometryError):  # a repeated point
        m.validate_plane_corners([(0, 0), (100, 0), (100, 100), (100, 100)], 1200, 900)


def test_the_order_given_is_kept_when_it_is_already_right():
    assert m.validate_plane_corners(GENTLE, 1200, 900) == [tuple(map(float, c)) for c in GENTLE]
    shuffled = [GENTLE[2], GENTLE[0], GENTLE[3], GENTLE[1]]
    assert m.validate_plane_corners(shuffled, 1200, 900) == [tuple(map(float, c)) for c in GENTLE]


def test_a_steep_view_is_oblique_and_a_gentle_one_is_not():
    assert not m.is_oblique(m.order_corners(GENTLE))
    assert m.is_oblique(m.order_corners(STEEP))


# ------------------------------------------------------------------ the main acceptance test
@pytest.mark.parametrize("quad", [GENTLE, STEEP])
def test_a_known_rectangle_seen_through_a_known_view_gives_its_true_area(quad):
    corners, geometry = plane(quad, "A")
    window = project(rect(1, 1, 3, 3), quad)  # 2 m x 2 m = 4 m2
    got = m.measure_region("window", "polygon", window, {}, geometry)
    assert got.measured
    assert got.gross_m2 == pytest.approx(4.0, rel=0.005)
    assert got.width_m == pytest.approx(2.0, rel=0.005)
    assert got.height_m == pytest.approx(2.0, rel=0.005)


def test_the_whole_wall_measures_its_real_size():
    corners, geometry = plane(GENTLE, "A")
    wall = m.measure_region("wall", "polygon", corners, {}, geometry)
    assert wall.gross_m2 == pytest.approx(W * H, rel=1e-6)


# ------------------------------------------------------------------ calibration
def test_method_a_uses_the_typed_width_and_height_and_a_3_percent_band():
    corners, geometry = plane(GENTLE, "A")
    cal = geometry.calibration
    assert cal.method == "A"
    assert (cal.uncertainty_x, cal.uncertainty_y) == (0.03, 0.03)
    assert cal.area_band == pytest.approx(0.06)


def test_method_b_reads_the_scale_from_a_measured_door():
    quad = STEEP
    door = rect(1.0, H - 2.1, 1.9, H)  # a 0.9 m x 2.1 m door standing on the ground
    d = project(door, quad)
    refs = [
        m.Reference(d[3], d[2], "horizontal", 0.9),  # the bottom edge
        m.Reference(d[0], d[3], "vertical", 2.1),  # the left edge
    ]
    corners = m.order_corners(quad)
    cal = m.calibrate(corners, "B-measured", references=refs)
    assert cal.uncertainty_x == 0.05
    geometry = m.PlaneGeometry.from_corners(corners, cal)
    wall = m.measure_region("wall", "polygon", corners, {}, geometry)
    assert wall.gross_m2 == pytest.approx(W * H, rel=0.03)  # exact up to the door's depth
    default = m.calibrate(corners, "B-default", references=refs)
    assert default.uncertainty_x == 0.10


def test_method_b_needs_one_reference_each_way():
    corners = m.order_corners(GENTLE)
    only_horizontal = [m.Reference((300, 700), (400, 700), "horizontal", 1.0)]
    with pytest.raises(m.GeometryError) as e:
        m.calibrate(corners, "B-measured", references=only_horizontal)
    assert e.value.code == "CALIBRATION_INVALID"


def test_method_c_works_on_a_gentle_view_and_is_refused_on_a_steep_one():
    gentle = m.order_corners(GENTLE)
    ref_pts = project(rect(1, 1, 3, 1), GENTLE)  # a 2 m horizontal line
    ref = m.Reference(ref_pts[0], ref_pts[1], "horizontal", 2.0)
    cal = m.calibrate(gentle, "C", references=[ref])
    assert cal.scale_x == cal.scale_y
    assert cal.uncertainty_x == 0.15

    steep = m.order_corners(STEEP)
    with pytest.raises(m.GeometryError) as e:
        m.calibrate(steep, "C", references=[ref])
    assert e.value.code == "PLANE_TOO_OBLIQUE"


@pytest.mark.parametrize(
    ("kwargs"),
    [
        {"method": "A", "width_m": 0, "height_m": 6},
        {"method": "A", "width_m": "wide", "height_m": 6},
        {"method": "A", "width_m": 8},
        {"method": "Z"},
        {"method": "C", "references": []},
    ],
)
def test_bad_calibration_input_is_refused(kwargs):
    with pytest.raises(m.GeometryError) as e:
        m.calibrate(m.order_corners(GENTLE), **kwargs)
    assert e.value.code in {"CALIBRATION_INVALID"}


def test_a_reference_with_no_length_on_the_wall_is_refused():
    corners = m.order_corners(GENTLE)
    refs = [
        m.Reference((300, 300), (300, 300), "horizontal", 1.0),
        m.Reference((300, 300), (300, 500), "vertical", 1.0),
    ]
    with pytest.raises(m.GeometryError):
        m.calibrate(corners, "B-measured", references=refs)


# ------------------------------------------------------------------ outlines
def test_a_crossing_outline_is_repaired_and_a_flat_one_refused():
    bowtie = [(0, 0), (100, 100), (100, 0), (0, 100)]
    repaired = m.repair_polygon(bowtie)
    assert len(repaired) >= 3
    with pytest.raises(m.GeometryError):
        m.repair_polygon([(0, 0), (10, 10)])
    with pytest.raises(m.GeometryError):
        m.repair_polygon([(0, 0), (10, 10), (20, 20)])  # a straight line has no area


def test_windows_and_doors_are_cut_out_of_the_wall():
    corners, geometry = plane(GENTLE, "A")
    window = project(rect(1, 1, 3, 3), GENTLE)  # 4 m2
    door = project(rect(5, 3.9, 6, 6), GENTLE)  # 1 m x 2.1 m = 2.1 m2
    openings = m.opening_union([window, door], geometry)
    wall = m.measure_region("wall", "polygon", corners, {}, geometry, openings=openings)
    assert wall.gross_m2 == pytest.approx(48.0, rel=1e-6)
    assert wall.openings_m2 == pytest.approx(6.1, rel=0.01)
    assert wall.net_m2 == pytest.approx(48.0 - 6.1, rel=0.01)
    assert wall.area_m2 == wall.net_m2
    assert wall.area_low_m2 < wall.area_m2 < wall.area_high_m2
    assert wall.area_high_m2 == pytest.approx(wall.area_m2 * 1.06)


def test_an_opening_that_only_partly_overlaps_is_cut_by_the_overlap():
    corners, geometry = plane(GENTLE, "A")
    half_wall = project(rect(0, 0, 4, 6), GENTLE)  # a 24 m2 outline
    window = project(rect(3, 1, 5, 3), GENTLE)  # 2 m wide, half of it inside the outline
    openings = m.opening_union([window], geometry)
    region = m.measure_region("custom_zone", "polygon", half_wall, {}, geometry, openings=openings)
    assert region.openings_m2 == pytest.approx(2.0, rel=0.01)


def test_openings_are_not_cut_out_of_other_kinds():
    corners, geometry = plane(GENTLE, "A")
    window = project(rect(1, 1, 3, 3), GENTLE)
    openings = m.opening_union([window], geometry)
    door = m.measure_region(
        "door", "polygon", project(rect(1, 1, 3, 3), GENTLE), {}, geometry, openings=openings
    )
    assert door.area_m2 == pytest.approx(4.0, rel=0.005)
    assert door.openings_m2 == 0


def test_balcony_adds_its_underside_when_a_depth_is_given():
    corners, geometry = plane(GENTLE, "A")
    outline = project(rect(1, 3, 4, 3.8), GENTLE)  # 3 m x 0.8 m face
    flat = m.measure_region("balcony", "polygon", outline, {}, geometry)
    deep = m.measure_region("balcony", "polygon", outline, {"soffit_depth_m": 1.2}, geometry)
    assert flat.area_m2 == pytest.approx(2.4, rel=0.01)
    assert deep.area_m2 == pytest.approx(2.4 + 3.0 * 1.2, rel=0.01)


def test_parapet_and_compound_wall_count_both_sides_by_their_defaults():
    corners, geometry = plane(GENTLE, "A")
    strip = project(rect(0, 4.5, 8, 5.5), GENTLE)  # 8 m2
    parapet = m.measure_region("parapet", "polygon", strip, {}, geometry)
    parapet_both = m.measure_region("parapet", "polygon", strip, {"both_sides": True}, geometry)
    compound = m.measure_region("compound_wall", "polygon", strip, {}, geometry)
    compound_one = m.measure_region(
        "compound_wall", "polygon", strip, {"both_sides": False}, geometry
    )
    assert parapet.area_m2 == pytest.approx(8.0, rel=0.005)
    assert parapet_both.area_m2 == pytest.approx(16.0, rel=0.005)
    assert compound.area_m2 == pytest.approx(16.0, rel=0.005)
    assert compound_one.area_m2 == pytest.approx(8.0, rel=0.005)


def test_pillars_square_with_faces_and_round():
    corners, geometry = plane(GENTLE, "A")
    outline = project(rect(1, 2, 1.4, 5), GENTLE)  # 0.4 m wide, 3 m tall
    square_free = m.measure_region("pillar", "polygon", outline, {}, geometry)
    square_wall = m.measure_region("pillar", "polygon", outline, {"exposed_faces": 2}, geometry)
    round_ = m.measure_region("pillar", "polygon", outline, {"shape": "round"}, geometry)
    assert square_free.area_m2 == pytest.approx(3.0 * 0.4 * 4, rel=0.01)
    assert square_wall.area_m2 == pytest.approx(3.0 * 0.4 * 2, rel=0.01)
    assert round_.area_m2 == pytest.approx(math.pi * 0.4 * 3.0, rel=0.01)


def test_a_railing_has_a_length_and_an_area_from_its_height():
    corners, geometry = plane(GENTLE, "A")
    line = project([(1, 3), (4, 3), (4, 3 - 0.0)], GENTLE)[:2]  # 3 m along the wall
    railing = m.measure_region("railing", "polyline", line, {}, geometry)
    assert railing.length_m == pytest.approx(3.0, rel=0.005)
    assert railing.area_m2 == pytest.approx(3.0 * 1.0, rel=0.005)
    tall = m.measure_region("railing", "polyline", line, {"height_m": 1.2}, geometry)
    assert tall.area_m2 == pytest.approx(3.6, rel=0.005)
    assert railing.length_low_m == pytest.approx(railing.length_m * 0.97)  # one axis, 3 %


def test_a_roof_edge_uses_the_fascia_height():
    corners, geometry = plane(GENTLE, "A")
    line = project([(0, 0.2), (8, 0.2)], GENTLE)
    edge = m.measure_region("roof_edge", "polyline", line, {}, geometry)
    assert edge.length_m == pytest.approx(8.0, rel=0.005)
    assert edge.area_m2 == pytest.approx(8.0 * 0.3, rel=0.005)


def test_a_roof_above_the_wall_is_measured_on_the_walls_scale():
    corners, geometry = plane(GENTLE, "A")
    above = project([(0, -2), (8, -2), (8, -0.5), (0, -0.5)], GENTLE)  # wholly above the wall frame
    roof = m.measure_region("roof", "polygon", above, {}, geometry)
    assert roof.measured
    assert roof.area_m2 == pytest.approx(8.0 * 1.5, rel=0.01)


def test_a_polyline_follows_its_bends():
    corners, geometry = plane(GENTLE, "A")
    bent = project([(0, 1), (3, 1), (3, 5)], GENTLE)  # 3 m across then 4 m down
    railing = m.measure_region("railing", "polyline", bent, {}, geometry)
    assert railing.length_m == pytest.approx(7.0, rel=0.005)


def test_trees_and_cars_in_front_are_not_measured():
    corners, geometry = plane(GENTLE, "A")
    tree = m.measure_region(
        "occluder", "polygon", project(rect(2, 2, 3, 5), GENTLE), {"kind": "tree"}, geometry
    )
    assert not tree.measured
    assert tree.note == "NOT_MEASURED"


def test_a_wall_that_is_not_calibrated_yet_says_so():
    corners = m.order_corners(GENTLE)
    geometry = m.PlaneGeometry.from_corners(corners, None)
    result = m.measure_region("wall", "polygon", corners, {}, geometry)
    assert not result.measured
    assert result.note == "PLANE_NOT_CALIBRATED"


def test_an_outline_outside_the_wall_is_reported():
    corners, geometry = plane(GENTLE, "A")
    far_away = [(1100, 850), (1150, 850), (1150, 880), (1100, 880)]
    assert m.measure_region("wall", "polygon", far_away, {}, geometry).note == "OUTSIDE_PLANE"


def test_totals_are_summed_per_label():
    corners, geometry = plane(GENTLE, "A")
    a = m.measure_region("window", "polygon", project(rect(1, 1, 3, 3), GENTLE), {}, geometry)
    b = m.measure_region("window", "polygon", project(rect(4, 1, 6, 3), GENTLE), {}, geometry)
    rail = m.measure_region("railing", "polyline", project([(0, 3), (2, 3)], GENTLE), {}, geometry)
    totals = m.sum_by_label([a, b, rail, m.RegionMeasure(label="occluder")])
    assert totals["window"]["count"] == 2
    assert totals["window"]["area_m2"] == pytest.approx(8.0, rel=0.01)
    assert totals["railing"]["length_m"] == pytest.approx(2.0, rel=0.01)
    assert "occluder" not in totals
