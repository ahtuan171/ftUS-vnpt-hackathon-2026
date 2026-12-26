import json
import random
from datetime import datetime, timedelta, timezone
from itertools import product
from pathlib import Path

import ai_worker_pb2 as pb
import pytest
from services.solver import optimize

DATA = Path(__file__).resolve().parents[2] / "demo" / "data"
START = datetime(2026, 12, 28, tzinfo=timezone.utc)
DEADLINE = "2027-01-15T17:00:00+07:00"


def sample(sharing=True, hours=None):
    """Bộ mẫu ở dạng backend gửi sang, giống backend/test/worker.test.ts."""
    company, tasks, tenders = (json.loads((DATA / f"{n}.json").read_text("utf-8")) for n in ("company", "tasks", "tenders"))
    request = pb.OptimizePortfolioRequest(time_limit_seconds=8)
    for t in tenders:
        request.bid_cases.add(bid_case_id=t["id"], deadline=DEADLINE, priority=t["priority"])
    for t in tasks:
        split = t["shared"] and not sharing
        for ids in [[i] for i in t["tender_ids"]] if split else [t["tender_ids"]]:
            task = request.tasks.add(task_id=f"{t['id']}-{ids[0]}" if split else t["id"], work_minutes=t["minutes"])
            task.skills.add(skill_code=t["skill"], min_proficiency=1)
            for i in ids:
                task.uses.add(bid_case_id=i, review_minutes=0 if split else t["review_minutes"])
    for s in company["staff"]:
        e = request.employees.add(employee_id=s["id"])
        for k in s["skills"]:
            e.skills.add(skill_code=k, proficiency=3)
        minutes = (hours or {}).get(s["id"], s["hours"]) * 60
        e.windows.add(window_id=s["id"], start="2026-12-28T00:00:00+07:00", end=DEADLINE, available_minutes=minutes)
    return request


def parts_of(request, selected):
    """Viết lại độc lập với solver: (việc, gói kiểm tra) -> (số phút, hạn, việc)."""
    deadline = {c.bid_case_id: datetime.fromisoformat(c.deadline) for c in request.bid_cases}
    parts = {}
    for t in request.tasks:
        uses = [u for u in t.uses if u.bid_case_id in selected]
        if uses:
            parts[t.task_id, ""] = (t.work_minutes, min(deadline[u.bid_case_id] for u in uses), t)
        if len(uses) > 1:
            parts |= {(t.task_id, u.bid_case_id): (u.review_minutes, deadline[u.bid_case_id], t) for u in uses if u.review_minutes}
    return parts


def can_do(employee, task):
    level = {s.skill_code: s.proficiency for s in employee.skills}
    return all(level.get(s.skill_code, 0) >= s.min_proficiency for s in task.skills)


def check(request, response):
    """Cùng các điều kiện với `verifySolution` của backend."""
    selected = set(response.selected_bid_case_ids)
    assert {c.bid_case_id for c in request.bid_cases if c.mandatory} <= selected
    parts = parts_of(request, selected)
    assert sorted((a.task_id, a.review_bid_case_id) for a in response.assignments) == sorted(parts)
    employees, used = {e.employee_id: e for e in request.employees}, {}
    for a in response.assignments:
        minutes, deadline, task = parts[a.task_id, a.review_bid_case_id]
        e = employees[a.employee_id]
        ends = {w.window_id: datetime.fromisoformat(w.end) for w in e.windows}
        assert can_do(e, task) and sum(w.minutes for w in a.windows) == minutes
        for w in a.windows:
            assert w.minutes > 0 and ends[w.window_id] <= deadline
            used[w.window_id] = used.get(w.window_id, 0) + w.minutes
    assert all(used.get(w.window_id, 0) <= w.available_minutes for e in request.employees for w in e.windows)
    assert response.total_minutes == sum(p[0] for p in parts.values())


def score(request, selected):
    priority = {c.bid_case_id: c.priority for c in request.bid_cases}
    return len(selected), -sum(p[0] for p in parts_of(request, selected).values()), sum(priority[c] for c in selected)


def feasible(request, selected):
    """Thử mọi cách giao việc."""
    parts = list(parts_of(request, selected).values())
    free = {
        e.employee_id: [(datetime.fromisoformat(w.end), w.available_minutes) for w in e.windows] for e in request.employees
    }
    options = [[e.employee_id for e in request.employees if can_do(e, t)] for _, _, t in parts]
    for people in product(*options):
        if all(
            sum(m for (m, due, _), p in zip(parts, people) if p == person and due <= d)
            <= sum(m for end, m in windows if end <= d)
            for person, windows in free.items()
            for d in {due for _, due, _ in parts}
        ):
            return True
    return False


