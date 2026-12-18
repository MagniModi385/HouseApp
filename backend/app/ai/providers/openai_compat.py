"""One adapter for any OpenAI-style chat endpoint that accepts images.

That covers DeepSeek, Gemini (OpenAI-compatible mode), Groq, OpenRouter and local servers
such as Ollama or LM Studio, so the choice of model (ADR-003) is configuration only.
"""

from __future__ import annotations

import base64
import io
import logging
import time

import httpx
from PIL import Image

from app.ai.providers.base import (
    SYSTEM_PROMPT,
    USER_PROMPT,
    BadAnswer,
    ProviderError,
    ProviderUnavailable,
    VisionResult,
    parse_vision_answer,
)

logger = logging.getLogger("houseapp.vision")

SEND_LONG_SIDE = 1280  # smaller pictures cost fewer tokens and are enough for this check


def _shrink(jpeg: bytes, long_side: int = SEND_LONG_SIDE) -> bytes:
    img = Image.open(io.BytesIO(jpeg))
    if max(img.size) <= long_side:
        return jpeg
    img.thumbnail((long_side, long_side), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    img.convert("RGB").save(out, format="JPEG", quality=85)
    return out.getvalue()


class OpenAICompatVision:
    name = "openai_compat"

    def __init__(
        self,
        base_url: str,
        model: str,
        api_key: str = "",
        timeout: float = 60.0,
        json_mode: bool = True,
        price_in_per_m: float = 0.0,
        price_out_per_m: float = 0.0,
        image_first: bool = False,
        extra_body: dict | None = None,
        send_long_side: int = SEND_LONG_SIDE,
        extra_headers: dict[str, str] | None = None,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.model = model
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._headers.update(extra_headers or {})
        self._json_mode = json_mode
        self._image_first = image_first
        self._extra_body = extra_body or {}
        self._long_side = send_long_side
        self._price_in = price_in_per_m
        self._price_out = price_out_per_m
        self._client = httpx.Client(timeout=timeout, transport=transport)

    def _payload(self, jpeg: bytes) -> dict:
        image = base64.b64encode(_shrink(jpeg, self._long_side)).decode()
        text_part = {"type": "text", "text": USER_PROMPT}
        image_part = {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image}"}}
        # Text first suits most providers (DeepSeek asks for it); some small models want
        # the image first.
        content = [image_part, text_part] if self._image_first else [text_part, image_part]
        payload: dict = {
            "model": self.model,
            "temperature": 0,
            "max_tokens": 700,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": content},
            ],
        }
        if self._json_mode:
            payload["response_format"] = {"type": "json_object"}
        payload.update(self._extra_body)
        return payload

    def _post(self, payload: dict) -> dict:
        try:
            response = self._client.post(self._url, json=payload, headers=self._headers)
        except httpx.HTTPError as exc:
            raise ProviderUnavailable(
                f"the vision service could not be reached: {exc.__class__.__name__}"
            ) from exc
        if response.status_code == 429 or response.status_code >= 500:
            raise ProviderUnavailable(f"the vision service answered {response.status_code}")
        if response.status_code in (400, 422) and "response_format" in payload:
            # Some servers don't know JSON mode: ask again without it.
            self._json_mode = False
            payload = {k: v for k, v in payload.items() if k != "response_format"}
            return self._post(payload)
        if response.status_code >= 400:
            raise ProviderUnavailable(
                f"the vision service refused the request ({response.status_code}); "
                "check the base URL, model name and key",
                retryable=False,
            )
        try:
            return response.json()
        except ValueError as exc:
            raise BadAnswer("the reply is not JSON") from exc

    def check_image(self, jpeg: bytes) -> VisionResult:
        payload = self._payload(jpeg)
        started = time.monotonic()
        last_error: ProviderError | None = None
        for _attempt in range(2):  # one retry when the answer can't be parsed
            body = self._post(payload)
            usage = body.get("usage") or {}
            try:
                content = body["choices"][0]["message"]["content"]
                check = parse_vision_answer(content if isinstance(content, str) else "")
            except (KeyError, IndexError, TypeError) as exc:
                last_error = BadAnswer("the reply has no message")
                logger.warning("vision reply had no message: %s", exc.__class__.__name__)
                continue
            except BadAnswer as exc:
                last_error = exc
                continue
            tokens_in = usage.get("prompt_tokens")
            tokens_out = usage.get("completion_tokens")
            cost = (tokens_in or 0) * self._price_in / 1e6 + (
                tokens_out or 0
            ) * self._price_out / 1e6
            return VisionResult(
                check=check,
                provider=self.name,
                model=self.model,
                latency_ms=int((time.monotonic() - started) * 1000),
                input_tokens=tokens_in,
                output_tokens=tokens_out,
                cost_usd=cost,
            )
        raise last_error or BadAnswer("no usable answer")
