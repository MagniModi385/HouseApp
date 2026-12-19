"""The client of the segmentation service (ADR-001). The service lives on its own machine."""

from __future__ import annotations

import json
import logging
import time
from dataclasses import dataclass

import httpx

from app.config import Settings, get_settings

logger = logging.getLogger("houseapp.segmenter")
HEALTH_CACHE_SECONDS = 15.0
FIND_TIMEOUT_SECONDS = 180.0  # several models on a CPU: much slower than a click
_health: tuple[float, dict | None] | None = None


class SegmenterUnavailable(Exception):
    """Not set up, switched off, too slow or broken: the user draws by hand instead."""


class SegmenterRefused(Exception):
    """The service understood the request and said no (bad click, bad picture)."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


@dataclass
class SegmentResult:
    score: float
    area_frac: float
    polygons: list[list[list[float]]]


@dataclass
class FoundPart:
    label: str
    score: float
    confidence: str  # "likely" or "check"
    polygon: list[list[float]]
    note: str | None
    geometry: str = "polygon"  # or "polyline": an open line (railings, roof edges)


@dataclass
class FindResult:
    parts: list[FoundPart]
    seconds: float
    engine: str


class SegmenterClient:
    def __init__(
        self,
        url: str,
        token: str,
        timeout: float = 90.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._url = url.rstrip("/")
        self._headers = {"Authorization": f"Bearer {token}"} if token else {}
        self._client = httpx.Client(timeout=timeout, transport=transport)

    def health(self) -> dict | None:
        """What the service says about itself, or None when it does not answer."""
        try:
            r = self._client.get(f"{self._url}/health", timeout=3.0)
            body = r.json()
            return body if r.status_code == 200 and body.get("status") == "ok" else None
        except (httpx.HTTPError, ValueError):
            return None

    def healthy(self) -> bool:
        return self.health() is not None

    def find_parts(self, jpeg: bytes) -> FindResult:
        try:
            r = self._client.post(
                f"{self._url}/v1/find-parts",
                files={"image": ("photo.jpg", jpeg, "image/jpeg")},
                headers=self._headers,
                timeout=FIND_TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as exc:
            raise SegmenterUnavailable(
                f"the segmentation service could not be reached: {exc.__class__.__name__}"
            ) from exc
        if r.status_code in (422, 413):
            raise SegmenterRefused(r.json().get("detail", "the request was refused"))
        if r.status_code in (401, 403):
            raise SegmenterUnavailable("the segmentation service refused our key")
        if r.status_code >= 400:
            raise SegmenterUnavailable(f"the segmentation service answered {r.status_code}")
        try:
            body = r.json()
            return FindResult(
                parts=[
                    FoundPart(
                        str(x["label"]),
                        float(x["score"]),
                        str(x["confidence"]),
                        x["polygon"],
                        x.get("note"),
                        "polyline" if x.get("geometry_type") == "polyline" else "polygon",
                    )
                    for x in body["parts"]
                ],
                seconds=float(body.get("seconds", 0.0)),
                engine=str(body.get("engine", "")),
            )
        except (ValueError, KeyError, TypeError) as exc:
            raise SegmenterUnavailable(
                "the segmentation service gave an unreadable answer"
            ) from exc

    def segment(self, jpeg: bytes, prompts: list[dict]) -> list[SegmentResult]:
        try:
            r = self._client.post(
                f"{self._url}/v1/segment",
                files={"image": ("photo.jpg", jpeg, "image/jpeg")},
                data={"prompts": json.dumps({"prompts": prompts})},
                headers=self._headers,
            )
        except httpx.HTTPError as exc:
            raise SegmenterUnavailable(
                f"the segmentation service could not be reached: {exc.__class__.__name__}"
            ) from exc
        if r.status_code in (422, 413):
            raise SegmenterRefused(r.json().get("detail", "the request was refused"))
        if r.status_code in (401, 403):
            raise SegmenterUnavailable("the segmentation service refused our key")
        if r.status_code >= 400:
            raise SegmenterUnavailable(f"the segmentation service answered {r.status_code}")
        try:
            body = r.json()
            return [
                SegmentResult(float(x["score"]), float(x["area_frac"]), x["polygons"])
                for x in body["results"]
            ]
        except (ValueError, KeyError, TypeError) as exc:
            raise SegmenterUnavailable(
                "the segmentation service gave an unreadable answer"
            ) from exc


def get_segmenter(settings: Settings | None = None) -> SegmenterClient | None:
    s = settings or get_settings()
    if not s.segmenter_url:
        return None
    return SegmenterClient(s.segmenter_url, s.segmenter_token, s.segmenter_timeout_seconds)


def segmenter_dependency() -> SegmenterClient | None:
    """For routes (and for tests to replace): the client, or None when not set up."""
    return get_segmenter()


def _cached_health(client: SegmenterClient | None) -> dict | None:
    global _health
    if client is None:
        return None
    now = time.monotonic()
    if _health is not None and now - _health[0] < HEALTH_CACHE_SECONDS:
        return _health[1]
    body = client.health()
    _health = (now, body)
    return body


def is_available(client: SegmenterClient | None) -> bool:
    """Is the service answering? Cached briefly so the screens can ask often."""
    return _cached_health(client) is not None


def can_find_parts(client: SegmenterClient | None) -> bool:
    """Is the service answering with its part finder loaded?"""
    body = _cached_health(client)
    return body is not None and body.get("finder") == "ready"


def clear_health_cache() -> None:
    global _health
    _health = None
