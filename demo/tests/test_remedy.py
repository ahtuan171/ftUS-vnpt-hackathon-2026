"""Bù điều kiện thiếu, sản phẩm chào và lưu bền vững (kế hoạch v2: P0-02, P0-04, P0-07; AT-02, 05-08, 23, 31)."""

from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.server import persist
from app.server.main import app
from app.server.state import State, state
from engine import reuse
from engine.extract.ocr import OcrText

SAMPLES = Path(__file__).resolve().parents[1] / "data" / "samples"
AUTH, ISO, SSD = "T3-R09.REQUEST_DOCUMENT.N01", "T2-R03.RENEW.E07", "T3-R07.SWITCH_PRODUCT.P02"


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(State, "today", lambda self: date(2026, 12, 26))
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


def view(api, tender_id):
    return api.get(f"/api/tenders/{tender_id}/remedies").json()


def options(api, tender_id):
    return {o["id"]: o for i in view(api, tender_id)["items"] for o in i["options"]}


def rows(api, tender_id):
    return {r["requirement"]["attribute"]: r for r in api.get("/api/assessment", params={"tender_id": tender_id}).json()["rows"]}


def patch(api, remedy_id, **body):
    return api.patch(f"/api/remedies/{remedy_id}", json=body)


def renew(api):
    return api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"})


def add_authorization(api):
    name = "giay-uy-quyen_gia-lap.pdf"
    file = api.post("/api/files", files={"file": (name, (SAMPLES / name).read_bytes())}).json()
    guess = api.post(f"/api/evidence/read/{file['id']}").json()
    guess.pop("notes")
    return api.post("/api/evidence", json=guess | {"file_id": file["id"]})


def test_suggestions_do_not_change_the_result(api):
    assert [view(api, t)["qualification"] for t in ("T1", "T2", "T3")] == ["QUALIFIED", "CONDITIONAL", "CONDITIONAL"]
    assert options(api, "T2")[ISO]["feasibility"] == options(api, "T3")[AUTH]["feasibility"] == "FEASIBLE"
    assert patch(api, ISO, status="ACCEPTED_FOR_ACTION", owner="NV1").json()["qualification"] == "CONDITIONAL"
    assert rows(api, "T2")["iso_27001"]["status"] == "NOT_MET"
    assert view(api, "T2")["verified"] == []


def test_new_evidence_verifies_the_accepted_remedy(api):
    patch(api, ISO, status="ACCEPTED_FOR_ACTION")
    patch(api, AUTH, status="ACCEPTED_FOR_ACTION")
    renew(api)
    done = view(api, "T2")
    assert done["qualification"] == "QUALIFIED"
    assert [(v["id"], v["status"], v["evidence_version"]) for v in done["verified"]] == [(ISO, "VERIFIED", 2)]
    assert add_authorization(api).status_code == 200
    assert view(api, "T3")["qualification"] == "QUALIFIED" and view(api, "T3")["verified"][0]["id"] == AUTH


def test_new_version_that_still_fails_is_received_not_verified(api):
    patch(api, ISO, status="ACCEPTED_FOR_ACTION")
    api.post("/api/evidence/E07/renew", json={"valid_until": "2027-01-01"})
    assert options(api, "T2")[ISO]["status"] == "EVIDENCE_RECEIVED" and view(api, "T2")["qualification"] == "CONDITIONAL"


@pytest.mark.parametrize("today, feasibility, iso, authorization", [
    (date(2027, 1, 5), "FEASIBLE", "INELIGIBLE", "CONDITIONAL"),  # đúng 7 ngày trước mốc 12/01
    (date(2027, 1, 7), "NOT_FEASIBLE", "INELIGIBLE", "UNKNOWN"),  # thiếu giấy không chứng minh là không đáp ứng
])
def test_lead_time_counts_to_the_internal_due_date(api, monkeypatch, today, feasibility, iso, authorization):
    monkeypatch.setattr(State, "today", lambda self: today)
    assert options(api, "T3")[AUTH]["feasibility"] == feasibility
    assert (view(api, "T2")["qualification"], view(api, "T3")["qualification"]) == (iso, authorization)
    assert api.get("/api/assessment", params={"tender_id": "T2"}).json()["recommendation"] == "No-bid"
    assert patch(api, AUTH, status="ACCEPTED_FOR_ACTION").status_code == (200 if feasibility == "FEASIBLE" else 409)


