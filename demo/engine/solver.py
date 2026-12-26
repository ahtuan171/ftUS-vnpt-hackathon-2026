"""Chọn danh mục bằng OR-Tools CP-SAT (DEMO_FEATURES mục 6). Đơn vị: phút, số nguyên."""

from ortools.sat.python import cp_model

TIME_LIMIT_SECONDS = 8


def _job(task, job_id, kind, tenders, minutes) -> dict:
    return {"id": job_id, "task_id": task["id"], "name": task["name"], "kind": kind, "skill": task["skill"], "tender_ids": tenders, "minutes": minutes}


def _options(task: dict, tenders: list[str]) -> tuple[list[dict], list[dict]]:
    """Hai cách làm một việc: mỗi gói tự làm, hoặc làm phần chung một lần rồi kiểm tra riêng. Cách sau rỗng nếu không dùng chung được."""
    own = [_job(task, f"{task['id']}-{t}" if task["shared"] else task["id"], "own", [t], task["minutes"]) for t in tenders]
    if not task["shared"] or len(tenders) < 2:  # một gói thì không có gì để dùng chung
        return own, []
    reviews = task.get("reviews", {})
    return own, [_job(task, task["id"], "shared", tenders, task.get("core_minutes", task["minutes"]))] + [
        _job(task, f"{task['id']}-{t}-review", "review", [t], reviews.get(t, task["review_minutes"])) for t in tenders]


def expand_tasks(tasks: list, tender_ids: list, sharing: bool) -> list[dict]:
    """Đổi danh sách việc thành các đầu việc thực tế của những gói đang xét. Làm chung mà không ít giờ hơn thì giữ làm riêng."""
    jobs, cost = [], lambda option: sum(j["minutes"] for j in option)
    for task in tasks:
        own, shared = _options(task, [t for t in task["tender_ids"] if t in tender_ids])
        jobs += shared if sharing and shared and cost(shared) < cost(own) else own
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


def optimize(tenders: list, tasks: list, staff: list, staff_hours: dict, sharing: bool, value: dict | None = None) -> dict:
    """value: điểm của từng gói khi muốn ưu tiên thứ khác số gói, ví dụ lợi nhuận nếu trúng (số nguyên)."""
    capacity = {s["id"]: round(staff_hours.get(s["id"], s["hours"]) * 60) for s in staff}
    ids = [t["id"] for t in tenders]
    model = cp_model.CpModel()
    x = {t: model.new_bool_var(f"x_{t}") for t in ids}
    jobs, active, owner = [], {}, {}

    def add(job, on):
        """on: danh sách biến phải cùng bật thì việc này mới phải làm."""
        a = active[job["id"]] = model.new_bool_var(f"a_{job['id']}")
        model.add_min_equality(a, on)
        for s in staff:
            if job["skill"] in s["skills"]:
                owner[job["id"], s["id"]] = model.new_bool_var(f"z_{job['id']}_{s['id']}")
        model.add(sum(v for (j, _), v in owner.items() if j == job["id"]) == a)
        jobs.append(job)

    for task in tasks:
        own, shared = _options(task, [t for t in task["tender_ids"] if t in ids])
        if not sharing or not shared:
            for job in own:
                add(job, [x[job["tender_ids"][0]]])
            continue
        # Bộ tối ưu tự chọn làm chung hay làm riêng, vì còn ít gói thì làm riêng có thể rẻ hơn.
        once = model.new_bool_var(f"once_{task['id']}")
        model.add(sum(x[t] for t in shared[0]["tender_ids"]) >= 1).only_enforce_if(once)
        add(shared[0], [once])
        for job in shared[1:]:
            add(job, [x[job["tender_ids"][0]], once])
        for job in own:
            add(job, [x[job["tender_ids"][0]], once.negated()])
    minutes = {j["id"]: j["minutes"] for j in jobs}
    for s in staff:
        model.add(sum(minutes[j] * v for (j, r), v in owner.items() if r == s["id"]) <= capacity[s["id"]])

    # Trọng số đủ lớn để giữ đúng thứ tự: số gói (hoặc value), rồi số phút, rồi độ ưu tiên.
    w_minutes = sum(t["priority"] for t in tenders) + 1
    w_count = (sum(minutes.values()) + 1) * w_minutes
    model.maximize(
        sum((w_count * (value[t["id"]] if value else 1) + t["priority"]) * x[t["id"]] for t in tenders)
        - w_minutes * sum(minutes[j] * a for j, a in active.items())
    )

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
    # Việc chung chỉ phục vụ các gói được chọn: gói bị loại vẫn có tên trong nhóm nhưng không có trong kế hoạch.
    assignments = [job_by_id[j] | {"staff_id": r, "tender_ids": [t for t in job_by_id[j]["tender_ids"] if t in selected]}
                   for (j, r), v in owner.items() if solver.value(v)]
    return result | {
        "selected": selected,
        "excluded": [_explain(t, selected, tasks, staff, capacity, sharing) for t in ids if t not in selected],
        "assignments": assignments,
        "staff_load": [
            {"staff_id": s["id"], "capacity_minutes": capacity[s["id"]],
             "used_minutes": sum(a["minutes"] for a in assignments if a["staff_id"] == s["id"])}
            for s in staff
        ],
        "baseline_minutes": total_minutes(tasks, selected, sharing=False),
        "optimized_minutes": sum(a["minutes"] for a in assignments),
    }
