"""Khung trợ lý cạnh từng bước: chỉ đề xuất, không tự đổi gì, và bỏ bản AI thêm dữ kiện."""

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.server.main import app
from app.server.state import State
from engine import llm


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(State, "today", lambda self: date(2026, 12, 26))
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


@pytest.fixture
def ai(monkeypatch):
    """Giả làm dịch vụ AI: trả đúng nội dung test đặt vào."""
    reply, sent = {}, []
    monkeypatch.setenv("AI_API_KEY", "khoa-gia")
    monkeypatch.setattr(llm, "_call", lambda s, system, user: sent.append(user) or dict(reply))
    return reply, sent


def option(api, tender_id, kind):
    return next(o["id"] for i in api.get(f"/api/tenders/{tender_id}/remedies").json()["items"] for o in i["options"] if o["kind"] == kind)


def email(api, tender_id="T3", kind="REQUEST_DOCUMENT"):
    return api.post("/api/assist/email", json={"remedy_id": option(api, tender_id, kind)}).json()


def section(api, key="capacity", style="formal"):
    return api.post("/api/assist/section", json={"tender_id": "T2", "key": key, "style": style})


def test_email_template_uses_only_known_facts(api):
    r = email(api)
    assert r["by"] == "rules" and "khóa API" in r["note"]
    assert "Hãng giả lập Demo Computer" in r["body"] and "12/01/2027" in r["body"] and "Demo Book 14" in r["body"]
    renew = email(api, "T2", "RENEW")
    assert "30/11/2026" in renew["body"] and "15/01/2027" in renew["body"]


def test_email_only_for_options_that_need_one(api):
    assert api.post("/api/assist/email", json={"remedy_id": "T2-R03.RENEW.khong-co"}).status_code == 404
    switch = option(api, "T3", "SWITCH_PRODUCT")
    assert api.post("/api/assist/email", json={"remedy_id": switch}).status_code == 409


def test_ai_email_is_used_only_without_new_facts(api, ai):
    reply, sent = ai
    reply |= {"subject": "Xin giấy ủy quyền", "body": "Kính gửi Quý hãng, cần trước ngày 12/01/2027."}
    assert email(api)["by"] == "ai" and "Hãng giả lập" in sent[0]
    for extra in ("Phí 5 triệu đồng.", "Liên hệ a@example.com."):
        reply["body"] = extra
        r = email(api)
        assert r["by"] == "rules" and "bị bỏ" in r["note"] and extra not in r["body"]
    reply["body"] = None
    assert email(api)["by"] == "rules"


def test_rewrite_proposes_and_never_saves(api):
    api.post("/api/demo/prepare", json={"stage": "drafted"})
    before = api.get("/api/bids/T2").json()
    for style in ("formal", "short"):
        r = section(api, style=style).json()
        assert r["by"] == "rules" and r["text"] != r["current"] and r["text"].count("bản ") == r["current"].count("bản ")
    assert section(api, "solution").json()["text"] is None  # đoạn văn tự do thì mẫu không viết lại
    assert api.get("/api/bids/T2").json() == before


def test_ai_rewrite_must_keep_sources_and_numbers(api, ai):
    reply, _ = ai
    api.post("/api/demo/prepare", json={"stage": "drafted"})
    reply["text"] = current = section(api, "warranty").json()["current"]
    assert section(api, "warranty").json()["by"] == "ai"
    for bad in (current.replace("36", "60"), current.split(" [")[0], current + " [khac.pdf, bản 1]"):
        reply["text"] = bad
        r = section(api, "warranty").json()
        assert r["by"] == "rules" and r["text"] != bad


def test_rewrite_refuses_gaps_and_submitted_bids(api):
    assert section(api).status_code == 409  # chưa có hồ sơ
    api.post("/api/bids/T2/generate")
    assert section(api, "solution").status_code == 409  # còn chỗ trống
    assert section(api, "khong-co").status_code == 404
    api.post("/api/demo/prepare", json={"stage": "drafted"})
    api.post("/api/bids/T2/approve", json={"staff_id": "NV1"})
    api.post("/api/bids/T2/submission", json={"staff_id": "NV1", "receipt": "GIA-LAP"})
    assert section(api).status_code == 409


