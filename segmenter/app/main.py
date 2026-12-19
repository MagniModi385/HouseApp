"""The segmentation service (ADR-001): one private endpoint the app calls.

POST /v1/segment      multipart: `image` (JPEG or PNG) and `prompts` (JSON text)
POST /v1/find-parts   multipart: `image`; finds walls, windows, doors... and outlines them (finder.py)
GET  /health          no key needed; says whether the models are loaded

Guardrails: a shared secret on every request, a limit on picture size and number of prompts,
prompts must lie inside the picture, one picture is worked on at a time, and no picture is kept
on disk. The service is meant to be reachable only from the app's machine.
"""

from __future__ import annotations

import hmac
import io
import json
import logging
import os
import threading
import time
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field, ValidationError

from app.engine import Prompt, make_engine
from app.finder import make_finder

logger = logging.getLogger("segmenter")
MAX_BYTES = int(float(os.environ.get("SEGMENTER_MAX_MB", "10")) * 1_000_000)
MAX_SIDE = 4096
MAX_PROMPTS = 64
MAX_POINTS = 20
Image.MAX_IMAGE_PIXELS = MAX_SIDE * MAX_SIDE

state: dict = {"engine": None, "loaded": False, "finder": None, "finder_status": "off"}


class PointIn(BaseModel):
    x: float
    y: float
    label: int = Field(default=1, ge=0, le=1)


class PromptIn(BaseModel):
    points: list[PointIn] = Field(default_factory=list, max_length=MAX_POINTS)
    box: tuple[float, float, float, float] | None = None


class PromptsIn(BaseModel):
    prompts: list[PromptIn] = Field(min_length=1, max_length=MAX_PROMPTS)


@asynccontextmanager
async def lifespan(_: FastAPI):
    token = os.environ.get("SEGMENTER_TOKEN", "")
    if not token and os.environ.get("SEGMENTER_ALLOW_NO_TOKEN") != "1":
        raise RuntimeError("SEGMENTER_TOKEN must be set (or SEGMENTER_ALLOW_NO_TOKEN=1 for a local test)")
    engine = make_engine()
    await run_in_threadpool(engine.load)
    state.update(engine=engine, loaded=True)
    logger.info("segmentation engine %s loaded", engine.name)
    # the part finder has several larger models (and downloads them the first time): load it in the
    # background so the service answers click-or-box requests at once
    finder = make_finder(engine.name)
    if finder is not None:
        state.update(finder=finder, finder_status="loading")

        def load_finder() -> None:
            try:
                finder.load()
                state["finder_status"] = "ready"
                logger.info("part finder %s loaded", finder.name)
            except Exception:  # noqa: BLE001 - the service still works without it
                logger.exception("the part finder could not be loaded")
                state["finder_status"] = "error"

        threading.Thread(target=load_finder, name="finder-load", daemon=True).start()
    yield


app = FastAPI(title="HouseApp segmentation", version="0.1.0", lifespan=lifespan)


def require_token(authorization: str | None = Header(default=None)) -> None:
    expected = os.environ.get("SEGMENTER_TOKEN", "")
    if not expected:
        return  # only possible with SEGMENTER_ALLOW_NO_TOKEN=1
    given = (authorization or "").removeprefix("Bearer ").strip()
    if not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(401, "invalid token")


@app.get("/health")
def health() -> dict:
    engine = state["engine"]
    return {
        "status": "ok" if state["loaded"] else "loading",
        "engine": engine.name if engine else None,
        "finder": state["finder_status"],
    }


@app.post("/v1/segment", dependencies=[Depends(require_token)])
async def segment(image: UploadFile = File(...), prompts: str = Form(...)) -> dict:
    data = await image.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "the picture is too large")
    try:
        parsed = PromptsIn.model_validate(json.loads(prompts))
    except (json.JSONDecodeError, ValidationError) as exc:
        raise HTTPException(422, f"bad prompts: {exc.__class__.__name__}") from exc
    try:
        picture = Image.open(io.BytesIO(data))
        picture.load()
        picture = picture.convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "the picture could not be read") from exc
    w, h = picture.size
    if max(w, h) > MAX_SIDE:
        raise HTTPException(413, "the picture is too large")

    engine_prompts: list[Prompt] = []
    for p in parsed.prompts:
        if not p.points and p.box is None:
            raise HTTPException(422, "each prompt needs a click or a box")
        for pt in p.points:
            if not (0 <= pt.x <= w and 0 <= pt.y <= h):
                raise HTTPException(422, "a click lies outside the picture")
        if p.box is not None:
            x0, y0, x1, y1 = p.box
            if not (0 <= x0 < x1 <= w and 0 <= y0 < y1 <= h):
                raise HTTPException(422, "the box is not inside the picture")
        engine_prompts.append(
            Prompt([(pt.x, pt.y, pt.label) for pt in p.points], tuple(p.box) if p.box else None)
        )

    results = await run_in_threadpool(state["engine"].segment, picture, engine_prompts)
    return {
        "width": w,
        "height": h,
        "engine": state["engine"].name,
        "results": [
            {"score": r.score, "area_frac": r.area_frac, "polygons": r.polygons} for r in results
        ],
    }


@app.post("/v1/find-parts", dependencies=[Depends(require_token)])
async def find_parts(image: UploadFile = File(...)) -> dict:
    if state["finder_status"] != "ready":
        raise HTTPException(503, f"the part finder is {state['finder_status']}")
    data = await image.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "the picture is too large")
    try:
        picture = Image.open(io.BytesIO(data))
        picture.load()
        picture = picture.convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "the picture could not be read") from exc
    w, h = picture.size
    if max(w, h) > MAX_SIDE:
        raise HTTPException(413, "the picture is too large")
    started = time.monotonic()
    parts = await run_in_threadpool(state["finder"].find, picture, state["engine"])
    return {
        "width": w,
        "height": h,
        "engine": state["finder"].name,
        "seconds": round(time.monotonic() - started, 1),
        "parts": [
            {
                "label": p.label,
                "score": p.score,
                "confidence": p.confidence,
                "note": p.note,
                "polygon": p.polygon,
                "geometry_type": p.geometry,
            }
            for p in parts
        ],
    }
