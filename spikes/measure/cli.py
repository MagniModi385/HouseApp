"""One-command CLI for the P0.4 measurement spike.

Reads a JSON spec (corners, calibration, outlines) and prints net wall area.
Useful once real ground-truth fixtures (P0.2) exist.

Example spec:
{
  "corners": [[0,0],[800,0],[800,600],[0,600]],
  "calibration": {
    "method": "B-measured",
    "references": [
      {"p1": [100,500], "p2": [250,500], "axis": "horizontal", "length_m": 0.9},
      {"p1": [100,500], "p2": [100,200], "axis": "vertical", "length_m": 2.1}
    ]
  },
  "wall": [[0,0],[800,0],[800,600],[0,600]],
  "openings": [[[100,500],[250,500],[250,290],[100,290]]]
}

Run:  uv run python cli.py spec.json
"""

from __future__ import annotations

import json
import sys

from measure import (
    Reference,
    calibrate_method_a,
    calibrate_method_b,
    calibrate_method_c,
    net_area,
    uncertainty_band,
)


def main(path: str) -> None:
    with open(path) as f:
        spec = json.load(f)

    corners = spec["corners"]
    config = spec["calibration"]
    method = config["method"]

    if method == "A":
        cal = calibrate_method_a(corners, config["width_m"], config["height_m"])
    elif method in ("B-measured", "B-default"):
        refs = [
            Reference(tuple(r["p1"]), tuple(r["p2"]), r["axis"], r["length_m"])
            for r in config["references"]
        ]
        cal = calibrate_method_b(corners, refs, method)
    elif method == "C":
        r = config["reference"]
        cal = calibrate_method_c(
            corners, Reference(tuple(r["p1"]), tuple(r["p2"]), r["axis"], r["length_m"])
        )
    else:
        raise SystemExit(f"unknown method: {method}")

    area = net_area(corners, spec["wall"], cal, spec.get("openings", []))
    low, high = uncertainty_band(area, cal)
    print(
        json.dumps(
            {
                "method": cal.method,
                "scale_x": cal.scale_x,
                "scale_y": cal.scale_y,
                "net_area_m2": area,
                "band_m2": [low, high],
                "uncertainty_pct": cal.area_band * 100.0,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: python cli.py spec.json")
    main(sys.argv[1])
