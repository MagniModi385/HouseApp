"""Synthetic evaluation for the P0.4 measurement spike.

Real photos with ground-truth measurements (P0.2) are not available yet, so
this script generates perspective views of known rectangular walls with known
openings and checks each calibration method (A, B-measured, B-default, C)
against the true net wall area.

Run:  uv run python synthetic_eval.py   (from spikes/measure)

Acceptance (plan P0): B-measured within ±15% of true net wall area on at
least 4 of 5 houses. Real-photo re-run is still required.
"""

from __future__ import annotations

import json
import math
import random

import cv2
import numpy as np

from measure import (
    Reference,
    calibrate_method_a,
    calibrate_method_b,
    calibrate_method_c,
    is_oblique,
    net_area,
)

IMAGE_W, IMAGE_H = 1600, 1200
NOISE_PCT = 0.02  # simulated tape-measure reading error


def _to_image(real_pts, p_mat):
    arr = np.asarray(real_pts, dtype=np.float64).reshape(-1, 1, 2)
    return cv2.perspectiveTransform(arr, p_mat).reshape(-1, 2).tolist()


def make_image_quad(real_w: float, real_h: float, rng: random.Random):
    """A plausible perspective quad whose aspect ratio matches the wall."""
    img_w = rng.uniform(650, 950)
    img_h = img_w * (real_h / real_w) * rng.uniform(0.82, 0.98)
    img_h = min(img_h, 900)
    cx, cy = IMAGE_W / 2 + rng.uniform(-60, 60), IMAGE_H / 2 + rng.uniform(-40, 40)
    jx = img_w * 0.08
    jy = img_h * 0.08
    base = [
        [cx - img_w / 2, cy - img_h / 2],
        [cx + img_w / 2, cy - img_h / 2],
        [cx + img_w / 2, cy + img_h / 2],
        [cx - img_w / 2, cy + img_h / 2],
    ]
    quad = [[x + rng.uniform(-jx, jx), y + rng.uniform(-jy, jy)] for x, y in base]
    return quad


def build_case(
    index: int,
    real_w: float,
    real_h: float,
    door_w: float,
    door_h: float,
    default_door_w: float,
    default_door_h: float,
    seed: int,
):
    rng = random.Random(seed)
    quad = make_image_quad(real_w, real_h, rng)

    real_corners = [[0, 0], [real_w, 0], [real_w, real_h], [0, real_h]]
    p_mat = cv2.getPerspectiveTransform(
        np.asarray(real_corners, dtype=np.float32),
        np.asarray(quad, dtype=np.float32),
    )
    image_corners = quad

    # Openings in real plane coordinates (metres, y down).
    door_real = [
        [0.12 * real_w, real_h - door_h],
        [0.12 * real_w + door_w, real_h - door_h],
        [0.12 * real_w + door_w, real_h],
        [0.12 * real_w, real_h],
    ]
    win_real = [
        [0.55 * real_w, 1.1],
        [0.55 * real_w + 1.5, 1.1],
        [0.55 * real_w + 1.5, 2.3],
        [0.55 * real_w, 2.3],
    ]
    wall_poly = _to_image(real_corners, p_mat)
    door_poly = _to_image(door_real, p_mat)
    win_poly = _to_image(win_real, p_mat)

    def noisy(length: float) -> float:
        return length * (1.0 + rng.uniform(-NOISE_PCT, NOISE_PCT))

    # Reference pairs in the real plane, then projected to image pixels.
    ref_door_w = _to_image(
        [[door_real[0][0], door_real[0][1]], [door_real[1][0], door_real[1][1]]],
        p_mat,
    )
    ref_door_h = _to_image(
        [[door_real[0][0], door_real[0][1]], [door_real[3][0], door_real[3][1]]],
        p_mat,
    )

    refs_measured = [
        Reference(tuple(ref_door_w[0]), tuple(ref_door_w[1]), "horizontal", noisy(door_w)),
        Reference(tuple(ref_door_h[0]), tuple(ref_door_h[1]), "vertical", noisy(door_h)),
    ]
    refs_default = [
        Reference(
            tuple(ref_door_w[0]), tuple(ref_door_w[1]), "horizontal", default_door_w
        ),
        Reference(tuple(ref_door_h[0]), tuple(ref_door_h[1]), "vertical", default_door_h),
    ]

    truth_net = real_w * real_h - (door_w * door_h + 1.5 * 1.2)
    case = {
        "index": index,
        "real_w": real_w,
        "real_h": real_h,
        "corners": image_corners,
        "wall_poly": wall_poly,
        "openings": [door_poly, win_poly],
        "refs_measured": refs_measured,
        "refs_default": refs_default,
        "truth_net": truth_net,
        "oblique": is_oblique(np.asarray(image_corners, dtype=np.float64)),
        "seed": seed,
    }
    return case


