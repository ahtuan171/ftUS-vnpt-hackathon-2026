"""Nghiệm thu theo DEMO_FEATURES mục 2, 3 và 8."""

from datetime import date
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.server.main import app
from engine import rules
from engine.extract.pipeline import extract


@pytest.fixture
def api():
    client = TestClient(app)
    client.post("/api/reset")
    return client


@pytest.mark.parametrize(
    "sharing, hours, selected, minutes, baseline",
    [
        (False, {}, ["T1", "T2"], 3600, 3600),
        (True, {}, ["T1", "T2", "T3"], 3990, 5400),
        (True, {"NV4": 23}, ["T1", "T2"], 2960, 3600),
    ],
)
def test_portfolio_scenarios(api, sharing, hours, selected, minutes, baseline):
    r = api.post("/api/optimize", json={"sharing": sharing, "staff_hours": hours}).json()
    assert r["status"] == "OPTIMAL"
    assert (r["selected"], r["optimized_minutes"], r["baseline_minutes"]) == (selected, minutes, baseline)
    assert all(s["used_minutes"] <= s["capacity_minutes"] for s in r["staff_load"])
    skills = {s["id"]: s["skills"] for s in api.get("/api/staff").json()}
    assert all(a["skill"] in skills[a["staff_id"]] for a in r["assignments"])


def test_excluded_reason(api):
    r = api.post("/api/optimize", json={"staff_hours": {"NV4": 23}}).json()
    assert r["excluded"] == [
        {"tender_id": "T3", "skill": "tech", "need_minutes": 1440, "have_minutes": 1380,
         "reason": "Thiếu 1 giờ kỹ năng tech (cần 24, có 23)"}
    ]


def test_no_capacity_selects_nothing(api):
    r = api.post("/api/optimize", json={"staff_hours": {f"NV{i}": 0 for i in range(1, 6)}}).json()
    assert r["selected"] == [] and len(r["excluded"]) == 3


def test_optimize_rejects_bad_input(api):
    assert api.post("/api/optimize", json={"staff_hours": {"NV9": 1}}).status_code == 422
    assert api.post("/api/optimize", json={"staff_hours": {"NV4": -1}}).status_code == 422


def test_shared_summary(api):
    r = api.get("/api/tasks").json()
    assert (r["baseline_minutes"], r["shared_minutes"]) == (5400, 3990)


def test_assessment_covers_all_statuses(api, monkeypatch):
    # Cố định ngày: từ 30/12/2026 gia hạn ISO không còn kịp hạn của T2 nên kết quả đổi theo ngày chạy.
    monkeypatch.setattr("app.server.state.State.today", lambda self: date(2026, 12, 26))
    results = [api.get("/api/assessment", params={"tender_id": t}).json() for t in ("T1", "T2", "T3")]
    assert [r["recommendation"] for r in results] == ["Bid", "Conditional Bid", "Conditional Bid"]
    assert {row["status"] for r in results for row in r["rows"]} == {"MET", "NOT_MET", "UNVERIFIED"}


def test_company_lists_all_evidence_and_reflects_renewal(api):
    expiry = lambda: {e["id"]: e["valid_until"] for e in api.get("/api/company").json()["evidence"]}
    assert len(expiry()) == 12 and expiry()["E07"] == "2026-11-30"
    api.post("/api/evidence/E07/renew", json={"valid_until": "2027-11-30"})
    assert expiry()["E07"] == "2027-11-30"


