"""Lập kế hoạch toàn danh mục: loại hình dùng chung, xếp lịch, và bộ kiểm tra độc lập với bộ tối ưu.

Lịch là xếp tham lam theo thứ tự phụ thuộc, không phải lời giải tối ưu. Không tìm được lịch thì nói rõ, không coi là không có lịch.
"""

from datetime import date, timedelta

from engine import remedy
from engine.reuse import WORK_OF, work_key

DAY_MINUTES = 240  # giả định mỗi người dành 4 giờ mỗi ngày làm việc cho hồ sơ thầu
HOLIDAYS = {date(2027, 1, 1)}
WORKS = set(WORK_OF.values())


def work_of(task_id: str) -> str | None:
    """`S4-T3-own`, `S4-P02` và `S4` cùng là việc S4."""
    head = task_id.split("-")[0]
    return head if head in WORKS or head.startswith("N_") else None


def classify(task: dict, rows_by_tender: dict[str, list[dict]]) -> dict:
    """FULL: cùng ngưỡng. PARTIAL: lõi chung, phải kiểm tra ngưỡng riêng. UNIQUE: một gói. UNVERIFIED: chưa đủ căn cứ."""
    work = work_of(task["id"])
    rows = [r for t in task["tender_ids"] for r in rows_by_tender.get(t, []) if work_key(r["requirement"]) == work] if work else []
    needs = {}
    for r in rows:
        q = r["requirement"]
        needs.setdefault(q["attribute"], {})[q["tender_id"]] = f"{q['value']} {q['unit']}" if q["value"] is not None else "phải có"
    differ = {a: by for a, by in needs.items() if len(set(by.values())) > 1}
    if not task["shared"] or len(task["tender_ids"]) < 2:
        kind, reason = "UNIQUE", "Chỉ phục vụ một gói"
    elif any(r["requirement"]["needs_review"] for r in rows):
        kind, reason = "UNVERIFIED", "Còn yêu cầu chờ xác nhận"
    elif differ:
        kind, reason = "PARTIAL", "Làm chung phần lõi, kiểm tra riêng ngưỡng của từng gói"
    else:
        kind, reason = "FULL", "Các gói yêu cầu như nhau"
    return {"reuse_type": kind, "reuse_reason": reason, "differences": differ, "requirement_ids": [r["requirement"]["id"] for r in rows]}


def mode_of(job: dict, reuse_type: str) -> tuple[str, str]:
    if job["kind"] == "review":
        return "REVIEW", "Người phụ trách kiểm tra kết quả chung có dùng được cho gói này không"
    if work_of(job["task_id"]):
        return ("ASSISTED", "Hệ thống soạn từ minh chứng, người sửa phần khác nhau giữa các gói") if reuse_type == "PARTIAL" \
            else ("STANDARD", "Đủ minh chứng, hệ thống tạo kết quả rồi người duyệt")
    return "EXPERT", "Cần người có chuyên môn thực hiện"


def working_days(start: date, end: date) -> list[date]:
    days = (start + timedelta(days=n) for n in range((end - start).days + 1))
    return [d for d in days if d.weekday() < 5 and d not in HOLIDAYS]


def dependencies(jobs: list[dict]) -> dict[str, list[str]]:
    """Kiểm tra riêng chờ việc chung; ghép hồ sơ chờ mọi phần của gói; rà soát cuối chờ ghép hồ sơ."""
    stage = lambda j: 0 if j["kind"] != "own" or work_of(j["task_id"]) or j["skill"] in ("tech", "finance") else 1 if j["skill"] == "bid" else 2
    out = {}
    for j in jobs:
        if j["kind"] == "review":
            out[j["id"]] = [k["id"] for k in jobs if k["kind"] == "shared" and k["task_id"] == j["task_id"]]
        else:
            out[j["id"]] = [k["id"] for k in jobs if stage(k) < stage(j) and set(k["tender_ids"]) & set(j["tender_ids"])]
    return out


def schedule(jobs: list[dict], tenders: list[dict], today: date) -> list[dict]:
    """Thêm start, end (phút làm việc tính từ ngày mai) và ngày tương ứng."""
    depends = dependencies(jobs)
    longest = sum(j["minutes"] for j in jobs) // DAY_MINUTES + 1  # số ngày làm việc nhiều nhất, khi mọi việc phải nối tiếp nhau
    days = working_days(today + timedelta(days=1), today + timedelta(days=longest * 2 + 30))
    free, done, left = {}, {}, list(jobs)
    while left:
        ready = [j for j in left if all(d in done for d in depends[j["id"]])]
        start = lambda j: max([free.get(j["staff_id"], 0), *(done[d]["end"] for d in depends[j["id"]])])
        job = min(ready, key=lambda j: (start(j), j["kind"] != "shared", -j["minutes"], j["id"]))
        begin = start(job)
        end = begin + job["minutes"]
        done[job["id"]] = job | {"depends_on": depends[job["id"]], "start": begin, "end": end,
                                 "start_date": days[begin // DAY_MINUTES].isoformat(), "end_date": days[(end - 1) // DAY_MINUTES].isoformat()}
        free[job["staff_id"]] = end
        left.remove(job)
    return sorted(done.values(), key=lambda j: (j["start"], j["id"]))


def required(tasks: list[dict], selected: list[str], jobs: list[dict]) -> set[str]:
    """Mã mọi việc phải có của các gói được chọn: hoặc gói tự làm, hoặc có việc chung kèm phần kiểm tra riêng."""
    ids, out = {j["id"] for j in jobs}, set()
    for t in tasks:
        for x in t["tender_ids"]:
            if x in selected:
                out |= {t["id"], f"{t['id']}-{x}-review"} if t["shared"] and t["id"] in ids else {f"{t['id']}-{x}" if t["shared"] else t["id"]}
    return out


def check(jobs: list[dict], required: set[str], tenders: list[dict], staff: list[dict], capacity: dict[str, int]) -> list[dict]:
    """Kiểm tra lại từ đầu, không dùng kết quả trung gian của bộ tối ưu hay bộ xếp lịch."""
    by_id, people, due = {j["id"]: j for j in jobs}, {s["id"]: s for s in staff}, {t["id"]: remedy.due_date(t).isoformat() for t in tenders}
    skill = [j["name"] for j in jobs if j["skill"] not in people[j["staff_id"]]["skills"]]
    over = [s for s in people if sum(j["minutes"] for j in jobs if j["staff_id"] == s) > capacity[s]]
    overlap = [f"{a['id']} và {b['id']}" for n, a in enumerate(jobs) for b in jobs[n + 1:]
               if a["staff_id"] == b["staff_id"] and a["start"] < b["end"] and b["start"] < a["end"]]
    order = [j["id"] for j in jobs if any(d not in by_id or by_id[d]["end"] > j["start"] for d in j["depends_on"])]
    late = [f"{j['name']} ({t})" for j in jobs for t in j["tender_ids"] if j["end_date"] > due[t]]
    results = (("Đủ mọi việc đã có giờ công", sorted(required - set(by_id))), ("Đúng kỹ năng", skill), ("Không ai vượt giờ", over),
               ("Không ai làm hai việc cùng lúc", overlap), ("Đúng thứ tự phụ thuộc", order), ("Xong trước mốc nội bộ", late))
    return [{"name": name, "ok": not bad, "problems": bad} for name, bad in results]
