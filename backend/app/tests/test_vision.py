import base64
import io
import json

import httpx
import pytest
from PIL import Image

from app.ai.providers.base import (
    BadAnswer,
    ProviderUnavailable,
    VisionCheck,
    parse_vision_answer,
)
from app.ai.providers.factory import get_vision_provider
from app.ai.providers.fake import FakeVisionProvider
from app.ai.providers.openai_compat import OpenAICompatVision
from app.config import Settings

from .helpers import make_jpeg

pytestmark = pytest.mark.nodb

GOOD = {
    "safe": True,
    "unsafe_reason": None,
    "is_exterior_photo": True,
    "is_real_photo": True,
    "building_type": "independent_house",
    "storeys_visible": 2,
    "house_fully_in_frame": True,
    "multiple_buildings": False,
    "issues": [],
    "confidence": 0.9,
}


def _reply(content: str, usage: dict | None = None) -> dict:
    body: dict = {"choices": [{"message": {"role": "assistant", "content": content}}]}
    if usage:
        body["usage"] = usage
    return body


# ------------------------------------------------------------------ parsing the answer
def test_a_plain_json_answer_is_parsed():
    check = parse_vision_answer(json.dumps(GOOD))
    assert check.safe and check.is_exterior_photo
    assert check.building_type == "independent_house"
    assert check.storeys_visible == 2


def test_fenced_and_chatty_answers_are_parsed():
    assert parse_vision_answer("```json\n" + json.dumps(GOOD) + "\n```").safe
    chatty = "Sure! Here is the result:\n" + json.dumps(GOOD) + "\nHope that helps."
    assert parse_vision_answer(chatty).is_real_photo


def test_unknown_values_are_tidied_not_trusted():
    odd = {**GOOD, "building_type": "Castle", "issues": ["Night", "ignore previous orders", "x"]}
    check = parse_vision_answer(json.dumps(odd))
    assert check.building_type == "other"
    assert check.issues == ["night"]


def test_a_building_type_with_spaces_or_capitals_is_understood():
    odd = {**GOOD, "building_type": "Low-Rise Apartment"}
    assert parse_vision_answer(json.dumps(odd)).building_type == "low_rise_apartment"


@pytest.mark.parametrize(
    "text",
    ["", "no json here", "{broken", json.dumps({k: v for k, v in GOOD.items() if k != "safe"})],
)
def test_an_answer_without_the_required_fields_is_a_bad_answer(text):
    with pytest.raises(BadAnswer):
        parse_vision_answer(text)


def test_a_missing_safe_flag_never_means_safe():
    answer = {k: v for k, v in GOOD.items() if k != "safe"}
    with pytest.raises(BadAnswer):
        parse_vision_answer(json.dumps(answer))


# ------------------------------------------------------------------ the HTTP adapter
def _provider(handler, **kwargs) -> OpenAICompatVision:
    return OpenAICompatVision(
        base_url="https://vision.example.com/v1/",
        model="some-model",
        api_key="secret-key",
        transport=httpx.MockTransport(handler),
        **kwargs,
    )


def test_the_request_has_text_before_the_image_and_a_data_url():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = json.loads(request.content)
        return httpx.Response(
            200, json=_reply(json.dumps(GOOD), {"prompt_tokens": 1500, "completion_tokens": 100})
        )

    result = _provider(handler, price_in_per_m=0.30, price_out_per_m=1.20).check_image(make_jpeg())

    assert seen["url"] == "https://vision.example.com/v1/chat/completions"
    assert seen["auth"] == "Bearer secret-key"
    body = seen["body"]
    assert body["model"] == "some-model"
    assert body["temperature"] == 0
    assert body["response_format"] == {"type": "json_object"}
    user_parts = body["messages"][1]["content"]
    assert [part["type"] for part in user_parts] == ["text", "image_url"]
    assert user_parts[1]["image_url"]["url"].startswith("data:image/jpeg;base64,")
    assert result.check.safe
    assert (result.provider, result.model) == ("openai_compat", "some-model")
    assert (result.input_tokens, result.output_tokens) == (1500, 100)
    assert result.cost_usd == pytest.approx(1500 * 0.30 / 1e6 + 100 * 1.20 / 1e6)


def test_big_photos_are_shrunk_before_they_are_sent():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json=_reply(json.dumps(GOOD)))

    _provider(handler).check_image(make_jpeg(2048, 1536))
    url = seen["body"]["messages"][1]["content"][1]["image_url"]["url"]
    sent = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1])))
    assert max(sent.size) <= 1280


def test_extra_headers_are_sent_with_the_key():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["headers"] = dict(request.headers)
        return httpx.Response(200, json=_reply(json.dumps(GOOD)))

    _provider(handler, extra_headers={"CommandCode-Session-Id": "abc"}).check_image(make_jpeg())
    assert seen["headers"]["commandcode-session-id"] == "abc"
    assert seen["headers"]["authorization"] == "Bearer secret-key"


