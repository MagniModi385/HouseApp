from __future__ import annotations

import json

from app.ai.providers.base import ProviderUnavailable, VisionProvider
from app.ai.providers.fake import FakeVisionProvider
from app.ai.providers.openai_compat import OpenAICompatVision
from app.config import Settings, get_settings


def get_vision_provider(settings: Settings | None = None) -> VisionProvider:
    s = settings or get_settings()
    if s.ai_vision_provider == "fake":
        return FakeVisionProvider()
    if s.ai_vision_provider == "openai_compat":
        if not s.ai_vision_base_url or not s.ai_vision_model:
            raise ProviderUnavailable(
                "AI_VISION_BASE_URL and AI_VISION_MODEL must be set", retryable=False
            )
        try:
            extra = json.loads(s.ai_vision_extra_body) if s.ai_vision_extra_body.strip() else {}
        except json.JSONDecodeError as exc:
            raise ProviderUnavailable(
                "AI_VISION_EXTRA_BODY is not valid JSON", retryable=False
            ) from exc
        if not isinstance(extra, dict):
            raise ProviderUnavailable("AI_VISION_EXTRA_BODY must be a JSON object", retryable=False)
        try:
            headers = (
                json.loads(s.ai_vision_extra_headers) if s.ai_vision_extra_headers.strip() else {}
            )
        except json.JSONDecodeError as exc:
            raise ProviderUnavailable(
                "AI_VISION_EXTRA_HEADERS is not valid JSON", retryable=False
            ) from exc
        if not isinstance(headers, dict):
            raise ProviderUnavailable(
                "AI_VISION_EXTRA_HEADERS must be a JSON object", retryable=False
            )
        return OpenAICompatVision(
            base_url=s.ai_vision_base_url,
            model=s.ai_vision_model,
            api_key=s.ai_vision_api_key,
            timeout=s.ai_vision_timeout_seconds,
            json_mode=s.ai_vision_json_mode,
            price_in_per_m=s.ai_vision_price_in_per_m,
            price_out_per_m=s.ai_vision_price_out_per_m,
            image_first=s.ai_vision_image_first,
            extra_body=extra,
            send_long_side=s.ai_vision_send_long_side,
            extra_headers={str(k): str(v) for k, v in headers.items()},
        )
    raise ProviderUnavailable(
        f"unknown AI_VISION_PROVIDER {s.ai_vision_provider!r} (use fake or openai_compat)",
        retryable=False,
    )
