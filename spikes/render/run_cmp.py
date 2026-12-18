"""Run the Level 1 / Level 2 code render on CMP Facade images (P0.6).

Usage (from anywhere):
  python run_cmp.py <cmp_parquet_or_zip_dir> <output_dir> [image_index ...]

Reads the Hugging Face mirror parquet of the CMP Facade Database
(rectified facades + label maps). Label ids (checked against the images):
1 background, 2 facade, 3 window, 4 door, 5 cornice, 6 sill, 7 balcony,
8 blind, 9 deco, 10 molding, 11 pillar, 12 shop.

The photos are rectified, so texture size uses an assumed facade width of
ASSUMED_FACADE_WIDTH_M. Real scale comes from the calibration in plan 5.4.
"""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import pyarrow.parquet as pq
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from render import Region, RenderStats, paint_material, render, tile_material  # noqa: E402

ASSUMED_FACADE_WIDTH_M = 12.0
FACADE, WINDOW = 2, 3


def load_rows(parquet_path: Path):
    for row in pq.ParquetFile(parquet_path).read().to_pylist():
        img = np.array(Image.open(io.BytesIO(row["pixel_values"]["bytes"])).convert("RGB"))[..., ::-1]
        lab = np.array(Image.open(io.BytesIO(row["label"]["bytes"])))
        yield np.ascontiguousarray(img), lab


def pick(rows, count=3):
    scored = []
    for i, (img, lab) in enumerate(rows):
        share = lambda k: float((lab == k).mean())  # noqa: E731
        if share(FACADE) > 0.30 and share(WINDOW) > 0.08 and share(1) < 0.30:
            scored.append((share(FACADE) + share(WINDOW), i))
    return [i for _, i in sorted(scored, reverse=True)[:count]]


def invalid_border_region(img: np.ndarray) -> np.ndarray:
    """Fill left by the rectification (flat grey or black) that touches the image border."""
    fill = (img.max(axis=2) <= 8) | np.all(img == 128, axis=2)
    count, comp = cv2.connectedComponents(fill.astype(np.uint8), connectivity=4)
    touching = set(np.unique(np.concatenate([comp[0], comp[-1], comp[:, 0], comp[:, -1]]))) - {0}
    return np.isin(comp, list(touching)) if touching else np.zeros_like(fill)


def facade_px_per_m(mask: np.ndarray) -> float:
    cols = np.where(mask.any(axis=0))[0]
    return float(cols.max() - cols.min() + 1) / ASSUMED_FACADE_WIDTH_M


def label(img: np.ndarray, text: str) -> np.ndarray:
    out = img.copy()
    cv2.rectangle(out, (0, 0), (out.shape[1], 34), (0, 0, 0), -1)
    cv2.putText(out, text, (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2, cv2.LINE_AA)
    return out


def main() -> None:
    parquet_path, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = list(load_rows(parquet_path))
    indices = [int(a) for a in sys.argv[3:]] or pick(rows)
    print("images:", indices)
    report = []
    for idx in indices:
        img, lab = rows[idx]
        h, w = lab.shape
        wall = (lab == FACADE) & ~invalid_border_region(img)
        ppm = facade_px_per_m(wall)
        materials = [
            paint_material("paint beige", (170, 200, 225), (h, w)),
            tile_material("tile 600x300 grey-brown", (h, w), ppm, 0.6, 0.3, 0.005, (110, 125, 140), brick_offset=True, seed=1),
            tile_material("brick 230x75 red", (h, w), ppm, 0.23, 0.075, 0.010, (60, 70, 170), (190, 190, 190), brick_offset=True, seed=2),
        ]
        panels = [label(img, f"original #{idx}")]
        for mat in materials:
            row_panels = []
            for level in (1, 2):
                stats = RenderStats()
                out = render(img, [Region(wall, mat)], level=level, stats=stats)
                report.append(
                    {
                        "image": idx,
                        "material": mat.name,
                        "level": level,
                        "seconds": round(stats.seconds, 3),
                        "lightness_corr": {k: round(v, 3) for k, v in stats.lightness_corr.items()},
                        "outside_unchanged": round(stats.outside_unchanged, 5),
                    }
                )
                row_panels.append(label(out, f"{mat.name} L{level}"))
            panels.extend(row_panels)
        # grid: original + (L1, L2) per material -> 7 panels; lay out 4 columns
        while len(panels) % 4:
            panels.append(np.zeros_like(panels[0]))
        rows_img = [np.concatenate(panels[i : i + 4], axis=1) for i in range(0, len(panels), 4)]
        grid = np.concatenate(rows_img, axis=0)
        cv2.imwrite(str(out_dir / f"cmp_{idx:03d}_grid.png"), grid)
        # full-size L2 of the first texture for close inspection
        crop = render(img, [Region(wall, materials[1])], level=2)
        cv2.imwrite(str(out_dir / f"cmp_{idx:03d}_tile_L2.png"), np.concatenate([img, crop], axis=1))
    (out_dir / "report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
