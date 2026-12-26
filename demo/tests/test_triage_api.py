"""API chia việc với LLM giả: kết quả được giữ lại và tự bỏ khi thiếu sót thay đổi."""

import pytest
from fastapi.testclient import TestClient

from app.server import main
from engine.extract.provider import ProviderNotReady


class Fake:
    calls = 0

    def complete_json(self, system, user, name, schema, label, max_tokens):
        Fake.calls += 1
        if name == "draft":
            return {"draft": "Kính gửi", "used_evidence_ids": ["E07"]}
        return {"tasks": [{"gap_ids": ["T2-R03"], "name": "Soạn công văn", "expected_output": "Công văn", "stream": "legal",
                           "action": "draft_letter", "difficulty": "easy", "missing_info": [], "reason": ""}]}


@pytest.fixture
def api(monkeypatch):
    client = TestClient(main.app)
    client.post("/api/reset")
    Fake.calls = 0
    monkeypatch.setattr(main.triage, "get_llm", Fake)
    yield client
    client.post("/api/reset")


tasks = lambda api, tender="T2": api.get(f"/api/tenders/{tender}/triage").json()["tasks"]


def test_result_is_kept_until_gaps_change(api):
    assert tasks(api) is None
    created = api.post("/api/tenders/T2/triage").json()["tasks"]
    assert [(t["gap_ids"], t["route"]) for t in created] == [(["T2-R03"], "AI"), (["T2-R10"], "HUMAN")]
    assert tasks(api) == created and tasks(api, "T3") is None
    # Có bản nháp thì hồ sơ vẫn bị chặn.
    assert api.post("/api/tenders/T2/approve", json={"approver": "A"}).status_code == 409

    api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"})
    assert tasks(api) is None


def test_reset_clears_result(api):
    api.post("/api/tenders/T2/triage")
    api.post("/api/reset")
    assert tasks(api) is None


def test_tender_without_gaps_does_not_call_ai(api):
    assert api.post("/api/tenders/T1/triage").json() == {"tasks": []}
    assert Fake.calls == 0


def test_errors(api, monkeypatch):
    assert api.post("/api/tenders/T9/triage").status_code == 404
    with main.triage_lock:
        assert api.post("/api/tenders/T2/triage").status_code == 409

    def missing():
        raise ProviderNotReady("Chưa đặt OPENROUTER_API_KEY")

    monkeypatch.setattr(main.triage, "get_llm", missing)
    response = api.post("/api/tenders/T2/triage")
    assert (response.status_code, response.json()["detail"]) == (503, "Chưa đặt OPENROUTER_API_KEY")
    monkeypatch.setattr(main.triage, "get_llm", Fake)
    assert api.post("/api/tenders/T2/triage").status_code == 200  # lỗi xong vẫn chạy lại được
