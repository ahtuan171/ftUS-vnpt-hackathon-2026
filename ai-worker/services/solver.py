"""OptimizePortfolio: chọn gói và người phụ trách bằng CP-SAT. Đơn vị: phút, số nguyên.

Mỗi phần việc giao trọn cho một người, làm được ở nhiều khoảng thời gian. Mọi khoảng nằm hẳn trước hoặc sau một hạn nộp,
nên một người làm kịp khi và chỉ khi: với mỗi hạn, tổng việc phải xong trước hạn đó không vượt giờ trống trước hạn đó.
Nhờ vậy model chỉ cần biến chọn gói và chọn người; giờ cụ thể được rải sau, việc hạn sớm làm trước.
"""

from dataclasses import dataclass
from datetime import datetime

import ai_worker_pb2 as pb
from ortools.sat.python import cp_model

DEFAULT_SECONDS = 8
MAX_SECONDS = 10  # backend chờ tổng cộng 12 giây

STATUS = {
    cp_model.OPTIMAL: pb.SOLVER_STATUS_OPTIMAL,
    cp_model.FEASIBLE: pb.SOLVER_STATUS_FEASIBLE,
    cp_model.INFEASIBLE: pb.SOLVER_STATUS_INFEASIBLE,
    cp_model.UNKNOWN: pb.SOLVER_STATUS_UNKNOWN,
}


@dataclass(frozen=True)
class Part:
    """Một phần việc cần đúng một người: phần làm chính, hoặc phần kiểm tra riêng cho một gói."""

    task: pb.Task
    review: str  # trống là phần làm chính
    minutes: int
    deadline: datetime


def _time(text: str) -> datetime:
    when = datetime.fromisoformat(text)
    if when.tzinfo is None:
        raise ValueError(f"thời điểm thiếu múi giờ: {text}")
    return when


def _unique(kind: str, ids: list[str]) -> None:
    if len(set(ids)) != len(ids) or "" in ids:
        raise ValueError(f"{kind} bị trống hoặc bị lặp")


