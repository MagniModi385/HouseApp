"""Finding the parts of a house from a photo (problem statement 5.2), with open models only.

Four models take turns, each doing what it is good at:

* OWLv2 and Grounding DINO look for windows and doors (and, less reliably, balconies, pillars and
  railings) from words, and give boxes. Their boxes are merged; a box both of them found is "likely".
* Mask2Former (trained on the ADE20K scenes) outlines the whole building: that is the wall.
* SAM 2.1 (the engine the service already has) turns each box into an exact outline.

Everything returned is a suggestion: the app shows it for the user to tick, correct or throw away.
All outlines are in the pixels of the picture that was sent.
"""

from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image

from app.engine import Prompt, mask_to_polygons

logger = logging.getLogger("segmenter.finder")

DETECT_SIDE = 1280  # the detectors look at the picture at most this big
# what OWLv2 is asked for, each with the words used (a kind may be asked for in two ways).
# "roof" is not an outline of its own: its lower edge becomes the roof-edge line.
OWL_QUERIES = {
    "window": ["a window"],
    "door": ["a door"],
    "balcony": ["a balcony"],
    "pillar": ["a pillar", "a column"],
    "railing": ["a railing"],
    "gate": ["a gate"],
    "parapet": ["a parapet wall"],
    "roof": ["a roof"],
}
# the lowest OWLv2 score kept for each kind: windows and doors are reliable, the others are not
OWL_MIN = {
    "window": 0.10,
    "door": 0.10,
    "balcony": 0.30,
    "pillar": 0.30,
    "railing": 0.30,
    "gate": 0.25,
    "parapet": 0.25,
    "roof": 0.20,
}
ROOF_EDGE_MAX = 2  # at most this many roofs give an edge line
ROOF_EDGE_STEP = 24  # px between the points of the line before it is simplified
DINO_CLASSES = ("window", "door")
DINO_MIN = 0.20
MERGE_IOU = 0.5
MAX_PER_LABEL = {
    "window": 40,
    "door": 12,
    "balcony": 6,
    "pillar": 12,
    "railing": 6,
    "gate": 4,
    "parapet": 4,
    "roof": ROOF_EDGE_MAX,
}
MIN_AREA = 0.0003  # share of the picture: smaller boxes are specks
MAX_AREA = 0.35  # larger ones are not a window or a door
MAX_AREA_OF = {"roof": 0.85}  # a roof can fill most of the picture
WALL_MIN_AREA = 0.03
WALL_NOTE = "It includes the roof. Drag the top edge down to the eaves."
ROOF_EDGE_NOTE = "The lower edge of the roof. Drag the dots onto the eaves."


@dataclass
class Part:
    label: str
    score: float
    confidence: str  # "likely" or "check"
    polygon: list[list[float]]  # the points: a closed shape, or an open line when geometry is "polyline"
    note: str | None = None
    geometry: str = "polygon"


@dataclass
class _Box:
    label: str
    score: float  # on a common 0 to 1 scale, for ordering
    box: list[float]
    sources: set[str]
    raw: dict[str, float]


def iou(a: list[float], b: list[float]) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def inside_share(small: list[float], big: list[float]) -> float:
    """How much of `small` lies inside `big`."""
    ix = max(0.0, min(small[2], big[2]) - max(small[0], big[0]))
    iy = max(0.0, min(small[3], big[3]) - max(small[1], big[1]))
    area = (small[2] - small[0]) * (small[3] - small[1])
    return (ix * iy) / area if area > 0 else 0.0


def merge_boxes(candidates: list[_Box]) -> list[_Box]:
    """Greedy merge: the best box of a group stands for it, and remembers who else saw it."""
    kept: list[_Box] = []
    for cand in sorted(candidates, key=lambda c: c.score, reverse=True):
        for k in kept:
            if k.label == cand.label and iou(k.box, cand.box) >= MERGE_IOU:
                k.sources |= cand.sources
                k.raw.update({s: max(v, k.raw.get(s, 0.0)) for s, v in cand.raw.items()})
                break
        else:
            kept.append(_Box(cand.label, cand.score, cand.box, set(cand.sources), dict(cand.raw)))
    return kept


def sensible(boxes: list[_Box], size: tuple[int, int]) -> list[_Box]:
    """Drop what cannot be a window or a door: specks, huge boxes, doors wider than tall, and
    "windows" that are only the glass inside a doorway."""
    w, h = size
    total = float(w * h)
    out = []
    for b in boxes:
        bw, bh = b.box[2] - b.box[0], b.box[3] - b.box[1]
        if bw <= 1 or bh <= 1:
            continue
        share = bw * bh / total
        if share < MIN_AREA or share > MAX_AREA_OF.get(b.label, MAX_AREA):
            continue
        if b.label == "door" and bw / bh > 1.3:
            continue
        out.append(b)
    doors = [b for b in out if b.label == "door"]
    out = [
        b
        for b in out
        if not (b.label == "window" and any(inside_share(b.box, d.box) > 0.7 for d in doors))
    ]
    kept: list[_Box] = []
    for label, cap in MAX_PER_LABEL.items():
        kept += sorted((b for b in out if b.label == label), key=lambda b: b.score, reverse=True)[:cap]
    return kept


