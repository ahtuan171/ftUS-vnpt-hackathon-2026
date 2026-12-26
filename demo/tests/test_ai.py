"""Bước dùng AI: gọi qua HTTP tới dịch vụ giả, kiểm tra kết quả, phát lại bản đã lưu và dự phòng khi lỗi."""

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from engine import llm, reuse
from engine.extract.pipeline import extract
from engine.extract.provider import LLMProvider
from tests.test_workflow import analyse, api, stage, upload  # noqa: F401

QUOTE = "RAM tối thiểu 32 GB"


@pytest.fixture
def ai(monkeypatch):
    """Dịch vụ kiểu OpenAI chạy trên máy; `reply` là câu trả lời, `code` là mã HTTP."""
    box = {"reply": {}, "code": 200, "seen": []}

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            box["seen"].append((self.path, self.headers["Authorization"], body))
            self.send_response(box["code"])
            self.end_headers()
            text = box["reply"] if isinstance(box["reply"], str) else json.dumps(box["reply"])
            self.wfile.write(json.dumps({"choices": [{"message": {"content": text}}]}).encode())

        def log_message(self, *_):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("AI_API_KEY", "khoa-bi-mat")
    monkeypatch.setenv("AI_BASE_URL", f"http://127.0.0.1:{server.server_port}/v1")
    yield box
    server.shutdown()


def ram(**change):
    return {"quote": QUOTE, "page": 1, "text": "RAM từ 32 GB", "type": "technical", "attribute": "ram",
            "operator": "gte", "value": 32, "unit": "GB", "mandatory": True} | change


def test_invented_or_broken_rows_need_review(ai):
    ai["reply"] = {"requirements": [ram(), ram(quote="RAM tối thiểu 64 GB", value=64), ram(quote=QUOTE, page=2),
                                    ram(attribute="ssd", value="32"), "rác", {"attribute": ["x"]}]}
    rows = extract([f"Yêu cầu: {QUOTE}.", "Trang khác"], "T9", "a.pdf", LLMProvider())
    assert [r["needs_review"] for r in rows] == [False, True, True, True]
    path, auth, body = ai["seen"][0]
    assert path == "/v1/chat/completions" and auth == "Bearer khoa-bi-mat" and "[TRANG 2]" in body["messages"][1]["content"]


@pytest.mark.parametrize("value, unit, needs_review", [(32, "GB", True), ("32 GB", None, True), (None, None, False), ("", "", False)])
def test_threshold_in_exists_row_needs_review(ai, value, unit, needs_review):
    ai["reply"] = {"requirements": [ram(operator="exists", value=value, unit=unit)]}
    assert extract([QUOTE], "T9", "a.pdf", LLMProvider())[0]["needs_review"] is needs_review


def test_document_type_never_has_a_threshold(ai):
    ai["reply"] = {"requirements": [ram(attribute="financial_report", type="financial", value=3, unit="năm")]}
    row = extract([QUOTE], "T9", "a.pdf", LLMProvider())[0]
    assert (row["operator"], row["value"], row["unit"], row["needs_review"]) == ("exists", None, None, False)


def test_upload_read_by_ai_then_replayed_without_key(api, ai, monkeypatch):
    quote = "Có chứng chỉ ISO 27001 còn hiệu lực đến thời điểm đóng thầu"
    ai["reply"] = {"requirements": [ram(quote=quote, page=14, text=quote, type="certificate", attribute="iso_27001", operator="exists", value=None, unit=None)]}
    file_id = upload(api, "HSMT_T2_gia-lap.pdf").json()["id"]
    run = analyse(api, "T2", [file_id])
    assert stage(run, "extract")["by"] == "ai" and "đã lưu" not in stage(run, "extract")["detail"]
    row = api.get("/api/requirements", params={"tender_id": "T2"}).json()[0]
    assert row["origin"] == "ai" and row["needs_review"] and row["quote_verified"]
    monkeypatch.delenv("AI_API_KEY")
    replay = stage(analyse(api, "T2", [file_id]), "extract")
    assert replay["by"] == "ai" and "đã lưu lúc" in replay["detail"] and len(ai["seen"]) == 1


@pytest.mark.parametrize("code, reply, expected", [(429, {}, "hết lượt"), (200, "không phải json", "không đọc được")])
def test_ai_failure_falls_back_and_says_why(api, ai, code, reply, expected):
    ai |= {"code": code, "reply": reply}
    run = analyse(api, "T1", ["S-T1"])
    assert stage(run, "extract")["by"] == "sample" and expected in stage(run, "extract")["detail"]
    assert "khoa-bi-mat" not in json.dumps(run)


def test_reuse_is_checked_then_human_decides_hours(api, ai):
    ai["reply"] = {"groups": [
        {"work_id": "S4", "name": "x", "requirement_ids": ["T1-R06", "T2-R07", "T3-R06", "T9-R99"], "reason": "Cùng một lần khảo sát", "difference": "T2 cần 32 GB"},
        {"work_id": "S5", "name": "x", "requirement_ids": ["T1-R08"], "reason": "Chỉ một gói", "difference": None},
        {"work_id": None, "name": "Tra mã sản phẩm", "requirement_ids": ["T1-R07", "T2-R08"], "reason": "a", "difference": None},
        {"work_id": "S3", "name": "x", "requirement_ids": ["T1-R06", "T2-R07"], "reason": "dùng lại yêu cầu", "difference": None}]}
    found = api.post("/api/reuse/find").json()
    assert found["by"] == "ai" and [(g["id"], g["counted"]) for g in found["groups"]] == [("S4", True), ("N2", False)]
    assert found["groups"][0]["requirement_ids"] == ["T1-R06", "T2-R07", "T3-R06"]
    assert api.get("/api/tasks").json()["shared_minutes"] == 3990  # chưa duyệt thì giờ công chưa đổi
    assert api.post("/api/reuse/apply", json={"approved": ["N2"]}).status_code == 422
    api.post("/api/reuse/apply", json={"approved": ["S4"]})
    tasks = api.get("/api/tasks").json()
    assert (tasks["baseline_minutes"], tasks["shared_minutes"]) == (5400, 5400 - 360)
    plan = api.post("/api/optimize", json={"sharing": True, "staff_hours": {}}).json()
    assert len({a["id"] for a in plan["assignments"]}) == len(plan["assignments"])


def test_reuse_without_ai_uses_rules_and_keeps_numbers(api):
    found = api.post("/api/reuse/find").json()
    assert found["by"] == "rules" and "chưa có khóa" in found["note"]
    api.post("/api/reuse/apply", json={"approved": [g["id"] for g in found["groups"]]})
    assert api.get("/api/tasks").json()["shared_minutes"] == 3990
    assert reuse.apply([], [], set()) == [] and not llm.status()["connected"]


def test_openrouter_settings(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", "openrouter")
    monkeypatch.setenv("OPENROUTER_API_KEY", "khoa")
    sent = {}

    def fake(request, timeout):
        sent.update(json.loads(request.data), url=request.full_url)
        raise OSError
    monkeypatch.setattr(llm.urllib.request, "urlopen", fake)
    with pytest.raises(llm.AIUnavailable):
        llm.ask_json("a", "b")
    assert sent["url"].startswith("https://openrouter.ai/") and "temperature" not in sent and sent["max_tokens"] == llm.MAX_TOKENS