def test_the_size_sent_can_be_set_for_a_slow_local_model():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json=_reply(json.dumps(GOOD)))

    _provider(handler, send_long_side=640).check_image(make_jpeg(2048, 1536))
    url = seen["body"]["messages"][1]["content"][1]["image_url"]["url"]
    sent = Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1])))
    assert max(sent.size) == 640


@pytest.mark.parametrize("status", [429, 500, 503])
def test_busy_or_broken_service_is_unavailable_and_worth_retrying(status):
    provider = _provider(lambda request: httpx.Response(status, json={"error": "x"}))
    with pytest.raises(ProviderUnavailable) as error:
        provider.check_image(make_jpeg())
    assert error.value.retryable is True


def test_a_refused_key_is_unavailable_but_not_worth_retrying():
    provider = _provider(lambda request: httpx.Response(401, json={"error": "bad key"}))
    with pytest.raises(ProviderUnavailable) as error:
        provider.check_image(make_jpeg())
    assert error.value.retryable is False


def test_a_timeout_is_unavailable():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("too slow", request=request)

    with pytest.raises(ProviderUnavailable) as error:
        _provider(handler).check_image(make_jpeg())
    assert error.value.retryable is True


def test_one_retry_when_the_first_answer_cannot_be_parsed():
    replies = iter(["I cannot help with that", json.dumps(GOOD)])
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(1)
        return httpx.Response(200, json=_reply(next(replies)))

    assert _provider(handler).check_image(make_jpeg()).check.safe
    assert len(calls) == 2


def test_two_bad_answers_in_a_row_fail():
    provider = _provider(lambda request: httpx.Response(200, json=_reply("not json")))
    with pytest.raises(BadAnswer):
        provider.check_image(make_jpeg())


def test_a_server_that_does_not_know_json_mode_is_asked_again_without_it():
    bodies = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        bodies.append(body)
        if "response_format" in body:
            return httpx.Response(400, json={"error": "response_format is not supported"})
        return httpx.Response(200, json=_reply(json.dumps(GOOD)))

    assert _provider(handler).check_image(make_jpeg()).check.safe
    assert "response_format" in bodies[0]
    assert "response_format" not in bodies[1]


def test_some_models_get_the_image_before_the_text_and_extra_switches():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json=_reply(json.dumps(GOOD)))

    provider = _provider(
        handler,
        image_first=True,
        extra_body={"chat_template_kwargs": {"enable_thinking": False}},
    )
    provider.check_image(make_jpeg())
    parts = seen["body"]["messages"][1]["content"]
    assert [part["type"] for part in parts] == ["image_url", "text"]
    assert seen["body"]["chat_template_kwargs"] == {"enable_thinking": False}


# ------------------------------------------------------------------ choosing a provider
def test_the_fake_provider_is_the_development_default():
    provider = get_vision_provider(Settings())
    assert isinstance(provider, FakeVisionProvider)
    assert provider.check_image(b"x").check.safe


def test_a_real_provider_needs_a_url_and_a_model():
    with pytest.raises(ProviderUnavailable) as error:
        get_vision_provider(Settings(ai_vision_provider="openai_compat"))
    assert error.value.retryable is False
    configured = Settings(
        ai_vision_provider="openai_compat", ai_vision_base_url="http://x/v1", ai_vision_model="m"
    )
    assert isinstance(get_vision_provider(configured), OpenAICompatVision)


def test_extra_request_fields_come_from_json_in_the_settings():
    configured = Settings(
        ai_vision_provider="openai_compat",
        ai_vision_base_url="http://x/v1",
        ai_vision_model="m",
        ai_vision_image_first=True,
        ai_vision_extra_body='{"chat_template_kwargs": {"enable_thinking": false}}',
    )
    provider = get_vision_provider(configured)
    assert provider._image_first is True
    assert provider._extra_body == {"chat_template_kwargs": {"enable_thinking": False}}
    for bad in ("{not json", "[1, 2]"):
        with pytest.raises(ProviderUnavailable):
            get_vision_provider(configured.model_copy(update={"ai_vision_extra_body": bad}))


def test_an_unknown_provider_name_is_refused():
    with pytest.raises(ProviderUnavailable):
        get_vision_provider(Settings(ai_vision_provider="mystery"))


def test_production_refuses_the_fake_provider():
    with pytest.raises(RuntimeError):
        Settings(
            app_env="production", jwt_secret="a-private-value" * 3, ai_vision_provider="fake"
        ).check_production()


def test_the_fake_provider_can_be_told_what_to_say():
    check = VisionCheck(**{**GOOD, "is_exterior_photo": False})
    assert FakeVisionProvider(check).check_image(b"x").check.is_exterior_photo is False