def confidence(b: _Box) -> str:
    if b.label not in ("window", "door"):
        return "check"
    if {"owl", "dino"} <= b.sources:
        return "likely"
    if b.raw.get("owl", 0.0) >= 0.25 or b.raw.get("dino", 0.0) >= 0.45:
        return "likely"
    return "check"


def box_polygon(box: list[float]) -> list[list[float]]:
    x0, y0, x1, y1 = box
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def edge_line(polygon: list[list[float]], size: tuple[int, int], edge: str) -> list[list[float]] | None:
    """One edge of a shape as an open line from left to right: for each column the shape covers, its lowest
    point (edge="bottom", the eaves of a roof) or its highest (edge="top", the handrail of a railing)."""
    w, h = size
    mask = np.zeros((h, w), np.uint8)
    cv2.fillPoly(mask, [np.round(np.array(polygon)).astype(np.int32)], 1)
    columns = np.where(mask.any(axis=0))[0]
    if len(columns) < 3 * ROOF_EDGE_STEP:
        return None
    xs = list(range(int(columns[0]), int(columns[-1]) + 1, ROOF_EDGE_STEP))
    if xs[-1] != int(columns[-1]):
        xs.append(int(columns[-1]))
    pts = []
    for x in xs:
        rows = np.where(mask[:, x])[0]
        if len(rows):
            pts.append([float(x), float(rows.max() if edge == "bottom" else rows.min())])
    if len(pts) < 2:
        return None
    eps = 0.004 * float(np.hypot(w, h))
    simple = cv2.approxPolyDP(np.array(pts, dtype=np.float32).reshape(-1, 1, 2), eps, False).reshape(-1, 2)
    return [[float(x), float(y)] for x, y in simple] if len(simple) >= 2 else None


def polygon_or_box(box: list[float], polygons: list, score: float) -> list[list[float]]:
    """The outline SAM drew, unless it is clearly not this part (then the box itself)."""
    if not polygons or score < 0.6:
        return box_polygon(box)
    pts = np.array(polygons[0], dtype=np.float32)
    area = abs(cv2.contourArea(pts))
    box_area = (box[2] - box[0]) * (box[3] - box[1])
    if box_area <= 0 or not 0.35 <= area / box_area <= 1.25:
        return box_polygon(box)
    return [[float(x), float(y)] for x, y in polygons[0]]


class FakeFinder:
    """A stand-in for tests and for trying the screens: a few parts at fixed places."""

    name = "fake-finder"

    def load(self) -> None:
        return None

    def find(self, image: Image.Image, outliner) -> list[Part]:
        w, h = image.size

        def rect(x0, y0, x1, y1):
            return box_polygon([x0 * w, y0 * h, x1 * w, y1 * h])

        return [
            Part("wall", 0.8, "check", rect(0.1, 0.2, 0.9, 0.85), WALL_NOTE),
            Part("door", 0.7, "likely", rect(0.45, 0.5, 0.55, 0.85)),
            Part("window", 0.6, "likely", rect(0.2, 0.35, 0.3, 0.5)),
            Part("window", 0.6, "likely", rect(0.7, 0.35, 0.8, 0.5)),
            Part("balcony", 0.3, "check", rect(0.3, 0.2, 0.7, 0.3)),
            Part("gate", 0.3, "check", rect(0.05, 0.6, 0.15, 0.85)),
            Part("parapet", 0.3, "check", rect(0.1, 0.15, 0.9, 0.2)),
            Part(
                "roof_edge",
                0.3,
                "check",
                [[0.1 * w, 0.2 * h], [0.5 * w, 0.18 * h], [0.9 * w, 0.2 * h]],
                ROOF_EDGE_NOTE,
                "polyline",
            ),
        ]