@pytest.mark.parametrize(
    ("sharing", "hours", "selected", "minutes"),
    [(False, {}, ["T1", "T2"], 3600), (True, {}, ["T1", "T2", "T3"], 3990), (True, {"NV4": 23}, ["T1", "T2"], 2960)],
)
def test_sample_scenarios(sharing, hours, selected, minutes):
    request = sample(sharing, hours)
    response = optimize(request)
    check(request, response)
    assert response.status == pb.SOLVER_STATUS_OPTIMAL
    assert (list(response.selected_bid_case_ids), response.total_minutes) == (selected, minutes)


def test_shortage_of_excluded_case():
    [excluded] = optimize(sample(hours={"NV4": 23})).excluded
    assert excluded.bid_case_id == "T3"
    assert [(s.skill_code, s.need_minutes, s.have_minutes) for s in excluded.shortages] == [("tech", 1440, 1380)]


def test_mandatory_case_that_does_not_fit():
    request = sample(hours={"NV4": 0})
    request.bid_cases[2].mandatory = True
    response = optimize(request)
    assert response.status == pb.SOLVER_STATUS_INFEASIBLE
    assert [e.bid_case_id for e in response.excluded] == ["T3"] and response.excluded[0].shortages
    assert not response.selected_bid_case_ids and not response.assignments


def test_hours_after_deadline_are_not_used():
    request = sample()
    for c in request.bid_cases:
        c.deadline = "2027-01-01T17:00:00+07:00"
    response = optimize(request)
    assert not response.selected_bid_case_ids and response.total_minutes == 0
    assert all(s.have_minutes == 0 for e in response.excluded for s in e.shortages)


def test_empty_request():
    assert optimize(pb.OptimizePortfolioRequest()).status == pb.SOLVER_STATUS_OPTIMAL


def random_request(rng):
    """Nhỏ để thử hết được, nhưng có hạn nộp khác nhau, việc dùng chung, bậc kỹ năng và gói bắt buộc."""
    request = pb.OptimizePortfolioRequest(time_limit_seconds=8)
    cuts = [START + timedelta(days=d) for d in (0, 5, 9, 14)]
    for i in range(3):
        request.bid_cases.add(
            bid_case_id=f"G{i}", deadline=rng.choice(cuts[1:]).isoformat(), priority=rng.randint(-1, 3), mandatory=rng.random() < 0.15
        )
    for i in range(rng.randint(2, 4)):
        task = request.tasks.add(task_id=f"V{i}", work_minutes=rng.randint(0, 6) * 10)
        for skill in rng.sample("ab", rng.randint(0, 1)):
            task.skills.add(skill_code=skill, min_proficiency=rng.randint(1, 3))
        for case in rng.sample(range(3), rng.choice([1, 1, 2, 3])):
            task.uses.add(bid_case_id=f"G{case}", review_minutes=rng.choice([0, 7, 15]))
    for i in range(2):
        e = request.employees.add(employee_id=f"N{i}")
        for skill in rng.sample("ab", rng.randint(1, 2)):
            e.skills.add(skill_code=skill, proficiency=rng.randint(1, 3))
        for j in range(3):
            e.windows.add(window_id=f"N{i}-{j}", start=cuts[j].isoformat(), end=cuts[j + 1].isoformat(), available_minutes=rng.randint(0, 60))
    return request


def test_matches_brute_force():
    seen = set()
    for seed in range(150):
        request = random_request(random.Random(seed))
        response = optimize(request)
        ids = [c.bid_case_id for c in request.bid_cases]
        mandatory = {c.bid_case_id for c in request.bid_cases if c.mandatory}
        choices = [{c for c, on in zip(ids, mask) if on} for mask in product([0, 1], repeat=3)]
        scores = [score(request, c) for c in choices if mandatory <= c and feasible(request, c)]
        seen.add((response.status, len(response.selected_bid_case_ids)))
        if not scores:
            assert response.status == pb.SOLVER_STATUS_INFEASIBLE, seed
            continue
        assert response.status == pb.SOLVER_STATUS_OPTIMAL, seed
        check(request, response)
        assert score(request, set(response.selected_bid_case_ids)) == max(scores), seed
    assert len(seen) == 5  # đủ các trường hợp: chọn 0, 1, 2, 3 gói và không khả thi


@pytest.mark.parametrize(
    "break_it",
    [
        lambda r: r.tasks[0].uses.add(bid_case_id="lạ"),
        lambda r: r.bid_cases.add(bid_case_id="T1", deadline=DEADLINE),
        lambda r: setattr(r.bid_cases[0], "deadline", "2027-01-15T17:00:00"),
        lambda r: setattr(r.bid_cases[0], "deadline", ""),
        lambda r: setattr(r.tasks[0], "work_minutes", -1),
        lambda r: setattr(r.employees[1].windows[0], "window_id", "NV1"),
    ],
)
def test_bad_input_is_rejected(break_it):
    request = sample()
    break_it(request)
    with pytest.raises(ValueError):
        optimize(request)