class Problem:
    def __init__(self, request: pb.OptimizePortfolioRequest):
        self.cases = list(request.bid_cases)
        self.tasks = [t for t in request.tasks if t.uses]
        self.employees = list(request.employees)
        self.deadline = {c.bid_case_id: _time(c.deadline) for c in self.cases}
        self.deadlines = sorted(set(self.deadline.values()))
        self.windows = {
            e.employee_id: sorted(((_time(w.end), w.window_id, w.available_minutes) for w in e.windows))
            for e in self.employees
        }
        _unique("bid_case_id", [c.bid_case_id for c in self.cases])
        _unique("task_id", [t.task_id for t in request.tasks])
        _unique("employee_id", [e.employee_id for e in self.employees])
        _unique("window_id", [w.window_id for e in self.employees for w in e.windows])
        for t in self.tasks:
            _unique(f"gói dùng việc {t.task_id}", [u.bid_case_id for u in t.uses])
            if any(u.bid_case_id not in self.deadline for u in t.uses):
                raise ValueError(f"việc {t.task_id} dùng cho gói không có trong danh sách")
            if t.work_minutes < 0 or any(u.review_minutes < 0 for u in t.uses):
                raise ValueError(f"việc {t.task_id} có số phút âm")
        if any(m < 0 for ws in self.windows.values() for _, _, m in ws):
            raise ValueError("giờ trống âm")

    def parts(self, selected: set[str]) -> list[Part]:
        """Các phần việc phải làm nếu chọn những gói này (proto/README.md, "Tính giờ việc dùng chung")."""
        result = []
        for t in self.tasks:
            uses = [u for u in t.uses if u.bid_case_id in selected]
            if not uses:
                continue
            result.append(Part(t, "", t.work_minutes, min(self.deadline[u.bid_case_id] for u in uses)))
            if len(uses) > 1:
                result += [
                    Part(t, u.bid_case_id, u.review_minutes, self.deadline[u.bid_case_id])
                    for u in uses if u.review_minutes > 0
                ]
        return result

    def qualified(self, task: pb.Task) -> list[str]:
        return [
            e.employee_id for e in self.employees
            if all(any(h.skill_code == s.skill_code and h.proficiency >= s.min_proficiency for h in e.skills)
                   for s in task.skills)
        ]

    def free(self, employee_id: str, deadline: datetime) -> int:
        return sum(m for end, _, m in self.windows[employee_id] if end <= deadline)

    def shortages(self, selected: set[str]) -> list[pb.SkillShortage]:
        """Mỗi kỹ năng lấy hạn nộp thiếu giờ nhiều nhất. Thiếu nhiều đứng trước."""
        parts, result = self.parts(selected), []
        for skill in sorted({s.skill_code for p in parts for s in p.task.skills}):
            people = [e.employee_id for e in self.employees if any(h.skill_code == skill for h in e.skills)]
            needing = [p for p in parts if any(s.skill_code == skill for s in p.task.skills)]
            need, have = max(
                ((sum(p.minutes for p in needing if p.deadline <= d), sum(self.free(e, d) for e in people))
                 for d in self.deadlines),
                key=lambda pair: pair[0] - pair[1],
            )
            if need > have:
                result.append(pb.SkillShortage(skill_code=skill, need_minutes=need, have_minutes=have))
        return sorted(result, key=lambda s: s.have_minutes - s.need_minutes)

    def exclude(self, case_id: str, others: set[str], proven: bool) -> pb.ExcludedBidCase:
        shortages = self.shortages(others | {case_id})
        if shortages:
            reason = "Thiếu giờ của kỹ năng cần thiết"
        elif proven:
            reason = "Không xếp đủ người phù hợp trước hạn nộp"
        else:
            reason = "Chưa tìm được cách xếp người trong thời gian giải"
        return pb.ExcludedBidCase(bid_case_id=case_id, shortages=shortages, reason=reason)


def _build(problem: Problem):
    model = cp_model.CpModel()
    x = {c.bid_case_id: model.new_bool_var(f"x{i}") for i, c in enumerate(problem.cases)}
    for c in problem.cases:
        if c.mandatory:
            model.add(x[c.bid_case_id] == 1)

    def any_of(variables: list):
        """Biến bằng 1 khi có ít nhất một biến bằng 1."""
        if len(variables) == 1:
            return variables[0]
        result = model.new_bool_var("")
        model.add_max_equality(result, variables)
        return result

    owner = {}  # (task_id, review, employee_id) -> biến giao việc
    load = {(e.employee_id, d): [] for e in problem.employees for d in problem.deadlines}
    cost = []

    def add_part(task: pb.Task, review: str, minutes: int, active, due: dict):
        """`due[d]`: biến bằng 1 khi phần việc này phải xong trước hoặc đúng hạn d."""
        people = problem.qualified(task)
        chosen = [model.new_bool_var("") for _ in people]
        model.add(sum(chosen) == active)
        cost.append(minutes * active)
        for person, z in zip(people, chosen):
            owner[task.task_id, review, person] = z
            for d, must in due.items():
                if must is active:
                    counted = z
                else:
                    counted = model.new_bool_var("")
                    model.add(counted >= z + must - 1)
                load[person, d].append(minutes * counted)

    for t in problem.tasks:
        uses = [u.bid_case_id for u in t.uses]
        active = any_of([x[c] for c in uses])
        due, seen = {}, {}
        for d in problem.deadlines:
            early = tuple(c for c in uses if problem.deadline[c] <= d)
            if early:
                if early not in seen:
                    seen[early] = active if len(early) == len(uses) else any_of([x[c] for c in early])
                due[d] = seen[early]
        add_part(t, "", t.work_minutes, active, due)

        for u in t.uses:
            if len(uses) < 2 or u.review_minutes == 0:
                continue
            # Chỉ kiểm tra riêng khi còn ít nhất một gói khác cùng dùng.
            others = any_of([x[c] for c in uses if c != u.bid_case_id])
            needed = model.new_bool_var("")
            model.add_min_equality(needed, [x[u.bid_case_id], others])
            due = {d: needed for d in problem.deadlines if problem.deadline[u.bid_case_id] <= d}
            add_part(t, u.bid_case_id, u.review_minutes, needed, due)

    for (person, d), minutes in load.items():
        if minutes:
            model.add(sum(minutes) <= problem.free(person, d))

    # Trọng số giữ đúng thứ tự: nhiều gói nhất, ít phút nhất, rồi độ ưu tiên.
    # Trừ mức thấp nhất để trọng số luôn dương; số gói đã bằng nhau nên thứ tự không đổi.
    lowest = min((c.priority for c in problem.cases), default=0)
    priority = {c.bid_case_id: c.priority - lowest for c in problem.cases}
    w_minutes = sum(priority.values()) + 1
    most = sum(t.work_minutes + sum(u.review_minutes for u in t.uses) for t in problem.tasks)
    w_count = (most + 1) * w_minutes
    model.maximize(sum((w_count + priority[c]) * v for c, v in x.items()) - w_minutes * sum(cost))
    return model, x, owner