def _pct_error(value: float, truth: float) -> float:
    return (value - truth) / truth * 100.0


def evaluate(case) -> dict:
    corners = case["corners"]
    openings = case["openings"]
    truth = case["truth_net"]
    out = {}

    cal_a = calibrate_method_a(corners, case["real_w"], case["real_h"])
    out["A"] = {
        "method": "A",
        "value": net_area(corners, case["wall_poly"], cal_a, openings),
        "uncertainty": cal_a.uncertainty_x + cal_a.uncertainty_y,
    }

    cal_bm = calibrate_method_b(corners, case["refs_measured"], "B-measured")
    out["B-measured"] = {
        "method": "B-measured",
        "value": net_area(corners, case["wall_poly"], cal_bm, openings),
        "uncertainty": cal_bm.uncertainty_x + cal_bm.uncertainty_y,
    }

    cal_bd = calibrate_method_b(corners, case["refs_default"], "B-default")
    out["B-default"] = {
        "method": "B-default",
        "value": net_area(corners, case["wall_poly"], cal_bd, openings),
        "uncertainty": cal_bd.uncertainty_x + cal_bd.uncertainty_y,
    }

    if case["oblique"]:
        out["C"] = {"method": "C", "refused": True, "value": math.nan}
    else:
        cal_c = calibrate_method_c(corners, case["refs_measured"][1])
        out["C"] = {
            "method": "C",
            "value": net_area(corners, case["wall_poly"], cal_c, openings),
            "uncertainty": cal_c.uncertainty_x + cal_c.uncertainty_y,
        }

    for name, res in out.items():
        if res.get("refused"):
            continue
        res["error_pct"] = _pct_error(res["value"], truth)
    return out


CASES = [
    # (W, H, door_w, door_h, default_door_w, default_door_h, seed)
    (8.0, 6.0, 0.9, 2.1, 0.9, 2.1, 11),
    (10.0, 6.5, 0.9, 2.1, 0.9, 2.1, 22),
    (7.5, 5.5, 1.0, 2.2, 0.9, 2.1, 33),  # non-standard door vs defaults
    (12.0, 3.0, 0.9, 2.1, 0.9, 2.1, 44),
    (6.0, 9.0, 0.9, 2.1, 0.9, 2.1, 55),
]


def main() -> None:
    results = []
    print(
        f"{'#':>2} {'truth m2':>9} | {'A err%':>8} {'B-meas%':>8} "
        f"{'B-def%':>8} {'C err%':>8} | oblique"
    )
    print("-" * 68)
    b_measured_within = 0
    for i, (w, h, dw, dh, ddw, ddh, seed) in enumerate(CASES, start=1):
        case = build_case(i, w, h, dw, dh, ddw, ddh, seed)
        res = evaluate(case)
        results.append(res)
        a = res["A"]["error_pct"]
        bm = res["B-measured"]["error_pct"]
        bd = res["B-default"]["error_pct"]
        if res["C"].get("refused"):
            c_text = "refused"
        else:
            c_text = f"{res['C']['error_pct']:8.2f}"
        if abs(bm) <= 15.0:
            b_measured_within += 1
        print(
            f"{i:>2} {case['truth_net']:>9.1f} | {a:>8.2f} {bm:>8.2f} "
            f"{bd:>8.2f} {c_text:>8} | {case['oblique']}"
        )

    print("-" * 68)
    passed = b_measured_within >= 4
    print(
        f"B-measured within +/-15%: {b_measured_within}/5 "
        f"-> acceptance {'PASS' if passed else 'FAIL'}"
    )
    print("\nJSON:")
    print(json.dumps(results, indent=2, default=float))


if __name__ == "__main__":
    main()
