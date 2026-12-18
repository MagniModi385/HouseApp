"""P0.4 first real check: the measurement code on a real photo with drawing-derived truth.

Photo: HABS CA-2341-D-1 (Coronado bungalow, front wall, straight on). Points were read off the
photo by eye in a 2156-px-wide view and scaled to the 3840-px original.
"""

import sys

sys.path.insert(0, "/app")
from app.services import measurement as m

K = 3840 / 2156.0
FT = 0.3048
SQFT = 10.7639


def P(x, y):
    return (x * K, y * K)


def poly(*pts):
    return [P(x, y) for x, y in pts]


# the wall's plane: a rectangle from the ground line up to a line just below the parapet steps
CORNERS = [P(188, 300), P(1960, 300), P(1958, 1238), P(190, 1238)]
WALL = poly((188, 300), (1960, 300), (1958, 1238), (190, 1238))
WINDOWS = [
    ("left window", poly((432, 618), (722, 618), (722, 958), (432, 958))),
    ("right window", poly((1420, 613), (1712, 613), (1712, 955), (1420, 955))),
]
DOOR = ("door", poly((908, 620), (1232, 620), (1232, 1138), (908, 1138)))

# truth from the HABS drawing (casing, outer trim), feet
TRUTH = {
    "left window": 3.9 * 4.5,
    "right window": 3.9 * 4.5,
    "door": 4.4 * 7.0,
}
TRUE_WIDTH_FT = 24.0


def run(label, cal, height_note=""):
    geo = m.PlaneGeometry.from_corners(CORNERS, cal)
    openings = m.opening_union([pts for _n, pts in WINDOWS] + [DOOR[1]], geo)
    wall = m.measure_region("wall", "polygon", WALL, {}, geo, openings=openings)
    print(f"\n{label}  (scale {cal.scale_x / FT:.4f} ft/unit x, {cal.scale_y / FT:.4f} y; band ±{cal.area_band * 100:.0f}%)")
    w_ft = geo.rect_w * cal.scale_x / FT
    h_ft = geo.rect_h * cal.scale_y / FT
    print(f"  plane: {w_ft:.1f} ft wide (truth 24.0), {h_ft:.1f} ft high")
    worst = 0.0
    for name, pts in WINDOWS + [DOOR]:
        r = m.measure_region("door" if name == "door" else "window", "polygon", pts, {}, geo)
        got = r.area_m2 * SQFT
        want = TRUTH[name]
        err = (got - want) / want * 100
        worst = max(worst, abs(err))
        print(f"  {name:13s} {got:6.1f} sq ft  truth {want:5.1f}  error {err:+5.1f}%")
    gross = wall.gross_m2 * SQFT
    print(f"  wall rectangle gross {gross:6.1f} sq ft; openings cut out {wall.openings_m2 * SQFT:5.1f} "
          f"(truth {sum(TRUTH.values()):.1f}); net {wall.net_m2 * SQFT:6.1f}")
    print(f"  worst opening error {worst:.1f}%  (stated band ±{cal.area_band * 100:.0f}%)")


# C: the user knows only the wall width
width_ref = m.Reference(CORNERS[3], CORNERS[2], "horizontal", TRUE_WIDTH_FT * FT)
run("Method C: width only (24 ft)", m.calibrate(CORNERS, "C", references=[width_ref]))
# A: the user types the width and a rough height
run("Method A: 24 ft x 13 ft typed", m.calibrate(CORNERS, "A", width_m=24 * FT, height_m=13 * FT))
run("Method A: 24 ft x 11 ft typed (height guessed 15% low)", m.calibrate(CORNERS, "A", width_m=24 * FT, height_m=11 * FT))
# B-default style: the door's height is taken as a standard 7 ft and its width 3 ft (a wide US door breaks the width)
door_w = m.Reference(P(908, 700), P(1232, 700), "horizontal", 3.0 * FT)
door_h = m.Reference(P(1070, 620), P(1070, 1138), "vertical", 7.0 * FT)
run("Method B-default: door taken as 3 ft x 7 ft (it is 4.4 x 7.0 with trim)", m.calibrate(CORNERS, "B-default", references=[door_w, door_h]))
