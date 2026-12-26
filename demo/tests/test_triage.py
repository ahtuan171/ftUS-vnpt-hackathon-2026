"""Chia việc xử lý thiếu sót cho AI hoặc người."""

import pytest

from app.server import gaps
from engine import llm
from tests.test_workflow import analyse, api, critical  # noqa: F401


def task(*ids, **change):
    return {"gap_ids": list(ids), "name": "Soạn công văn đề nghị cấp giấy", "expected_output": "Công văn", "stream": "legal",
            "action": "draft_letter", "difficulty": "easy", "missing_info": []} | change


@pytest.fixture
def ai(monkeypatch):
    box = {"tasks": [task("T2-R03")], "draft": "1. Kính gửi, đề nghị cấp 99 bản", "calls": 0}

    def ask(system, user):
        box["calls"] += 1
        if '"draft"' not in system:
            return llm.Reply({"tasks": box["tasks"]}, "giả", None)
        if box["draft"] is None:
            raise llm.AIUnavailable("mất mạng")
        return llm.Reply({"draft": box["draft"]}, "giả", None)
    monkeypatch.setattr(llm, "ask_json", ask)
    return box


run = lambda api, tender="T2": api.post(f"/api/tenders/{tender}/triage").json()
saved = lambda api, tender="T2": api.get(f"/api/tenders/{tender}/triage").json()


def test_ai_drafts_easy_task_and_forgotten_gap_goes_to_human(api, ai):
    assert saved(api) is None
    result = run(api)
    first, second = result["tasks"]
    assert result["by"] == "ai" and (first["route"], first["staff_ids"]) == ("AI", ["NV1", "NV2", "NV3"])
    assert first["draft"]["unverified_numbers"] == [99]  # số thứ tự "1." không tính
    assert (second["route"], second["gap_ids"], second["draft"]) == ("HUMAN", ["T2-R10"], None)
    assert saved(api) == result and saved(api, "T3") is None
    assert critical(api, "T2") == 1  # có bản nháp không làm hết lỗi


@pytest.mark.parametrize("change", [{"action": "set_price"}, {"action": "lạ"}, {"name": "Viết thư cam kết"}, {"difficulty": "medium"}, {"missing_info": ["giá"]}])
def test_anything_doubtful_goes_to_human(api, ai, change):
    ai["tasks"] = [task("T2-R03", **change)]
    assert {t["route"] for t in run(api)["tasks"]} == {"HUMAN"} and ai["calls"] == 1


@pytest.mark.parametrize("tasks", ["rác", ["rác", task("T9-R01"), task("T2-R03", stream="x")]])
def test_broken_answer_keeps_every_gap(api, ai, tasks):
    ai["tasks"] = tasks
    assert [t["gap_ids"] for t in run(api)["tasks"]] == [["T2-R03"], ["T2-R10"]]


def test_failed_draft_keeps_the_list(api, ai):
    ai["draft"] = None
    assert run(api)["tasks"][0]["draft_error"] == "mất mạng"


def test_result_is_dropped_when_gaps_change(api, ai):
    run(api)
    api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"})
    assert saved(api) is None
    run(api)
    api.post("/api/reset")
    assert saved(api) is None


def test_edges(api, ai):
    assert run(api, "T1")["tasks"] == [] and ai["calls"] == 0
    assert api.post("/api/tenders/T9/triage").status_code == 404
    with gaps.running:
        assert api.post("/api/tenders/T2/triage").status_code == 409


def test_without_ai_every_gap_is_a_human_task(api):
    result = run(api)
    assert result["by"] == "rules" and "chưa có khóa" in result["note"]
    assert [t["route"] for t in result["tasks"]] == ["HUMAN", "HUMAN"]
