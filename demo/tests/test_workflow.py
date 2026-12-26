"""Luồng phân tích: tải file, chạy từng bước, xác nhận, bổ sung tài liệu, hỏi đáp."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.server import workflow
from app.server.main import app
from engine import patterns

SAMPLES = Path(__file__).resolve().parents[1] / "data" / "samples"


@pytest.fixture
def api():
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


def upload(api, name, **data):
    return api.post("/api/files", files={"file": (name, (SAMPLES / name).read_bytes())}, data=data)


def analyse(api, tender_id, file_ids, **extra):
    run = api.post("/api/analyses", json={"tender_id": tender_id, "file_ids": file_ids, **extra}).json()
    for _ in workflow.STAGES:
        run = api.post(f"/api/analyses/{run['id']}/step").json()
    return run


def stage(run, key):
    return next(s for s in run["stages"] if s["key"] == key)


def critical(api, tender_id):
    return api.get("/api/compliance", params={"tender_id": tender_id}).json()["critical_count"]


@pytest.mark.parametrize("tender_id, count", [("T1", 8), ("T2", 10), ("T3", 9)])
def test_sample_run_checks_every_quote_and_keeps_numbers(api, tender_id, count):
    before = api.get("/api/assessment", params={"tender_id": tender_id}).json()
    run = analyse(api, tender_id, [f"S-{tender_id}"])
    assert run["status"] == "done" and stage(run, "extract")["by"] == "sample"
    assert f"{count}/{count} câu gốc" in stage(run, "extract")["detail"]
    assert api.get("/api/assessment", params={"tender_id": tender_id}).json()["counts"] == before["counts"]


def test_steps_run_one_at_a_time(api):
    run = api.post("/api/analyses", json={"tender_id": "T1", "file_ids": ["S-T1"]}).json()
    assert {s["status"] for s in run["stages"]} == {"pending"}
    run = api.post(f"/api/analyses/{run['id']}/step").json()
    assert [s["status"] for s in run["stages"]][:2] == ["done", "pending"] and run["status"] == "running"


def test_uploaded_tender_is_read_then_waits_for_human(api):
    tender = api.post("/api/tenders", json={"name": "Gói thử", "deadline": "2099-01-15"}).json()
    file = upload(api, "HSMT_T2_gia-lap.pdf", tender_id=tender["id"]).json()
    assert file["pages"] == 31
    run = analyse(api, tender["id"], [file["id"]])
    assert run["status"] == "attention"
    assert stage(run, "extract")["by"] == "rules" and "AI chưa dùng được" in stage(run, "extract")["detail"]
    assert stage(run, "resource")["status"] == "attention"  # gói mới chưa có giờ công
    rows = api.get("/api/assessment", params={"tender_id": tender["id"]}).json()["rows"]
    assert len(rows) == 10 and all(r["status"] == "UNVERIFIED" for r in rows)
    assert api.post(f"/api/tenders/{tender['id']}/approve", json={"approver": "A"}).status_code == 409

    assert api.post(f"/api/tenders/{tender['id']}/confirm-extracted").json() == {"confirmed": 10}
    counts = api.get("/api/assessment", params={"tender_id": tender["id"]}).json()["counts"]
    assert counts["MET"] == 7  # ISO 9001 và 27001 hết hạn trước 2099, thiếu nhãn năng lượng
    # Gói mới không được làm sai kết quả tối ưu của ba gói có giờ công.
    assert api.post("/api/optimize", json={}).json()["selected"] == ["T1", "T2", "T3"]


def test_deselected_evidence_is_not_used(api):
    ids = [e["id"] for e in api.get("/api/company").json()["evidence"] if e["id"] != "E06"]
    analyse(api, "T1", ["S-T1"], evidence_ids=ids)
    assert critical(api, "T1") == 1
    analyse(api, "T1", ["S-T1"])
    assert critical(api, "T1") == 0


def test_authorization_letter_unblocks_t3(api):
    assert critical(api, "T3") == 1
    file = upload(api, "giay-uy-quyen_gia-lap.pdf").json()
    guess = api.post(f"/api/evidence/read/{file['id']}").json()
    assert (guess["attribute"], guess["valid_until"], guess["notes"]) == ("manufacturer_authorization", "2027-12-31", [])
    assert critical(api, "T3") == 1  # đọc xong chưa có nghĩa là đã xác nhận
    guess.pop("notes")
    assert api.post("/api/evidence", json=guess | {"file_id": file["id"]}).status_code == 200
    assert critical(api, "T3") == 0
    assert api.delete(f"/api/files/{file['id']}").status_code == 409


def test_reject_blocks_approval_and_edit_changes_result(api):
    review = lambda d: api.post("/api/requirements/T1-R06/review", json={"decision": d})
    assert api.post("/api/tenders/T1/approve", json={"approver": "A"}).status_code == 200
    review("rejected")
    assert critical(api, "T1") == 1
    assert api.post("/api/tenders/T1/approve", json={"approver": "A"}).status_code == 409
    review("none")
    assert critical(api, "T1") == 0
    api.patch("/api/requirements/T1-R06", json={"text": "RAM tối thiểu 64 GB", "value": 64, "mandatory": True})
    row = next(r for r in api.get("/api/assessment", params={"tender_id": "T1"}).json()["rows"] if r["requirement"]["id"] == "T1-R06")
    assert (row["status"], row["reason"]) == ("NOT_MET", "32 GB < 64 GB")


def test_bad_uploads_are_refused(api):
    assert api.post("/api/files", files={"file": ("a.docx", b"PK")}).status_code == 422
    assert api.post("/api/files", files={"file": ("a.pdf", b"%PDF-1.4 hong")}).status_code == 422
    assert api.post("/api/analyses", json={"tender_id": "T1", "file_ids": []}).status_code == 422
    assert api.post("/api/analyses", json={"tender_id": "T1", "file_ids": ["S-T2"]}).status_code == 422
    assert api.post("/api/tenders", json={"name": "Gói cũ", "deadline": "2020-01-01"}).status_code == 422


def test_wrong_document_fails_and_keeps_old_result(api):
    file = upload(api, "giay-uy-quyen_gia-lap.pdf").json()
    run = analyse(api, "T1", [file["id"]])
    assert run["status"] == "failed" and stage(run, "classify")["status"] == "failed"
    assert stage(run, "extract")["status"] == "pending"
    assert critical(api, "T1") == 0
    assert api.post(f"/api/analyses/{run['id']}/retry").json()["status"] == "running"


@pytest.mark.parametrize("question, expected, source", [
    ("Vì sao R03 chưa đạt?", "30/11/2026", "iso27001.pdf"),
    ("Tài liệu nào chứng minh R05?", "45 tỷ VND", "bctc-2023-2025.pdf"),
    ("Có chứng chỉ khác thay thế ISO 27001 không?", "không có bản nào khác", "iso27001.pdf"),
    ("Yêu cầu nào chưa đạt?", "Có 2 yêu cầu", "HSMT_T2_gia-lap.pdf, trang 14"),
    ("Cần làm gì trước khi nộp?", "Cập nhật ISO 27001", "iso27001.pdf"),
    ("Ai phù hợp để làm gói này?", "NV4", None),
    ("Gói này có nên tham gia không?", "8/10 yêu cầu", None),
])
def test_copilot_answers_from_data(api, question, expected, source):
    r = api.post("/api/copilot", json={"tender_id": "T2", "question": question}).json()
    assert r["understood"] and r["mode"] == "rules" and expected in " ".join(r["lines"])
    assert source is None or source in [s["label"] for s in r["sources"]]


def test_copilot_admits_what_it_cannot_answer(api):
    r = api.post("/api/copilot", json={"tender_id": "T2", "question": "Thời tiết Hà Nội thế nào?"}).json()
    assert not r["understood"] and not r["sources"]


def test_patterns_read_units_and_optional_wording():
    rows = patterns.requirements(["Doanh thu tối thiểu 20,5 tỷ đồng. Ưu tiên bảo hành tối thiểu 3 năm. SSD tối thiểu 1 TB."])
    assert [(r["attribute"], r["value"], r["unit"], r["mandatory"]) for r in rows] == [
        ("annual_revenue", 20.5, "tỷ VND", True), ("warranty", 36, "tháng", False), ("ssd", 1024, "GB", True)]


def test_copilot_does_not_conclude_before_confirmation(api):
    file_id = upload(api, "HSMT_T2_gia-lap.pdf").json()["id"]
    analyse(api, "T2", [file_id])
    ask = lambda: " ".join(api.post("/api/copilot", json={"tender_id": "T2", "question": "Rủi ro lớn nhất là gì?"}).json()["lines"])
    assert "chờ bạn xác nhận" in ask()
    api.post("/api/tenders/T2/confirm-extracted")
    assert "ISO 27001" in ask() and "chờ bạn" not in ask()


@pytest.mark.parametrize("name, count", [("HSMT_GL-2026-001_gia-lap.pdf", 9), ("HSMT_GL-2026-002_gia-lap.pdf", 9), ("HSMT_T3_gia-lap.pdf", 9)])
def test_sample_tenders_are_read_from_pdf(api, name, count):
    tender = api.post("/api/tenders", json={"name": "Gói thử", "deadline": "2027-01-29"}).json()
    run = analyse(api, tender["id"], [upload(api, name).json()["id"]])
    assert run["stats"]["requirements"] == count
    rows = [r for r in api.get("/api/requirements").json() if r["tender_id"] == tender["id"]]
    assert all(r["quote_verified"] for r in rows)
    # SSD của T3 là mục ưu tiên, không được thành điều kiện loại.
    assert all(r["mandatory"] for r in rows if r["attribute"] != "energy_label" and not (r["attribute"] == "ssd" and "T3" in name))


def test_sample_company_documents_open_and_follow_renewal(api):
    evidence = {e["id"]: e for e in api.get("/api/company").json()["evidence"]}
    assert all(api.get(f"/api/files/{e['file_id']}/content").content.startswith(b"%PDF") for e in evidence.values())
    renewed = api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"}).json()
    assert renewed["file_id"] != evidence["E07"]["file_id"]
    assert "30/11/2027" in api.get(f"/api/files/{renewed['file_id']}/pages/1").json()["text"]


def test_sample_downloads(api):
    assert api.get("/api/samples/goi-thau_gia-lap.csv").content.startswith(b"\xef\xbb\xbf")
    assert api.get("/api/samples/khong-co.pdf").status_code == 404


def test_added_tender_gets_worklist_then_joins_the_plan(api):
    tid = api.post("/api/tenders", json={"name": "Gói thử", "deadline": "2099-01-15"}).json()["id"]
    file = upload(api, "HSMT_T2_gia-lap.pdf", tender_id=tid).json()
    analyse(api, tid, [file["id"]])
    url = f"/api/tenders/{tid}/worklist"
    draft = api.get(url).json()
    assert draft["editable"] and not draft["saved"]
    assert [t["id"] for t in draft["shared"] if t["on"]] == ["S1", "S2", "S3", "S4", "S5"] and len(draft["own"]) == 4
    assert api.get("/api/tasks").json()["shared_minutes"] == 3990  # gợi ý chưa lưu thì chưa tính

    own = [{"name": "Bảng giá", "skill": "finance", "minutes": 60}]
    assert api.put(url, json={"shared": ["S1"], "own": own}).json()["saved"]
    # Thêm 20 phút kiểm tra việc chung S1 và 60 phút việc riêng.
    assert api.get("/api/tasks").json()["shared_minutes"] == 3990 + 20 + 60
    plan = api.post("/api/optimize", json={}).json()
    assert tid in plan["selected"] + [e["tender_id"] for e in plan["excluded"]]
    api.put(url, json={"shared": [], "own": own})  # lưu lại thì thay, không cộng dồn
    assert api.get("/api/tasks").json()["shared_minutes"] == 3990 + 60


def test_worklist_change_respects_approved_reuse(api):
    tid = api.post("/api/tenders", json={"name": "Gói thử", "deadline": "2099-01-15"}).json()["id"]
    file = upload(api, "HSMT_T2_gia-lap.pdf", tender_id=tid).json()
    analyse(api, tid, [file["id"]])
    url, own = f"/api/tenders/{tid}/worklist", [{"name": "Bảng giá", "skill": "finance", "minutes": 60}]
    api.put(url, json={"shared": ["S1"], "own": own})
    api.post("/api/reuse/find")
    api.post("/api/reuse/apply", json={"approved": ["S1"]})
    s1 = lambda: next(t for t in api.get("/api/tasks").json()["tasks"] if t["id"] == "S1")
    assert tid in s1()["tender_ids"]
    api.put(url, json={"shared": [], "own": own})
    assert s1()["tender_ids"] == ["T1", "T2", "T3"]
    assert not next(t for t in api.get("/api/tasks").json()["tasks"] if t["id"].startswith("S2"))["shared"]  # lần duyệt cũ còn hiệu lực


def test_worklist_refuses_bad_input(api):
    tid = api.post("/api/tenders", json={"name": "Gói thử", "deadline": "2099-01-15"}).json()["id"]
    put = lambda t, **body: api.put(f"/api/tenders/{t}/worklist", json={"shared": [], "own": []} | body).status_code
    assert put(tid) == 422 and put(tid, shared=["S9"]) == 422
    assert put(tid, own=[{"name": "Việc", "skill": "tech", "minutes": 0}]) == 422
    assert put("T1", shared=["S1"]) == 409 and put("T99", shared=["S1"]) == 404
