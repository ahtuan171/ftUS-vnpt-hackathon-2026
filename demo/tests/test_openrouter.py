"""Provider OpenRouter với máy chủ giả: không cần key, không gọi mạng."""

import json
import re

import httpx
import pytest

from engine.extract import openrouter
from engine.extract.openrouter import OpenRouterProvider, split_pages
from engine.extract.pipeline import extract
from engine.extract.provider import ProviderBusy, ProviderNotReady, get_provider
from engine.match import DATA_DIR

KEY = "key-thu-nghiem"
QUOTE = "Bảo hành tối thiểu 3 năm"
DRAFT = {"text": QUOTE, "type": "technical", "attribute": "warranty", "operator": "gte", "value": "3", "unit": "năm",
         "mandatory": "yes", "page": 1, "quote": QUOTE}


def reply(*drafts, finish_reason="stop"):
    content = json.dumps({"requirements": drafts}, ensure_ascii=False)
    return httpx.Response(200, json={"choices": [{"finish_reason": finish_reason, "message": {"content": content}}]})


def error(code, status=None):
    return httpx.Response(status or code, json={"error": {"code": code, "message": "lỗi thử"}})


@pytest.fixture
def provider(monkeypatch):
    monkeypatch.setattr(openrouter.time, "sleep", lambda seconds: None)

    def make(*responses):
        """`responses` là danh sách trả lời lần lượt, hoặc một hàm nhận request."""
        queue, requests = list(responses), []

        def handle(request):
            requests.append(request)
            if callable(queue[0]):
                return queue[0](request)
            item = queue.pop(0)
            if isinstance(item, Exception):
                raise item
            return item

        return OpenRouterProvider(KEY, "nha/model", httpx.MockTransport(handle)), requests

    return make


def pages_in(request):
    return [int(n) for n in re.findall(r'<page number="(\d+)">', json.loads(request.content)["messages"][1]["content"])]


def test_from_ai_answer_to_normalized_row(provider):
    client, requests = provider(reply(DRAFT, DRAFT | {"text": "Có chứng chỉ CMMI", "attribute": "other", "operator": "exists",
                                                      "value": None, "unit": None, "mandatory": "unclear"}))
    first, second = extract([QUOTE], "T1", "a.pdf", client)
    assert (first["value"], first["unit"], first["mandatory"], first["needs_review"]) == (36, "tháng", True, False)
    assert (second["attribute"], second["mandatory"], second["needs_review"]) == (None, True, True)

    body = json.loads(requests[0].content)
    assert requests[0].headers["Authorization"] == f"Bearer {KEY}"
    assert body["model"] == "nha/model" and body["response_format"]["json_schema"]["strict"] is True
    assert body["provider"] == {"require_parameters": True, "data_collection": "deny"}


def test_split_pages_keeps_numbers_and_skips_blank_pages():
    assert split_pages(["a" * 6, " \n", "b" * 6, "c" * 3, "d" * 50], limit=10) == [
        [(1, "a" * 6)], [(3, "b" * 6), (4, "c" * 3)], [(5, "d" * 50)]]


def test_long_document_is_read_in_order_without_duplicates(provider, monkeypatch):
    monkeypatch.setattr(openrouter, "split_pages", lambda pages: split_pages(pages, limit=1))
    client, requests = provider(lambda r: reply(
        DRAFT | {"text": f"Yêu cầu {pages_in(r)[0]}", "page": pages_in(r)[0]}, DRAFT | {"page": pages_in(r)[0]}))
    rows = client.extract_requirements(["x"] * 6)
    assert len(requests) == 6
    assert [r["text"] for r in rows] == ["Yêu cầu 1", QUOTE, *(f"Yêu cầu {n}" for n in range(2, 7))]


def test_cut_off_answer_is_split_and_retried(provider):
    client, _ = provider(lambda r: reply(finish_reason="length") if len(pages_in(r)) > 1
                         else reply(DRAFT | {"text": str(pages_in(r)[0])}))
    assert [r["text"] for r in client.extract_requirements(["x"] * 3)] == ["1", "2", "3"]

    client, _ = provider(lambda r: reply(finish_reason="length"))
    with pytest.raises(ProviderNotReady, match="Trang 1"):
        client.extract_requirements(["x"])


@pytest.mark.parametrize(
    "failure", [error(429), error(502, status=200), httpx.ConnectError("x"), httpx.Response(503, text="<html>")])
def test_temporary_failure_is_retried(provider, failure):
    client, requests = provider(failure, reply(DRAFT))
    assert len(client.extract_requirements(["x"])) == 1
    assert len(requests) == 2


@pytest.mark.parametrize(
    "responses, calls, message",
    [
        ([error(401)], 1, "401"),
        ([error(402)], 1, "402"),
        ([error(429)] * 3, 3, "429"),
        ([httpx.Response(200, json={"choices": [{"message": {"content": "không phải JSON"}}]})], 1, "không đúng mẫu"),
        ([reply({"text": "thiếu trường"})], 1, "không đúng mẫu"),
    ],
)
def test_permanent_failure_is_reported_without_key(provider, responses, calls, message):
    client, requests = provider(*responses)
    with pytest.raises(ProviderNotReady, match=message) as e:
        client.extract_requirements(["x"])
    assert len(requests) == calls and KEY not in str(e.value)
    # Chỉ lỗi tạm thời mới đáng gọi lại sau.
    assert isinstance(e.value, ProviderBusy) == (calls > 1)


def test_usage_is_added_up(provider):
    counted = {"usage": {"prompt_tokens": 100, "completion_tokens": 20, "cost": 0.5}}
    client, _ = provider(lambda r: httpx.Response(200, json=reply(DRAFT).json() | counted))
    client.extract_requirements(["x" * 30_000] * 2)
    assert client.usage == {"input_tokens": 200, "output_tokens": 40, "cost_usd": 1.0}


def test_provider_is_chosen_by_environment(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "openrouter")
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    with pytest.raises(ProviderNotReady, match="OPENROUTER_API_KEY"):
        get_provider()
    monkeypatch.setenv("OPENROUTER_API_KEY", KEY)
    monkeypatch.setenv("OPENROUTER_MODEL", "")
    assert get_provider().model == openrouter.DEFAULT_MODEL


def test_attribute_codes_cover_demo_data():
    rows = json.loads((DATA_DIR / "requirements.json").read_text(encoding="utf-8"))
    assert {r["attribute"] for r in rows} <= openrouter.ATTRIBUTES.keys()