def test_unknown_time_is_not_zero_and_estimates_are_checked(api):
    assert options(api, "T3")[SSD]["feasibility"] == "UNKNOWN" and options(api, "T3")[SSD]["lead_time_days"] is None
    assert patch(api, AUTH, status="ACCEPTED_FOR_ACTION", lead_time_days=60).status_code == 409
    patch(api, AUTH, partner_confirmation="DECLINED")
    assert options(api, "T3")[AUTH]["feasibility"] == "NOT_FEASIBLE" and view(api, "T3")["qualification"] == "UNKNOWN"


def test_remedy_transitions(api):
    assert patch(api, AUTH, status="IN_PROGRESS").status_code == 409  # phải nhận làm trước
    assert patch(api, AUTH, status="VERIFIED").status_code == 422  # không đặt tay được
    assert patch(api, AUTH, status="REJECTED").status_code == 422  # cần lý do
    assert patch(api, AUTH, status="REJECTED", reason="Hãng không hỗ trợ").status_code == 200
    assert view(api, "T3")["qualification"] == "UNKNOWN"
    assert patch(api, ISO, partner_confirmation="CONFIRMED").status_code == 422
    assert patch(api, "T1-R01.RENEW.E01", status="REJECTED", reason="x").status_code == 404


def test_missing_revenue_has_no_remedy(api):
    api.patch("/api/requirements/T1-R04", json={"text": "Doanh thu tối thiểu 90 tỷ", "value": 90, "mandatory": True})
    assert view(api, "T1")["items"][0]["options"] == [] and view(api, "T1")["qualification"] == "INELIGIBLE"


def test_specs_come_from_one_product_only(api):
    # T2 cần SSD 1024: P01 trượt SSD, P02 trượt bảo hành. Không được ghép hai máy để thành đạt.
    api.patch("/api/requirements/T2-R08", json={"text": "SSD tối thiểu 1024 GB", "value": 1024, "mandatory": True})
    assert (rows(api, "T2")["ssd"]["status"], rows(api, "T2")["warranty"]["status"]) == ("NOT_MET", "MET")
    assert [o["kind"] for o in options(api, "T2").values() if o["requirement_id"] == "T2-R08"] == ["MANUAL_REVIEW"]
    api.post("/api/tenders/T2/product", json={"product_id": "P02"})
    assert (rows(api, "T2")["ssd"]["status"], rows(api, "T2")["warranty"]["status"]) == ("MET", "NOT_MET")


def test_switching_product_splits_shared_work_and_needs_new_approval(api):
    add_authorization(api)
    assert api.post("/api/tenders/T3/approve", json={"approver": "A"}).json()["snapshot"]["offered_product_id"] == "P01"
    assert SSD in options(api, "T3")
    api.post("/api/tenders/T3/product", json={"product_id": "P02"})
    assert rows(api, "T3")["ssd"]["evidence"]["product_id"] == "P02"
    package = api.get("/api/compliance", params={"tender_id": "T3"}).json()["package"]
    assert package["status"] == "DRAFT" and "Sản phẩm" in package["stale_reason"]
    summary = api.get("/api/tasks").json()
    # Việc về cấu hình và bảo hành của T3 phải làm riêng: thêm 200 và 100 phút.
    assert (summary["baseline_minutes"], summary["shared_minutes"]) == (5400, 3990 + 300)
    api.post("/api/tenders/T3/product", json={"product_id": "P01"})
    assert api.get("/api/tasks").json()["shared_minutes"] == 3990
    assert api.post("/api/tenders/T3/product", json={"product_id": "P9"}).status_code == 404


