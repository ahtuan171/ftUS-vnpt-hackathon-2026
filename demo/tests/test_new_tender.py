"""Gói mới đi vào phần tìm việc trùng và chọn gói sau khi người dùng xác nhận."""

from app.server.state import state
from engine import reuse
from tests.test_workflow import analyse, api, upload  # noqa: F401


def new_tender(api, name):
    tender = api.post("/api/tenders", json={"name": "Gói thử", "deadline": "2027-01-29"}).json()["id"]
    analyse(api, tender, [upload(api, name).json()["id"]])
    return tender


minutes = lambda api: api.get("/api/tasks").json()["shared_minutes"]


def test_sample_tasks_are_unchanged(api):
    assert state.tasks == state.norm


def test_new_tender_is_planned_after_confirmation_then_shared(api):
    new = new_tender(api, "HSMT_GL-2026-001_gia-lap.pdf")
    assert minutes(api) == 3990  # chưa xác nhận thì chưa tính
    api.post(f"/api/tenders/{new}/confirm-extracted")
    assert minutes(api) == 3990 + 1800  # chưa duyệt làm chung thì gói mới tự làm cả 30 giờ
    assert api.post("/api/optimize", json={}).json()["selected"] == ["T1", "T2", "T3"]

    found = api.post("/api/reuse/find").json()
    assert new in found["tender_ids"] and all(new in g["tender_ids"] for g in found["groups"])
    api.post("/api/reuse/apply", json={"approved": [g["id"] for g in found["groups"]]})
    assert minutes(api) == 3990 + 900 + 130
    hours = {f"NV{i}": 40 for i in range(1, 6)}
    plan = api.post("/api/optimize", json={"staff_hours": hours}).json()
    assert plan["selected"] == ["T1", "T2", "T3", new] and plan["optimized_minutes"] == minutes(api)
    assert len({a["id"] for a in plan["assignments"]}) == len(plan["assignments"])
    # Sửa lại một yêu cầu thành chờ xác nhận thì gói rời khỏi phương án.
    row = next(r["id"] for r in api.get("/api/requirements", params={"tender_id": new}).json())
    api.post(f"/api/requirements/{row}/review", json={"decision": "none"})
    assert minutes(api) == 3990


def test_no_bid_tender_gets_no_hours(api):
    new = new_tender(api, "HSMT_GL-2026-002_gia-lap.pdf")
    api.post(f"/api/tenders/{new}/confirm-extracted")
    assert api.get("/api/assessment", params={"tender_id": new}).json()["recommendation"] == "No-bid"
    assert minutes(api) == 3990 and "không đạt" in state.why_unplanned(new)


def test_group_of_one_is_not_shared():
    work = {"id": "S1", "shared": True, "tender_ids": ["T1", "T2"], "review_minutes": 20}
    assert [t["id"] for t in reuse.split([work], {"S1": ["T1", "T8"]})] == ["S1-T1-own", "S1-T2-own"]
