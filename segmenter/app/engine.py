"""The segmentation engines: the real SAM 2.1 Tiny, and a stand-in for tests.

Both take a picture and prompts (clicks and/or a box) and return, for each prompt, the best
mask as simplified polygons in the picture's own pixel coordinates.
"""

from __future__ import annotations

import hashlib
import os
import threading
from collections import OrderedDict
from dataclasses import dataclass, field

import cv2
import numpy as np
from PIL import Image

MAX_POLYGONS = 3
SIMPLIFY = 0.008  # share of the outline length: few enough corners to edit by hand, still on the edge
MIN_AREA_SHARE = 0.0004  # ignore specks smaller than this part of the picture


@dataclass
class Prompt:
    points: list[tuple[float, float, int]] = field(default_factory=list)  # x, y, 1 keep / 0 leave out
    box: tuple[float, float, float, float] | None = None


@dataclass
class Result:
    score: float
    area_frac: float
    polygons: list[list[list[float]]]  # largest first; each [[x, y], ...]


def mask_to_polygons(mask: np.ndarray) -> list[list[list[float]]]:
    """The outer outlines of a boolean mask, simplified, largest first."""
    h, w = mask.shape
    found, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    polygons = []
    for contour in sorted(found, key=cv2.contourArea, reverse=True)[:MAX_POLYGONS]:
        if cv2.contourArea(contour) < MIN_AREA_SHARE * h * w:
            continue
        eps = SIMPLIFY * cv2.arcLength(contour, True)
        approx = cv2.approxPolyDP(contour, eps, True).reshape(-1, 2)
        if len(approx) >= 3:
            polygons.append([[float(x), float(y)] for x, y in approx])
    return polygons


class FakeEngine:
    """A stand-in that draws an ellipse around the prompt, for tests and for trying the screens."""

    name = "fake"

    def load(self) -> None:
        return None

    def segment(self, image: Image.Image, prompts: list[Prompt]) -> list[Result]:
        w, h = image.size
        out = []
        for prompt in prompts:
            mask = np.zeros((h, w), np.uint8)
            if prompt.box:
                x0, y0, x1, y1 = prompt.box
                centre, axes = (int((x0 + x1) / 2), int((y0 + y1) / 2)), (max(2, int((x1 - x0) / 2)), max(2, int((y1 - y0) / 2)))
            else:
                x, y, _ = prompt.points[0]
                centre, axes = (int(x), int(y)), (max(4, w // 8), max(4, h // 8))
            cv2.ellipse(mask, centre, axes, 0, 0, 360, 1, -1)
            m = mask.astype(bool)
            out.append(Result(0.9, float(m.mean()), mask_to_polygons(m)))
        return out


class Sam2Engine:
    """SAM 2.1 Tiny through Hugging Face transformers, on the CPU."""

    name = "sam2.1-tiny"

    def __init__(self, model_name: str | None = None, threads: int | None = None, cache_size: int = 3) -> None:
        self.model_name = model_name or os.environ.get("SEGMENTER_MODEL", "facebook/sam2.1-hiera-tiny")
        self.threads = threads or int(os.environ.get("SEGMENTER_THREADS", "2"))
        self._cache: OrderedDict[str, object] = OrderedDict()
        self._cache_size = cache_size
        self._lock = threading.Lock()
        self._model = None
        self._processor = None

    def load(self) -> None:
        import torch
        from transformers import Sam2Model, Sam2Processor

        torch.set_num_threads(self.threads)
        self._processor = Sam2Processor.from_pretrained(self.model_name)
        self._model = Sam2Model.from_pretrained(self.model_name).eval()

    def _embeddings(self, image: Image.Image, key: str):
        import torch

        if key in self._cache:
            self._cache.move_to_end(key)
            return self._cache[key]
        inputs = self._processor(images=image, return_tensors="pt")
        with torch.inference_mode():
            emb = self._model.get_image_embeddings(inputs["pixel_values"])
        self._cache[key] = (emb, inputs["original_sizes"])
        while len(self._cache) > self._cache_size:
            self._cache.popitem(last=False)
        return self._cache[key]

    def segment(self, image: Image.Image, prompts: list[Prompt]) -> list[Result]:
        import torch

        key = hashlib.sha256(image.tobytes()[:2_000_000] + str(image.size).encode()).hexdigest()
        with self._lock:  # one picture at a time: the model is the bottleneck
            emb, sizes = self._embeddings(image, key)
            out = []
            for p in prompts:
                kwargs: dict = {}
                if p.points:
                    kwargs["input_points"] = [[[[x, y] for x, y, _ in p.points]]]
                    kwargs["input_labels"] = [[[lab for _, _, lab in p.points]]]
                if p.box:
                    kwargs["input_boxes"] = [[list(p.box)]]
                inputs = self._processor(images=image, return_tensors="pt", **kwargs)
                with torch.inference_mode():
                    res = self._model(
                        image_embeddings=emb,
                        input_points=inputs.get("input_points"),
                        input_labels=inputs.get("input_labels"),
                        input_boxes=inputs.get("input_boxes"),
                        multimask_output=True,
                    )
                masks = self._processor.post_process_masks(res.pred_masks.cpu(), sizes)[0][0]
                best = int(res.iou_scores[0, 0].argmax())
                m = masks[best].numpy().astype(bool)
                out.append(Result(float(res.iou_scores[0, 0, best]), float(m.mean()), mask_to_polygons(m)))
            return out


def make_engine() -> FakeEngine | Sam2Engine:
    return FakeEngine() if os.environ.get("SEGMENTER_ENGINE", "sam2") == "fake" else Sam2Engine()