def test_reuse_proposal_does_not_mix_products(api):
    api.post("/api/tenders/T3/product", json={"product_id": "P02"})
    groups = {g["id"]: g["tender_ids"] for g in api.post("/api/reuse/find").json()["groups"]}
    assert groups["S4"] == groups["S5"] == ["T1", "T2"] and groups["S1"] == ["T1", "T2", "T3"]


def test_two_groups_of_products_are_each_shared():
    task = {"id": "S4", "tender_ids": ["T1", "T2", "T3", "T4"], "shared": True, "review_minutes": 5}
    out = reuse.split_by_product([task], {"T1": "P01", "T2": "P01", "T3": "P02", "T4": "P02"})
    assert [(t["id"], t["tender_ids"], t["shared"]) for t in out] == [("S4", ["T1", "T2"], True), ("S4-P02", ["T3", "T4"], True)]


def test_product_spec_needs_a_product(api):
    file = api.post("/api/files", files={"file": ("a.pdf", (SAMPLES / "cong-ty/cau-hinh-laptop.pdf").read_bytes())}).json()
    body = {"name": "RAM mới", "type": "product", "attribute": "ram", "value": 64, "unit": "GB", "file_id": file["id"]}
    assert api.post("/api/evidence", json=body).status_code == 422
    assert api.post("/api/evidence", json=body | {"product_id": "P9"}).status_code == 422
    assert api.post("/api/evidence", json=body | {"product_id": "P02"}).json()["product_id"] == "P02"
    assert rows(api, "T1")["ram"]["evidence"]["id"] == "E03"


def test_deselected_evidence_can_be_used_again(api):
    state.scope["T1"] = {e["id"] for e in state.company["evidence"]} - {"E06"}
    assert "T1-R02.USE_EXISTING.E06" in options(api, "T1")
    assert api.post("/api/tenders/T1/evidence", json={"evidence_id": "E06"}).json()["qualification"] == "QUALIFIED"


def test_evidence_keeps_old_versions(api):
    before = next(e for e in api.get("/api/company").json()["evidence"] if e["id"] == "E07")
    after = renew(api).json()
    assert after["version"] == 2 and after["file_hash"] != before["file_hash"]
    assert (after["history"][0]["version"], after["history"][0]["valid_until"]) == (1, "2026-11-30")


def restart():
    state.reset()
    persist.load()


def test_work_survives_restart(api):
    patch(api, AUTH, status="ACCEPTED_FOR_ACTION", owner="NV2")
    add_authorization(api)
    renew(api)
    api.post("/api/tenders/T3/approve", json={"approver": "A"})
    api.post("/api/reuse/find")
    api.post("/api/reuse/apply", json={"approved": ["S1", "S4"]})
    urls = ["/api/tenders", "/api/company", "/api/tasks", "/api/files", "/api/activity", "/api/reuse", "/api/tenders/T3/remedies",
            "/api/compliance?tender_id=T3", "/api/assessment?tender_id=T2"]
    before = [api.get(u).json() for u in urls]
    restart()
    assert [api.get(u).json() for u in urls] == before
    assert all(api.get(f"/api/files/{e['file_id']}/content").status_code == 200 for e in api.get("/api/company").json()["evidence"])
    api.post("/api/reset")
    restart()
    assert view(api, "T3")["qualification"] == "CONDITIONAL" and not [f for f in api.get("/api/files").json() if not f["sample"]]


def test_ocr_pages_stay_untrusted_after_restart(api):
    add_authorization(api)
    state.files["F1"]["pages"] = [OcrText("chữ đọc từ ảnh")]
    with persist._open() as db, db:
        db.execute("DELETE FROM upload")
    persist.save()
    restart()
    assert type(state.files["F1"]["pages"][0]) is OcrText


def test_unreadable_save_is_kept_aside(api):
    persist.DB_FILE.write_bytes(b"khong phai sqlite" * 100)
    restart()
    assert len(state.tenders) == 3 and len(list(persist.DB_FILE.parent.glob("workspace.db.*.bak"))) == 1