def test_t2_blocked_then_renewed_then_approved_then_reset(api):
    c = api.get("/api/compliance", params={"tender_id": "T2"}).json()
    assert c["critical_count"] == 1
    evidence_id = c["issues"][0]["renewable_evidence_id"]
    assert evidence_id == "E07"
    approve = lambda: api.post("/api/tenders/T2/approve", json={"approver": "Bid Manager"}).status_code
    assert approve() == 409
    assert api.post("/api/tenders/T2/ready").status_code == 409

    renew = lambda d: api.post(f"/api/evidence/{evidence_id}/renew", json={"valid_until": d})
    renew("2027-01-01")  # vẫn trước hạn nộp
    assert approve() == 409
    renew("2027-11-30")
    assert api.post("/api/tenders/T2/ready").status_code == 200
    assert approve() == 200
    renew("2027-12-31")  # đổi minh chứng thì mất phê duyệt
    assert api.get("/api/compliance", params={"tender_id": "T2"}).json()["package"]["status"] == "DRAFT"

    api.post("/api/reset")
    assert approve() == 409


REQ = {"id": "R", "tender_id": "T", "text": "", "type": "technical", "attribute": "ram", "operator": "gte",
       "value": 32, "unit": "GB", "mandatory": True}
EV = {"id": "E", "attribute": "ram", "name": "RAM", "value": 32, "unit": "GB", "valid_until": None}


@pytest.mark.parametrize(
    "req, ev, status, reason, recommendation",
    [
        ({}, {}, "MET", "RAM", "Bid"),
        ({}, None, "UNVERIFIED", "Chưa có minh chứng", "Conditional Bid"),
        ({}, {"value": 16}, "NOT_MET", "16 GB < 32 GB", "Conditional Bid"),
        ({"type": "financial"}, {"value": 16}, "NOT_MET", "16 GB < 32 GB", "No-bid"),
        ({}, {"unit": "MB"}, "UNVERIFIED", "Không so sánh được", "Conditional Bid"),
        ({}, {"value": None}, "UNVERIFIED", "Không so sánh được", "Conditional Bid"),
        ({}, {"attribute": "ssd"}, "UNVERIFIED", "Không so sánh được", "Conditional Bid"),
        ({"operator": "exists"}, {"valid_until": "2026-12-31"}, "NOT_MET", "Hết hạn ngày 31/12/2026", "Conditional Bid"),
        ({"operator": "exists"}, {"valid_until": "2027-01-15"}, "MET", "RAM", "Bid"),
    ],
)
def test_rules(req, ev, status, reason, recommendation):
    evidence = [EV | ev] if ev is not None else []
    matches = [{"requirement_id": "R", "evidence_id": "E", "score": 0.99}] if evidence else []
    r = rules.assess({"id": "T", "deadline": "2027-01-15"}, [REQ | req], evidence, matches)
    row = r["rows"][0]
    assert (row["status"], row["reason"], r["recommendation"]) == (status, reason, recommendation)


def test_export_has_page_and_quote(api):
    ws = load_workbook(BytesIO(api.get("/api/export", params={"tender_id": "T2"}).content)).active
    rows = list(ws.values)
    assert "giả lập" in rows[1][0]
    assert rows[2][9:11] == ("Trang", "Câu gốc")
    assert all(r[9] and r[10] for r in rows[3:])


def test_extract_flags_unverifiable_rows():
    good = {"text": "RAM", "type": "technical", "attribute": "ram", "operator": "gte", "value": 16, "unit": "GB",
            "mandatory": True, "page": 2, "quote": "RAM tối thiểu 16 GB"}

    class Fake:
        def extract_requirements(self, pages):
            return [good, good | {"page": 1}, good | {"quote": "RAM 32 GB"}, good | {"value": None},
                    good | {"operator": "??"}]

    rows = extract(["Trang bìa", "Yêu cầu:\nRAM tối thiểu\n16 GB"], "T1", "a.pdf", Fake())
    assert [r["needs_review"] for r in rows] == [False, True, True, True, True]


def test_unreadable_upload_reports_error(api):
    from pypdf import PdfWriter
    buf = BytesIO()
    w = PdfWriter(); w.add_blank_page(100, 100); w.write(buf)
    up = lambda data: api.post("/api/files", files={"file": ("a.pdf", data)}).status_code
    assert up(buf.getvalue()) == 422  # bản scan, không có chữ
    assert up(b"not a pdf") == 422
