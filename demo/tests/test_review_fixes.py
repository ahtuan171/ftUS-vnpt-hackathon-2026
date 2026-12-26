"""Các lỗi tìm thấy khi review PR #22 và #24."""

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.server.main import app
from app.server.state import state
from engine import bidfile, planning


@pytest.fixture
def client():
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


def test_track_notice_whose_code_has_a_slash(client):
    deadline = (date.today() + timedelta(days=30)).isoformat()
    text = f"Mã TBMT,Tên gói thầu,Hạn nộp\n12/2026/TB,Mua máy tính xách tay,{deadline}\n"
    assert client.post("/api/discovery/import", files={"file": ("a.csv", text.encode())}).status_code == 200
    r = client.post("/api/discovery/csv/12%2F2026%2FTB/track")
    assert r.status_code == 200 and r.json()["code"] == "12/2026/TB"


@pytest.mark.parametrize("operator, status", [("gte", "NOT_CHECKED"), ("exists", "PASS")])
def test_warranty_without_a_number_does_not_break_the_bid(client, operator, status):
    """Bước đọc HSMT có thể không thấy số tháng bảo hành."""
    warranty = next(r for r in state.requirements if r["tender_id"] == "T1" and r["attribute"] == "warranty")
    warranty |= {"value": None, "unit": None, "operator": operator}
    assert client.post("/api/bids/T1/generate").status_code == 200
    quote = client.get("/api/bids/T1/sample-quote")
    assert quote.status_code == 200
    bid = client.put("/api/bids/T1/quote", json=quote.json())
    assert bid.status_code == 200
    assert next(f for f in bid.json()["findings"] if f["code"] == "WARRANTY")["status"] == status


def test_duplicate_quote_lines_are_added_up():
    line = {"name": "Máy tính", "unit": "chiếc", "quantity": 10, "unit_price": 1, "total": 10}
    quote = {"items": [line, line], "tax_percent": 0, "grand_total": 20, "warranty_months": 24, "validity_days": 90}
    facts = {"items": {"value": [{"name": "Máy tính", "quantity": 10, "unit": "chiếc"}], "page": 1}}
    found = next(f for f in bidfile.check_quote(quote, facts, {"rows": []}) if f["code"] == "QUANTITY")
    assert found["status"] == "FAIL"


@pytest.mark.parametrize("hours", [-1, 169])
@pytest.mark.parametrize("path", ["plan", "approve"])
def test_plan_rejects_impossible_hours(client, hours, path):
    body = {"staff_hours": {"NV1": hours}, "staff_id": "NV1"}
    assert client.post(f"/api/portfolio/{path}", json=body).status_code == 422


def test_schedule_longer_than_the_calendar_is_reported_late():
    job = lambda i, skill, staff: {"id": i, "task_id": i, "name": i, "kind": "own", "skill": skill, "staff_id": staff, "minutes": 168 * 60, "tender_ids": ["T1"]}
    tender = {"id": "T1", "deadline": (date.today() + timedelta(days=5)).isoformat()}
    jobs = planning.schedule([job("a", "tech", "A"), job("b", "bid", "B"), job("c", "manage", "C")], [tender], date.today())
    staff = [{"id": s, "skills": [k]} for s, k in (("A", "tech"), ("B", "bid"), ("C", "manage"))]
    checks = planning.check(jobs, {"a", "b", "c"}, [tender], staff, {s: 168 * 60 for s in "ABC"})
    assert not next(c for c in checks if c["name"] == "Xong trước mốc nội bộ")["ok"]
