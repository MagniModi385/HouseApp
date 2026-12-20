"""The outline picture: the photo with every part drawn and numbered (plan P9.2)."""

from __future__ import annotations

import cv2
import numpy as np

# One solid colour per label (BGR); the same ones as the outline editor.
COLOURS = {
    "wall": (0x76, 0x6F, 0x0F), "custom_zone": (0xED, 0x3A, 0x7C), "window": (0xD8, 0x4D, 0x1D),
    "door": (0x0C, 0x45, 0xC2), "gate": (0x07, 0x62, 0xA1), "balcony": (0x85, 0x18, 0xBE),
    "parapet": (0x0F, 0x7C, 0x4D), "compound_wall": (0x69, 0x55, 0x47),
    "pillar": (0x3A, 0x12, 0x9F),
    "railing": (0x90, 0x6E, 0x0E), "roof_edge": (0x09, 0x45, 0xB4), "roof": (0x09, 0x45, 0xB4), "occluder": (0x26, 0x26, 0xDC),
}  # fmt: skip


def draw_overlay(
    photo_bgr: np.ndarray, parts: list[tuple[int, str, str, list[list[float]]]]
) -> np.ndarray:
    """`parts` is (number, label, geometry type, points). Returns the photo with outlines."""
    out = photo_bgr.copy()
    h, w = out.shape[:2]
    scale = max(h, w) / 1200.0
    thickness = max(1, int(round(2 * scale)))
    fill = out.copy()
    for _n, label, kind, points in parts:
        colour = COLOURS.get(label, (0, 0, 0))
        pts = np.round(np.asarray(points)).astype(np.int32).reshape(-1, 1, 2)
        if kind == "polygon":
            cv2.fillPoly(fill, [pts], colour)
    out = cv2.addWeighted(fill, 0.22, out, 0.78, 0)
    for n, label, kind, points in parts:
        colour = COLOURS.get(label, (0, 0, 0))
        pts = np.round(np.asarray(points)).astype(np.int32).reshape(-1, 1, 2)
        cv2.polylines(out, [pts], kind == "polygon", colour, thickness, cv2.LINE_AA)
        cx, cy = (int(v) for v in np.mean(np.asarray(points), axis=0))
        radius = max(9, int(11 * scale))
        cv2.circle(out, (cx, cy), radius, colour, -1, cv2.LINE_AA)
        cv2.circle(out, (cx, cy), radius, (255, 255, 255), max(1, thickness // 2), cv2.LINE_AA)
        text = str(n)
        font_scale = 0.45 * scale + 0.1
        (tw, th), _ = cv2.getTextSize(
            text, cv2.FONT_HERSHEY_SIMPLEX, font_scale, max(1, thickness // 2)
        )
        cv2.putText(out, text, (cx - tw // 2, cy + th // 2), cv2.FONT_HERSHEY_SIMPLEX, font_scale,
                    (255, 255, 255), max(1, thickness // 2), cv2.LINE_AA)  # fmt: skip
    return out
