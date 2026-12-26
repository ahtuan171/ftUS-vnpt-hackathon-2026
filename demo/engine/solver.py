"""Chọn danh mục bằng OR-Tools CP-SAT (DEMO_FEATURES mục 6). Đơn vị: phút, số nguyên."""

from ortools.sat.python import cp_model

TIME_LIMIT_SECONDS = 8


def expand_tasks(tasks: list, tender_ids: list, sharing: bool) -> list[dict]:
    """Đổi tasks.json thành các đầu việc thực tế của những gói đang xét."""
    jobs = []

    def add(task, job_id, kind, tenders, minutes):
        jobs.append(
            {"id": job_id, "task_id": task["id"], "name": task["name"], "kind": kind,
             "skill": task["skill"], "tender_ids": tenders, "minutes": minutes}
        )

    for task in tasks:
        tenders = [t for t in task["tender_ids"] if t in tender_ids]
        if not tenders:
            continue
        if task["shared"] and sharing:
            add(task, task["id"], "shared", tenders, task["minutes"])
            for t in tenders:
                add(task, f"{task['id']}-{t}-review", "review", [t], task["review_minutes"])
        else:
            for t in tenders:
                add(task, f"{task['id']}-{t}" if task["shared"] else task["id"], "own", [t], task["minutes"])
    return jobs


def total_minutes(tasks: list, tender_ids: list, sharing: bool) -> int:
    return sum(j["minutes"] for j in expand_tasks(tasks, tender_ids, sharing))


def _explain(tender_id, selected, tasks, staff, capacity, sharing) -> dict:
    """Cộng thêm gói bị loại rồi tìm kỹ năng thiếu giờ nhiều nhất."""
    jobs = expand_tasks(tasks, selected + [tender_id], sharing)
    worst = None
    for skill in sorted({j["skill"] for j in jobs}):
        need = sum(j["minutes"] for j in jobs if j["skill"] == skill)
        have = sum(capacity[s["id"]] for s in staff if skill in s["skills"])
        if need > have and (worst is None or need - have > worst[1] - worst[2]):
            worst = (skill, need, have)
    if worst is None:
        return {"tender_id": tender_id, "skill": None, "need_minutes": None, "have_minutes": None,
                "reason": "Không xếp đủ người phù hợp"}
    skill, need, have = worst
    hours = lambda m: f"{m / 60:.1f}".rstrip("0").rstrip(".").replace(".", ",")
    return {"tender_id": tender_id, "skill": skill, "need_minutes": need, "have_minutes": have,
            "reason": f"Thiếu {hours(need - have)} giờ kỹ năng {skill} (cần {hours(need)}, có {hours(have)})"}


def _explain_pins(tender_id, selected, tasks, capacity, sharing, pins) -> dict:
    """Gói này máy tự xếp thì kịp, nhưng cách giao việc của người dùng làm nó bị loại."""
    hours = lambda m: f"{m / 60:.1f}".removesuffix(".0").replace(".", ",")
    load = {}
    for job in expand_tasks(tasks, selected + [tender_id], sharing):
        if job["id"] in pins:
            load[pins[job["id"]]] = load.get(pins[job["id"]], 0) + job["minutes"]
    over = [f"{s} cần {hours(m)} giờ cho việc bạn giao, chỉ có {hours(capacity[s])}" for s, m in sorted(load.items()) if m > capacity[s]]
    return {"tender_id": tender_id, "skill": None, "need_minutes": None, "have_minutes": None,
            "reason": "; ".join(over) or "Theo cách bạn giao việc thì không còn đủ giờ cho gói này"}


def optimize(tenders: list, tasks: list, staff: list, staff_hours: dict, sharing: bool, pins: dict | None = None) -> dict:
    """pins: mã đầu việc -> người do người dùng chọn. Việc khác chỉ đổi người khi buộc phải đổi."""
    auto = optimize(tenders, tasks, staff, staff_hours, sharing) if pins else None
    capacity = {s["id"]: round(staff_hours.get(s["id"], s["hours"]) * 60) for s in staff}
    ids = [t["id"] for t in tenders]
    jobs = expand_tasks(tasks, ids, sharing)

    model = cp_model.CpModel()
    x = {t: model.new_bool_var(f"x_{t}") for t in ids}
    active, owner = {}, {}
    for job in jobs:
        a = active[job["id"]] = model.new_bool_var(f"a_{job['id']}")
        model.add_max_equality(a, [x[t] for t in job["tender_ids"]])
        for s in staff:
            if job["skill"] in s["skills"]:
                owner[job["id"], s["id"]] = model.new_bool_var(f"z_{job['id']}_{s['id']}")
        model.add(sum(v for (j, _), v in owner.items() if j == job["id"]) == a)
    minutes = {j["id"]: j["minutes"] for j in jobs}
    for s in staff:
        model.add(sum(minutes[j] * v for (j, r), v in owner.items() if r == s["id"]) <= capacity[s["id"]])

    if pins:
        for (j, r), v in owner.items():
            if j in pins and r != pins[j]:
                model.add(v == 0)
    # Trọng số đủ lớn để giữ đúng thứ tự: số gói, rồi số phút, rồi độ ưu tiên, cuối cùng là giữ nguyên người máy đã xếp.
    w_minutes = sum(t["priority"] for t in tenders) + 1
    w_count = (sum(minutes.values()) + 1) * w_minutes
    goal = (sum((w_count + t["priority"]) * x[t["id"]] for t in tenders)
            - w_minutes * sum(minutes[j] * a for j, a in active.items()))
    if auto:
        goal = goal * (len(jobs) + 1) + sum(owner[a["id"], a["staff_id"]] for a in auto["assignments"])
    model.maximize(goal)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = TIME_LIMIT_SECONDS
    solver.parameters.random_seed = 42
    solver.parameters.num_workers = 1  # cùng đầu vào luôn ra cùng phân công khi quay lại
    status = solver.solve(model)
    result = {"status": solver.status_name(status), "solve_ms": round(solver.wall_time * 1000)}
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return result | {"selected": [], "excluded": [], "assignments": [], "staff_load": [],
                         "baseline_minutes": 0, "optimized_minutes": 0}

    selected = [t for t in ids if solver.value(x[t])]
    job_by_id = {j["id"]: j for j in jobs}
    assignments = [job_by_id[j] | {"staff_id": r} for (j, r), v in owner.items() if solver.value(v)]
    return result | {
        "selected": selected,
        "excluded": [_explain_pins(t, selected, tasks, capacity, sharing, pins) if auto and t in auto["selected"]
                     else _explain(t, selected, tasks, staff, capacity, sharing) for t in ids if t not in selected],
        "assignments": assignments,
        "staff_load": [
            {"staff_id": s["id"], "capacity_minutes": capacity[s["id"]],
             "used_minutes": sum(a["minutes"] for a in assignments if a["staff_id"] == s["id"])}
            for s in staff
        ],
        "baseline_minutes": total_minutes(tasks, selected, sharing=False),
        "optimized_minutes": sum(a["minutes"] for a in assignments),
    }