@pytest.mark.parametrize("question, expected", [
    ("Tóm tắt HSMT", "10 yêu cầu, 9 bắt buộc"), ("Yêu cầu nào nên soát kỹ?", "Câu gốc ở trang"), ("So sánh các cách bù", "Gia hạn ISO 27001: 14 ngày"),
])
def test_step_prompts_are_answered(api, question, expected):
    r = api.post("/api/copilot", json={"tender_id": "T2", "question": question}).json()
    assert r["understood"] and expected in "\n".join(r["lines"])


@pytest.fixture
def preset(monkeypatch):
    monkeypatch.setattr(llm, "DEMO_FILE", llm.DEMO_DIR / "data" / "ai_demo.json")


def ask(api, tender_id, question):
    return api.post("/api/copilot", json={"tender_id": tender_id, "question": question}).json()


def test_demo_answers_match_the_script(api, preset):
    """Hỏng ở đây nghĩa là câu lệnh hoặc dữ liệu mẫu đã đổi: chạy make ai-demo."""
    for tender_id in ("T1", "T2", "T3"):
        for question in ("Tóm tắt HSMT", "So sánh các cách bù", "Rủi ro lớn nhất là gì?", "Gói này có nên tham gia không?"):
            assert ask(api, tender_id, question)["by"] == "preset", (tender_id, question)
    assert email(api)["by"] == email(api, "T2", "RENEW")["by"] == "preset"
    found = api.post("/api/reuse/find").json()
    assert found["by"] == "preset" and len(found["groups"]) == 5
    api.post("/api/demo/prepare", json={"stage": "drafted"})
    assert "Nên tham gia" in " ".join(ask(api, "T2", "Gói này có nên tham gia không?")["lines"])
    for key in ("general", "capacity", "technical", "solution", "warranty"):
        r = section(api, key).json()
        assert r["by"] == "preset"
        api.patch(f"/api/bids/T2/sections/{key}", json={"text": r["text"]})
        assert section(api, key, "short").json()["by"] == "preset"  # viết lại tiếp từ bản vừa dùng


def test_demo_answers_do_not_leak_into_changed_data(api, preset):
    api.patch("/api/requirements/T2-R07", json={"text": "RAM tối thiểu 64 GB", "value": 64, "mandatory": True})
    r = ask(api, "T2", "Yêu cầu nào chưa đạt?")
    assert r["by"] == "rules" and "64 GB" in " ".join(r["lines"])


def test_real_ai_wins_over_demo_answers(api, ai, preset):
    ai[0]["text"] = "Câu trả lời thật."
    assert ask(api, "T1", "Tóm tắt HSMT") | {"by": "ai", "lines": ["Câu trả lời thật."]} == ask(api, "T1", "Tóm tắt HSMT")


def ask_company(api, question):
    return api.post("/api/copilot/company", json={"question": question}).json()


@pytest.mark.parametrize("question, expected, source", [
    ("Tóm tắt năng lực công ty", "25/27 yêu cầu", "E07"), ("Chứng chỉ nào hết hạn hoặc sắp hết hạn?", "ISO 27001: hiệu lực đến 30/11/2026, đang dùng cho T2", "E07"),
    ("Yêu cầu nào còn thiếu tài liệu?", "(T3, bắt buộc)", "T3-R09"), ("Năng lực nào chưa đạt?", "SSD", "T3-R07"), ("Nên cập nhật tài liệu nào trước?", "1. Cập nhật ISO 27001", "E07"),
])
def test_company_questions_are_answered_from_data(api, question, expected, source):
    r = ask_company(api, question)
    assert r["understood"] and r["by"] == "rules" and expected in "\n".join(r["lines"])
    assert source in [s["id"] for s in r["sources"]]


def test_company_answer_follows_the_data(api):
    api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"})
    assert "Không có tài liệu nào hết hạn" in ask_company(api, "Chứng chỉ nào hết hạn?")["lines"][0]
    assert not ask_company(api, "Thời tiết Hà Nội thế nào?")["understood"]


def test_company_answer_drops_ai_text_that_adds_facts(api, ai):
    reply, sent = ai
    reply["text"] = "Công ty có 99 chứng chỉ."
    assert ask_company(api, "Tóm tắt năng lực công ty")["by"] == "rules"
    reply["text"] = "Kho tài liệu khá đủ, cần gia hạn ISO 27001."
    r = ask_company(api, "Tóm tắt năng lực công ty")
    assert r["by"] == "ai" and r["lines"] == [reply["text"]] and "Gói:" not in sent[-1]
