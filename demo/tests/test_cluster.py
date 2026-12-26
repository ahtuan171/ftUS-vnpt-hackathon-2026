"""Gom việc giữa các gói (kế hoạch v3, CL-01 tới CL-06)."""

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.server import persist
from app.server.main import app
from app.server.state import State, state
from engine import cluster, solver

NV1 = {"staff_id": "NV1"}
ALL = ["T1", "T2", "T3"]


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(State, "today", lambda self: date(2026, 12, 26))
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


def analyse(api, ids=ALL):
    return api.post("/api/task-analysis", json={"tender_ids": ids}).json()


def group(view, key):
    return next(g for g in view["groups"] if g["id"] == key)


def decide(api, view, *keys, **more):
    return api.post("/api/reuse-groups/decide", json=NV1 | {"versions": {k: group(view, k)["version"] for k in keys}} | more)


def edit(api, view, key, **more):
    return api.patch(f"/api/reuse-groups/{key}", json={"version": group(view, key)["version"]} | more)


def test_new_requirements_become_tasks_without_fake_hours(api):
    """T-02, T-09: yêu cầu ngoài định mức vẫn thành việc và được báo thiếu giờ, không coi là 0 giờ."""
    view = analyse(api)
    new = {s["id"]: s for s in view["single"] if s["source"] == "new"}
    assert set(new) == {"N_iso_27001|T2", "N_energy_label|T2", "N_manufacturer_authorization|T3"}
    assert all(s["minutes"] is None for s in new.values()) and view["coverage"]["missing"] == ["T2-R03", "T3-R09"]
    before = view["totals"]["separate"]
    view = api.put("/api/task-analysis/works/N_iso_27001", json={"minutes": 90}).json()
    assert view["totals"]["separate"] == before + 90 and view["coverage"]["missing"] == ["T3-R09"]
    assert api.put("/api/task-analysis/works/S1", json={"minutes": 90}).status_code == 404


def test_full_partial_and_fixture_hours(api):
    """T-07, T-08, T-17."""
    view = analyse(api)
    kinds = {g["id"]: g["reuse_type"] for g in view["groups"]}
    assert kinds == {"S1": "FULL", "S2": "PARTIAL", "S3": "PARTIAL", "S4": "PARTIAL", "S5": "PARTIAL"}
    assert view["totals"] == {"separate": 5400, "approved": 5400, "possible": 3990}
    assert decide(api, view, *kinds).json()["totals"]["approved"] == 3990


def test_similar_words_are_not_enough(api):
    """T-04: ISO 9001 và ISO 27001 gần giống câu chữ nhưng không bao giờ thành một nhóm."""
    near = analyse(api)["near"]
    assert any({n["a"]["id"][:2], n["b"]["id"][:2]} and "ISO 9001" in n["a"]["text"] + n["b"]["text"] and "ISO 27001" in n["a"]["text"] + n["b"]["text"] for n in near)


def test_unknown_requirements_never_merge_by_text():
    base = {"type": "legal", "text": "Có cam kết A", "quote": None, "mandatory": True, "attribute": "other"}
    rows = [base | {"id": f"T{n}-R01", "tender_id": f"T{n}"} for n in (1, 2)]
    found = cluster.works([{"id": "T1"}, {"id": "T2"}], rows, [], {})
    assert len(found) == 2 and cluster.propose(found, {"T1": "P", "T2": "P"}) == []
    assert "cần người kiểm tra" in cluster.near_misses(rows)[0]["reason"]


def test_failed_member_blocks_group_until_removed(api):
    """T-05, T-26: một gói không đạt thì không duyệt được cả nhóm; bỏ gói đó ra thì duyệt được."""
    api.patch("/api/requirements/T2-R07", json={"text": "RAM tối thiểu 64 GB", "value": 64, "mandatory": True})
    view = analyse(api)
    assert group(view, "S4")["reuse_type"] == "BLOCKED" and decide(api, view, "S4").status_code == 409
    view = edit(api, view, "S4", tender_ids=["T1", "T3"]).json()
    assert group(view, "S4")["version"] == 2 and decide(api, view, "S4").status_code == 200
    assert {s["id"] for s in view["single"]} >= {"S4|T2"}


