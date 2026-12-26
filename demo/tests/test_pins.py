"""Người dùng tự chọn người làm: máy giữ lựa chọn đó và xếp phần còn lại."""

import pytest

from tests.test_workflow import api  # noqa: F401

plan = lambda api, **body: api.post("/api/optimize", json=body).json()
owners = lambda p: {a["id"]: a["staff_id"] for a in p["assignments"]}


def test_choice_is_kept_and_other_work_stays(api):
    auto = plan(api)
    job = next(a for a in auto["assignments"] if a["skill"] == "bid" and a["kind"] == "review")
    other = next(s for s in ("NV1", "NV2", "NV3") if s != job["staff_id"])
    changed = plan(api, pins={job["id"]: other})
    assert changed["selected"] == auto["selected"] and changed["optimized_minutes"] == 3990
    moved = {j for j, s in owners(changed).items() if s != owners(auto)[j]}
    assert owners(changed)[job["id"]] == other and len(moved) <= 2  # chỉ dời thêm khi hết giờ


def test_every_job_can_be_assigned_by_hand(api):
    auto = owners(plan(api))
    assert owners(plan(api, pins=auto)) == auto


def test_overload_drops_a_tender_and_says_why(api):
    auto = plan(api)
    bid = {a["id"]: "NV2" for a in auto["assignments"] if a["skill"] == "bid"}
    result = plan(api, pins=bid)
    load = next(s for s in result["staff_load"] if s["staff_id"] == "NV2")
    assert load["used_minutes"] <= load["capacity_minutes"] and len(result["selected"]) < 3
    assert "NV2 cần" in result["excluded"][0]["reason"] and "chỉ có 20" in result["excluded"][0]["reason"]


@pytest.mark.parametrize("pins, code", [({"T1-U1": "NV5"}, 422), ({"T1-U1": "NV9"}, 422), ({"viec-cu": "NV1"}, 200)])
def test_wrong_person_is_refused_and_old_job_ignored(api, pins, code):
    assert api.post("/api/optimize", json={"pins": pins}).status_code == code


def test_no_choice_gives_the_same_plan(api):
    drop = lambda p: {k: v for k, v in p.items() if k != "solve_ms"}
    assert drop(plan(api, pins={})) == drop(plan(api))