def _spread(problem: Problem, parts: list[Part], owner: dict) -> list[pb.Assignment]:
    """Rải phút vào các khoảng thời gian, việc hạn sớm làm trước."""
    left = {window: minutes for ws in problem.windows.values() for _, window, minutes in ws}
    result = []
    for p in sorted(parts, key=lambda p: p.deadline):
        person, todo, used = owner[p.task.task_id, p.review], p.minutes, []
        for end, window, _ in problem.windows[person]:
            minutes = min(todo, left[window]) if end <= p.deadline else 0
            if minutes:
                left[window] -= minutes
                todo -= minutes
                used.append(pb.WindowMinutes(window_id=window, minutes=minutes))
        if todo:
            raise AssertionError(f"không rải hết phút của việc {p.task.task_id}")
        result.append(pb.Assignment(task_id=p.task.task_id, review_bid_case_id=p.review, employee_id=person, windows=used))
    return result


def optimize(request: pb.OptimizePortfolioRequest) -> pb.OptimizePortfolioResponse:
    if request.time_limit_seconds < 0:
        raise ValueError("time_limit_seconds âm")
    problem = Problem(request)
    model, x, owner = _build(problem)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = min(request.time_limit_seconds or DEFAULT_SECONDS, MAX_SECONDS)
    solver.parameters.random_seed = 42
    solver.parameters.num_workers = 1  # cùng đầu vào thì ra cùng phân công
    status = solver.solve(model)
    if status not in STATUS:
        raise RuntimeError(f"model không hợp lệ: {model.validate()}")
    response = pb.OptimizePortfolioResponse(status=STATUS[status], solve_ms=round(solver.wall_time * 1000))

    if status == cp_model.INFEASIBLE:
        mandatory = {c.bid_case_id for c in problem.cases if c.mandatory}
        response.excluded.extend(problem.exclude(c, mandatory - {c}, True) for c in sorted(mandatory))
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return response

    selected = [c.bid_case_id for c in problem.cases if solver.value(x[c.bid_case_id])]
    chosen, parts = set(selected), problem.parts(set(selected))
    people = {(task, review): person for (task, review, person), z in owner.items() if solver.value(z)}
    response.selected_bid_case_ids.extend(selected)
    response.excluded.extend(
        problem.exclude(c.bid_case_id, chosen, status == cp_model.OPTIMAL)
        for c in problem.cases if c.bid_case_id not in chosen
    )
    response.assignments.extend(_spread(problem, parts, people))
    response.total_minutes = sum(p.minutes for p in parts)
    return response