class PartFinder:
    """OWLv2 + Grounding DINO + Mask2Former + SAM 2.1, on the CPU."""

    name = "owlv2+grounding-dino+mask2former+sam2.1"

    def __init__(self, threads: int = 4) -> None:
        self.threads = threads
        self._lock = threading.Lock()
        self._loaded = False

    def load(self) -> None:
        import torch
        from transformers import (
            AutoImageProcessor,
            AutoModelForZeroShotObjectDetection,
            AutoProcessor,
            Mask2FormerForUniversalSegmentation,
            Owlv2ForObjectDetection,
            Owlv2Processor,
        )

        torch.set_num_threads(self.threads)
        self._owl_proc = Owlv2Processor.from_pretrained("google/owlv2-base-patch16-ensemble")
        self._owl = Owlv2ForObjectDetection.from_pretrained("google/owlv2-base-patch16-ensemble").eval()
        self._dino_proc = AutoProcessor.from_pretrained("IDEA-Research/grounding-dino-base")
        self._dino = AutoModelForZeroShotObjectDetection.from_pretrained("IDEA-Research/grounding-dino-base").eval()
        name = "facebook/mask2former-swin-large-ade-semantic"
        self._seg_proc = AutoImageProcessor.from_pretrained(name)
        self._seg = Mask2FormerForUniversalSegmentation.from_pretrained(name).eval()
        self._building_ids = [
            int(i) for i, lab in self._seg.config.id2label.items() if lab.split(",")[0] in ("building", "house")
        ]
        self._loaded = True

    # ---- the models

    def _owl_boxes(self, image: Image.Image) -> list[_Box]:
        import torch

        queries = [q for words in OWL_QUERIES.values() for q in words]
        label_of = {q: kind for kind, words in OWL_QUERIES.items() for q in words}
        inputs = self._owl_proc(text=[queries], images=image, return_tensors="pt")
        with torch.inference_mode():
            out = self._owl(**inputs)
        side = max(image.size)
        res = self._owl_proc.post_process_grounded_object_detection(
            out, threshold=min(OWL_MIN.values()), target_sizes=torch.tensor([[side, side]]), text_labels=[queries]
        )[0]
        boxes = []
        for text, score, box in zip(res["text_labels"], res["scores"], res["boxes"], strict=True):
            label = label_of.get(str(text))
            s = float(score)
            if label is None or s < OWL_MIN[label]:
                continue
            boxes.append(_Box(label, min(1.0, s / 0.3), [float(v) for v in box], {"owl"}, {"owl": s}))
        return boxes

    def _dino_boxes(self, image: Image.Image) -> list[_Box]:
        import torch

        boxes = []
        for label in DINO_CLASSES:
            inputs = self._dino_proc(images=image, text=f"a {label}.", return_tensors="pt")
            with torch.inference_mode():
                out = self._dino(**inputs)
            res = self._dino_proc.post_process_grounded_object_detection(
                out, inputs.input_ids, threshold=DINO_MIN, text_threshold=DINO_MIN, target_sizes=[image.size[::-1]]
            )[0]
            for score, box in zip(res["scores"], res["boxes"], strict=True):
                s = float(score)
                boxes.append(_Box(label, min(1.0, s / 0.5), [float(v) for v in box], {"dino"}, {"dino": s}))
        return boxes

    def _wall(self, image: Image.Image) -> list[list[float]] | None:
        import torch

        inputs = self._seg_proc(images=image, return_tensors="pt")
        with torch.inference_mode():
            out = self._seg(**inputs)
        seg = self._seg_proc.post_process_semantic_segmentation(out, target_sizes=[image.size[::-1]])[0].cpu().numpy()
        mask = np.isin(seg, self._building_ids).astype(np.uint8)
        if mask.mean() < WALL_MIN_AREA:
            return None
        count, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
        if count < 2:
            return None
        biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        polygons = mask_to_polygons(labels == biggest)
        return polygons[0] if polygons else None

    # ---- the whole job

    def find(self, image: Image.Image, outliner) -> list[Part]:
        with self._lock:
            started = time.monotonic()
            scale = min(1.0, DETECT_SIDE / max(image.size))
            small = image.resize((round(image.width * scale), round(image.height * scale))) if scale < 1 else image
            back = 1.0 / scale

            candidates = self._owl_boxes(small) + self._dino_boxes(small)
            merged = merge_boxes(candidates)
            for b in merged:
                b.box = [v * back for v in b.box]
            boxes = sensible(merged, image.size)

            wall = self._wall(small)
            parts: list[Part] = []
            if wall:
                parts.append(
                    Part("wall", 0.5, "check", [[x * back, y * back] for x, y in wall], WALL_NOTE)
                )
            if boxes:
                results = outliner.segment(image, [Prompt([], tuple(b.box)) for b in boxes])
                for b, r in zip(boxes, results, strict=True):
                    shape = polygon_or_box(b.box, r.polygons, r.score)
                    if b.label == "roof":
                        # a roof is not outlined itself: its lower edge (the eaves) is the part
                        line = edge_line(shape, image.size, "bottom") if r.polygons and r.score >= 0.6 else None
                        if line:
                            parts.append(Part("roof_edge", round(b.score, 3), "check", line, ROOF_EDGE_NOTE, "polyline"))
                    elif b.label == "railing":
                        line = edge_line(shape, image.size, "top") if r.polygons and r.score >= 0.6 else None
                        if line:
                            parts.append(Part("railing", round(b.score, 3), "check", line, None, "polyline"))
                        else:
                            parts.append(Part("railing", round(b.score, 3), "check", shape))
                    else:
                        parts.append(Part(b.label, round(b.score, 3), confidence(b), shape))
            order = {"wall": 0, "door": 1, "window": 2, "gate": 3, "balcony": 4, "pillar": 5, "railing": 6, "roof_edge": 7}
            parts.sort(key=lambda p: (order.get(p.label, 3), -p.score))
            logger.info("found %d parts in %.1fs", len(parts), time.monotonic() - started)
            return parts


def make_finder(engine_name: str):
    import os

    mode = os.environ.get("SEGMENTER_FINDER", "on")
    if mode == "off":
        return None
    if engine_name == "fake" or mode == "fake":
        return FakeFinder()
    return PartFinder(threads=int(os.environ.get("SEGMENTER_THREADS", "2")))