def test_different_products_are_separate(api):
    """T-06: gói chào sản phẩm khác không dùng chung việc về sản phẩm."""
    state.tender("T3")["offered_product_id"] = state.catalog["products"][1]["id"]
    state.rebuild_tasks()
    view = analyse(api)
    assert group(view, "S4")["tender_ids"] == ["T1", "T2"] and group(view, "S1")["tender_ids"] == ALL
    view = edit(api, view, "S4", tender_ids=ALL).json()
    assert group(view, "S4")["reuse_type"] == "BLOCKED"


def test_uneconomic_group_is_refused(api):
    """T-10."""
    view = edit(api, analyse(api), "S5", reviews={t: 90 for t in ALL}).json()
    assert group(view, "S5")["saved_minutes"] < 0 and decide(api, view, "S5").status_code == 409


def test_solver_picks_the_cheaper_way():
    """T-18: chi phí làm chung chỉ tính khi thật sự rẻ hơn cho tập gói được chọn."""
    task = {"id": "S", "name": "S", "skill": "bid", "minutes": 100, "review_minutes": 60, "shared": True, "tender_ids": ALL}
    assert [solver.total_minutes([task], ALL[:n], True) for n in (1, 2, 3)] == [100, 200, 280]
    plan = solver.optimize([{"id": t, "priority": 1} for t in ALL[:2]], [task], [{"id": "A", "skills": ["bid"], "hours": 9}], {}, True)
    assert plan["optimized_minutes"] == 200


def test_rerun_keeps_decisions_and_change_makes_stale(api):
    """T-12, T-13, T-27."""
    view = analyse(api)
    decide(api, view, "S1", "S2")
    again = analyse(api)
    assert [g["id"] for g in again["groups"]] == [g["id"] for g in view["groups"]] and group(again, "S1")["status"] == "APPROVED"
    api.post("/api/evidence/E06/renew", json={"valid_until": "2028-06-30"})
    now = api.get("/api/task-analysis").json()
    assert (group(now, "S1")["status"], group(now, "S2")["status"]) == ("STALE", "APPROVED")
    assert edit(api, view, "S2", core_minutes=100).status_code == 200
    assert edit(api, view, "S2", core_minutes=90).status_code == 409  # bản đã cũ


def test_only_managers_decide_and_rejection_needs_reason(api):
    view = analyse(api)
    assert decide(api, view, "S1", staff_id="NV4").status_code == 403
    assert decide(api, view, "S1", approve=False).status_code == 422
    assert group(decide(api, view, "S1", approve=False, reason="Biểu mẫu khác").json(), "S1")["status"] == "REJECTED"


def test_decisions_survive_restart(api):
    decide(api, analyse(api), "S1")
    api.put("/api/task-analysis/works/N_iso_27001", json={"minutes": 90})
    before = api.get("/api/task-analysis").json()
    state.reset()
    persist.load()
    assert api.get("/api/task-analysis").json() == before


def test_new_shared_work_runs_to_the_end(api):
    """Việc sinh từ yêu cầu mới đi hết đường: vào kế hoạch, tạo kết quả từ minh chứng, duyệt."""
    api.post("/api/demo/prepare", json={"stage": "qualified"})
    api.put("/api/task-analysis/works/N_iso_27001", json={"minutes": 60})
    view = analyse(api)
    decide(api, view, *[g["id"] for g in view["groups"]])
    assert [m["work_id"] for m in api.post("/api/portfolio/plan", json={}).json()["missing_efforts"]] == ["N_manufacturer_authorization"]
    assert api.post("/api/portfolio/approve", json=NV1).status_code == 409  # còn cảnh báo thì phải ghi lý do
    jobs = api.post("/api/portfolio/approve", json=NV1 | {"reason": "Hãng cấp giấy riêng"}).json()["jobs"]
    assert next(j for j in jobs if j["id"] == "N_iso_27001-T2-own")["mode"] == "STANDARD"
    api.post("/api/work/N_iso_27001-T2-own/execute")
    done = api.post("/api/work/N_iso_27001-T2-own/verify", json=NV1).json()["jobs"]
    assert next(j for j in done if j["id"] == "N_iso_27001-T2-own")["status"] == "VERIFIED"
