"""Chia việc và chọn AI hay người làm, với LLM giả."""

import json

import pytest

from engine import triage as m
from engine.extract.provider import ProviderNotReady

STAFF = [{"id": "NV2", "role": "Bid Executive", "skills": ["bid"], "hours": 20},
         {"id": "NV4", "role": "Presales Engineer", "skills": ["tech"], "hours": 25}]
EVIDENCE = [{"id": "E07", "type": "certificate", "attribute": "iso_27001", "name": "ISO 27001", "value": None, "unit": None,
             "valid_until": "2026-11-30", "source": "iso27001.pdf"}]
COMPANY = {"name": "Công ty thử", "evidence": EVIDENCE, "staff": STAFF}
GAPS = [{"id": f"{t}-R1", "tender_id": t, "deadline": "2027-01-15", "requirement": "ISO 27001", "type": "certificate",
         "mandatory": t == "T2", "status": "NOT_MET", "reason": "Hết hạn ngày 30/11/2026", "evidence_id": "E07"}
        for t in ("T1", "T2")]
TASK = {"gap_ids": ["T1-R1", "T2-R1"], "name": "Soạn công văn xin cấp lại ISO 27001", "expected_output": "Công văn",
        "stream": "legal", "action": "draft_letter", "difficulty": "easy", "missing_info": [], "reason": "Theo mẫu"}


class Fake:
    def __init__(self, tasks, draft=None):
        self.tasks, self.draft, self.calls = tasks, draft or {"draft": "Kính gửi [CẦN BỔ SUNG]", "used_evidence_ids": ["E07"]}, []

    def complete_json(self, system, user, name, schema, label, max_tokens):
        self.calls.append((name, json.loads(user)))
        return {"tasks": self.tasks} if name == "tasks" else self.draft


@pytest.mark.parametrize(
    "change, expected, reason",
    [
        ({}, "AI", "duyệt"),
        ({"difficulty": "medium"}, "HUMAN", "chuyên môn"),
        ({"difficulty": "?"}, "HUMAN", "chuyên môn"),
        ({"missing_info": ["số hợp đồng"]}, "HUMAN", "số hợp đồng"),
        ({"action": "obtain_document"}, "HUMAN", "gia hạn"),
        ({"action": "set_price"}, "HUMAN", "giá"),
        ({"action": "mới lạ"}, "HUMAN", "xem xét"),
        # AI xếp nhầm là việc soạn thảo dễ
        ({"name": "Soạn cam kết bảo hành"}, "HUMAN", "cam kết"),
        ({"expected_output": "Bảng giá dự thầu"}, "HUMAN", "giá"),
        ({"name": "Lập ĐƠN GIÁ"}, "HUMAN", "giá"),
        ({"name": "Tóm tắt đánh giá nhà thầu"}, "AI", "duyệt"),  # "đánh giá" không phải là giá
    ],
)
def test_route(change, expected, reason):
    who, why = m.route(TASK | change)
    assert who == expected and reason in why


def test_shared_gap_becomes_one_task_with_draft_and_reviewer():
    llm = Fake([TASK, TASK | {"name": "Gia hạn", "action": "obtain_document", "gap_ids": ["T2-R1"]}])
    ai, human = m.triage(GAPS, COMPANY, llm)
    assert (ai["route"], ai["tender_ids"], ai["mandatory"], ai["candidate_staff_ids"]) == ("AI", ["T1", "T2"], True, ["NV2"])
    assert ai["draft"]["status"] == "NEEDS_REVIEW"
    assert human["route"] == "HUMAN" and "draft" not in human
    assert [name for name, _ in llm.calls] == ["tasks", "draft"]  # việc của người thì không gọi AI viết


def test_failed_draft_keeps_the_plan():
    class Broken(Fake):
        def complete_json(self, system, user, name, schema, label, max_tokens):
            if name == "draft":
                raise ProviderNotReady("OpenRouter lỗi 402")
            return super().complete_json(system, user, name, schema, label, max_tokens)

    tasks = m.triage(GAPS, COMPANY, Broken([TASK]))
    assert (tasks[0]["route"], tasks[0]["draft_error"]) == ("AI", "OpenRouter lỗi 402")
    assert "Chưa viết được nháp: OpenRouter lỗi 402" in m.to_markdown(tasks, GAPS, STAFF)


def test_forgotten_and_invented_gaps():
    tasks = m.plan_tasks(GAPS, EVIDENCE, STAFF, Fake([TASK | {"gap_ids": ["T1-R1", "ma-la"]}, TASK | {"gap_ids": ["ma-la"]}]))
    assert [(t["gap_ids"], t["route"]) for t in tasks] == [(["T1-R1"], "AI"), (["T2-R1"], "HUMAN")]


def test_no_gap_needs_no_ai():
    llm = Fake([])
    assert m.triage([], COMPANY, llm) == [] and llm.calls == []


@pytest.mark.parametrize("tasks", [None, ["x"], [TASK | {"stream": "khác"}], [{"name": "thiếu trường"}]])
def test_malformed_plan_is_rejected(tasks):
    with pytest.raises(ProviderNotReady):
        m.plan_tasks(GAPS, EVIDENCE, STAFF, Fake(tasks))


def test_draft_flags_numbers_and_evidence_not_in_data():
    text = "1. Chứng chỉ hết hạn ngày 30/11/2026\n2. Số 4567/CV"
    task = TASK | {"id": "G01", "tender_ids": ["T2"]}
    draft = m.write_draft(task, GAPS, EVIDENCE, "A", Fake([], {"draft": text, "used_evidence_ids": ["E07", "E99"]}))
    assert draft["unverified_numbers"] == [4567]
    assert (draft["evidence_ids"], draft["unknown_evidence_ids"]) == (["E07"], ["E99"])
    with pytest.raises(ProviderNotReady):
        m.write_draft(task, GAPS, EVIDENCE, "A", Fake([], {"draft": " ", "used_evidence_ids": []}))


def test_gaps_follow_the_same_rules_as_the_app():
    load = lambda name: json.loads((m.DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))
    gaps = m.find_gaps(load("tenders"), load("requirements"), load("company")["evidence"], load("matches"))
    assert [g["id"] for g in gaps] == ["T2-R03", "T2-R10", "T3-R07", "T3-R09"]


def test_report_tells_people_what_is_missing():
    tasks = m.triage(GAPS, COMPANY, Fake([TASK | {"action": "obtain_document", "missing_info": ["đầu mối liên hệ"]}]))
    assert "- Cần có trước: đầu mối liên hệ" in m.to_markdown(tasks, GAPS, STAFF)


def test_report_shows_route_and_draft():
    report = m.to_markdown(m.triage(GAPS, COMPANY, Fake([TASK])), GAPS, STAFF)
    assert "2 thiếu sót, 1 việc: AI viết nháp 1, người làm 0" in report
    assert "NV2 Bid Executive" in report and "> Kính gửi" in report
