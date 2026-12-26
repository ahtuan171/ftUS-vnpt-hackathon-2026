"""API từ danh mục tới hồ sơ: duyệt kế hoạch, thực hiện việc chung, hồ sơ từng gói, kho tri thức, báo cáo hiệu quả."""

import hashlib
import json
from datetime import datetime
from io import BytesIO
from typing import Annotated, Literal

from docx import Document
from fastapi import APIRouter, HTTPException, Response
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from pydantic import BaseModel, Field

from engine import bidfile, execution, planning, remedy, rules, solver, supply
from engine.reuse import work_key

from . import cluster
from .state import state
from .workflow import _file, _pages, lock

router = APIRouter(prefix="/api")
now = lambda: datetime.now().isoformat(timespec="seconds")
sign = lambda value: hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


def _person(staff_id: str, skill: str | None = None) -> dict:
    """Bản demo chưa có đăng nhập: người dùng chọn vai, server vẫn kiểm tra vai đó có quyền không."""
    found = next((s for s in state.company["staff"] if s["id"] == staff_id), None)
    if not found:
        raise HTTPException(422, f"Không có nhân sự {staff_id}")
    if skill and skill not in found["skills"]:
        raise HTTPException(403, f"{staff_id} ({found['role']}) không có quyền duyệt")
    return found


# ---------- Phase 2: danh mục ----------

def _signature() -> str:
    return sign([[t["id"], t["deadline"], t["offered_product_id"], state.assess(t["id"])["qualification"]] for t in state.tenders] + [cluster.main_tasks(), state.supply])


def _capacity(hours: dict[str, float]) -> dict[str, int]:
    return {s["id"]: round(hours.get(s["id"], s["hours"]) * 60) for s in state.company["staff"]}


def _plan(tenders: list[dict], tasks: list[dict], hours: dict, sharing: bool, reuse_type: dict, value: dict | None = None) -> dict:
    staff = state.company["staff"]
    result = solver.optimize(tenders, tasks, staff, hours, sharing, value)
    chosen = [t for t in tenders if t["id"] in result["selected"]]
    jobs = planning.schedule(result["assignments"], chosen, state.today())
    required = planning.required(tasks, result["selected"], jobs)
    for j in jobs:
        j["mode"], j["mode_reason"] = planning.mode_of(j, reuse_type.get(j["task_id"], "UNIQUE"))
    checks = planning.check(jobs, required, chosen, staff, _capacity(hours))
    return {k: result[k] for k in ("status", "selected", "excluded", "baseline_minutes", "optimized_minutes")} | {"jobs": jobs, "checks": checks}


class Hours(BaseModel):
    staff_hours: dict[str, Annotated[float, Field(ge=0, le=168)]] = {}
    objective: Literal["count", "profit"] = "count"


def _delivery(tender_ids: list[str]) -> list[dict]:
    """Nếu trúng mọi gói trong kế hoạch thì có giao kịp không. Tính riêng với giờ chuẩn bị hồ sơ."""
    value = lambda facts, key: facts.get(key, {}).get("value")
    facts = {t: _facts(t) for t in tender_ids}
    return supply.check([{"tender_id": t, "items": value(f, "items"), "days": value(f, "delivery_days")} for t, f in facts.items()], state.supply)


def _warnings(missing: list[dict], delivery: list[dict]) -> list[str]:
    """Những điều người duyệt phải ghi lý do nếu vẫn muốn duyệt kế hoạch."""
    return [f"Chưa có giờ công: {m['name']} ({', '.join(m['tender_ids'])})" for m in missing] + [
        f"{'Không đủ khả năng giao' if d['ok'] is False else 'Chưa rõ khả năng giao'}: {d['name']}. {d['detail']}" for d in delivery if d["ok"] is not True]


def _overview(hours: dict, objective: str = "count") -> dict:
    today, assess = state.today(), {t["id"]: state.assess(t["id"]) for t in state.tenders}
    planned = {t["id"] for t in state.planned_tenders()}
    main, conditional, out = [], [], []
    for t in state.tenders:
        q = assess[t["id"]]["qualification"]
        if t["deadline"] < today.isoformat():
            out.append({"tender_id": t["id"], "reason": "Đã quá hạn nộp"})
        elif t["id"] not in planned:
            out.append({"tender_id": t["id"], "reason": "Chưa có danh sách việc và giờ công"})
        elif q == "QUALIFIED":
            main.append(t)
        elif q == "CONDITIONAL":
            conditional.append(t)
            out.append({"tender_id": t["id"], "reason": "Còn điều kiện cần bổ sung"})
        else:
            out.append({"tender_id": t["id"], "reason": "Có điều kiện không khả thi" if q == "INELIGIBLE" else "Chưa đủ căn cứ về điều kiện bắt buộc"})
    rows = {i: a["rows"] for i, a in assess.items()}
    approved, ids = cluster.main_tasks(), [t["id"] for t in main]
    tasks = [t | planning.classify(t, rows) for t in approved]
    kinds = {t["id"]: t["reuse_type"] for t in [*(t | planning.classify(t, rows) for t in state.tasks), *tasks]}
    groups = (state.clusters or {"groups": []})["groups"]
    # Lợi nhuận là số người dùng nhập, chưa nhập thì tính 0 và báo trên trang. Tính theo triệu VND cho bộ tối ưu.
    value = {t["id"]: state.profits.get(t["id"], 0) // 10**6 for t in state.tenders} if objective == "profit" else None
    shared = _plan(main, approved, hours, True, kinds, value)
    missing, delivery = cluster.missing_efforts(shared["selected"]), _delivery(shared["selected"])
    potential = _plan(main, state.tasks, hours, True, kinds, value) if main else shared
    return {"main": {"shared": shared, "separate": _plan(main, approved, hours, False, kinds, value)}, "objective": objective,
            # Mô phỏng trước khi gom: coi như duyệt mọi nhóm. Chỉ để xem trước, không dùng để giao việc.
            "potential": potential, "potential_delivery": _delivery(potential["selected"]),
            "profits": {i: state.profits.get(i) for i in ids}, "delivery": delivery, "warnings": _warnings(missing, delivery),
            # Mô phỏng coi như mọi việc có định mức đều làm chung được, nên không dùng để giao việc.
            "conditional": _plan(main + conditional, state.tasks, hours, True, kinds) if conditional else None,
            "same_set": {"tender_ids": ids, "separate_minutes": solver.total_minutes(approved, ids, False), "shared_minutes": solver.total_minutes(approved, ids, True)},
            "groups": {"approved": len(cluster.approved_groups()), "total": len(groups)}, "missing_efforts": missing,
            "outside": out, "tasks": tasks, "day_hours": planning.DAY_MINUTES / 60}


@router.post("/portfolio/plan")
def post_plan(body: Hours):
    return _overview(body.staff_hours, body.objective)


class Supply(BaseModel):
    stock: int = Field(ge=0, le=10**7)
    weekly: int = Field(ge=0, le=10**7)


@router.put("/supply/{supply_id}")
def put_supply(supply_id: str, body: Supply):
    with lock:
        found = next((s for s in state.supply if s["id"] == supply_id), None)
        if not found:
            raise HTTPException(404, "Không có mặt hàng này")
        found |= body.model_dump()
        return found


class Profit(BaseModel):
    amount: int = Field(ge=0, le=10**15)


@router.put("/tenders/{tender_id}/profit")
def put_profit(tender_id: str, body: Profit):
    with lock:
        state.tender(tender_id)
        state.profits[tender_id] = body.amount
        return body.model_dump()


class ApprovePlan(Hours):
    staff_id: str
    reason: str = Field(default="", max_length=500)  # bắt buộc khi kế hoạch còn cảnh báo


@router.post("/portfolio/approve")
def post_approve_plan(body: ApprovePlan):
    with lock:
        who = _person(body.staff_id, "manage")
        view = _overview(body.staff_hours, body.objective)
        plan, reason = view["main"]["shared"], body.reason.strip()
        if not plan["selected"]:
            raise HTTPException(409, "Chưa có gói nào đủ điều kiện để đưa vào kế hoạch")
        if bad := [c["name"] for c in plan["checks"] if not c["ok"]]:
            raise HTTPException(409, "Kế hoạch chưa qua kiểm tra: " + ", ".join(bad))
        if view["warnings"] and not reason:
            raise HTTPException(409, "Cần ghi lý do vì kế hoạch còn cảnh báo. " + "; ".join(view["warnings"]))
        state.portfolio = plan | {"objective": body.objective, "warnings": view["warnings"], "reason": reason if view["warnings"] else "", "approver": f"{who['role']} ({who['id']})", "approved_at": now(), "signature": _signature()}
        state.log("portfolio", None, f"{who['id']} duyệt kế hoạch {len(plan['selected'])} gói, {len(plan['jobs'])} việc")
    return get_work()


# ---------- Phase 3: thực hiện ----------

def _output_state(output: dict) -> str:
    if output["status"] == "VERIFIED" and execution.is_stale(output, state.company["evidence"]):
        return "STALE"
    return output["status"]


def _use_signature(checks: list[dict]) -> str:
    return sign([[c["requirement_id"], c["need"], c["evidence_id"], c["evidence_version"]] for c in checks])


def _use(output: dict, tender_id: str) -> dict:
    """Trạng thái dùng một kết quả chung cho một gói. Luôn kiểm tra lại, không tin xác nhận cũ."""
    checks = execution.check_for(output, state.assess(tender_id))
    saved = state.applicability.get(f"{output['id']}|{tender_id}")
    if _output_state(output) != "VERIFIED":
        status = "WAITING" if output["status"] == "NEEDS_REVIEW" else "STALE"
    elif not execution.applicable(checks):
        status = "FAIL"
    elif not saved:
        status = "READY"
    else:
        status = "PASS" if saved["signature"] == _use_signature(checks) and saved["output_version"] == output["version"] else "STALE"
    return {"output_id": output["id"], "tender_id": tender_id, "status": status, "checks": checks, "reviewer": saved and saved["reviewer"],
            "reused_from": saved and saved.get("reused_from")}


def _output_of(job_id: str) -> dict | None:
    return next((o for o in state.outputs if o["job_id"] == job_id and o["status"] != "REVOKED"), None)


def _adapt(output: dict, tender_id: str) -> dict | None:
    """Phần riêng của gói khi các gói dùng chung kết quả có mức yêu cầu khác nhau."""
    lines = execution.adapt(output, {t["id"]: state.assess(t["id"]) for t in state.tenders if t["id"] in {*output["tender_ids"], tender_id}}, tender_id)
    saved = state.applicability.get(f"{output['id']}|{tender_id}", {}).get("adapt")
    return {"lines": lines, "text": saved or execution.adapt_text(lines), "saved": bool(saved)} if lines else None


def _job_view(job: dict, done: set[str]) -> dict:
    ready = "READY" if set(job["depends_on"]) <= done else "PLANNED"
    view = job | {"output": None, "use": None, "adapt": None, "result": state.results.get(job["id"]), "actual": state.timelogs.get(job["id"])}
    if job["kind"] == "review":
        output = _output_of(job["task_id"])
        view["use"] = _use(output, job["tender_ids"][0]) if output else None
        view["adapt"] = _adapt(output, job["tender_ids"][0]) if output else None
        status = {None: ready, "PASS": "VERIFIED", "READY": "READY", "FAIL": "BLOCKED", "STALE": "STALE", "WAITING": "PLANNED"}[view["use"] and view["use"]["status"]]
    elif planning.work_of(job["task_id"]):
        view["output"] = _output_of(job["id"])
        status = _output_state(view["output"]) if view["output"] else ready
    else:
        status = view["result"]["status"] if view["result"] else ready
    return view | {"status": status}


@router.get("/work")
def get_work():
    if not state.portfolio:
        return None
    done, jobs = set(), []
    for job in state.portfolio["jobs"]:  # đã xếp theo thời gian nên việc phụ thuộc luôn đứng trước
        view = _job_view(job, done)
        if view["status"] == "VERIFIED":
            done.add(job["id"])
        jobs.append(view)
    return state.portfolio | {"jobs": jobs, "stale": state.portfolio["signature"] != _signature()}


def _job(job_id: str) -> dict:
    work = get_work()
    found = next((j for j in work["jobs"] if j["id"] == job_id), None) if work else None
    if not found:
        raise HTTPException(404, "Không có việc này trong kế hoạch đã duyệt")
    return found


@router.post("/work/{job_id}/execute")
def post_execute(job_id: str):
    """Chạy lại khi dữ liệu chưa đổi thì trả đúng kết quả cũ, không tạo bản trùng."""
    with lock:
        job = _job(job_id)
        if job["kind"] == "review" or not planning.work_of(job["task_id"]):
            raise HTTPException(409, "Việc này do người thực hiện, hệ thống không tạo kết quả thay")
        old = job["output"]
        if old and not execution.is_stale(old, state.company["evidence"]):
            return get_work()
        content = execution.build(job["task_id"], {t: state.assess(t) for t in job["tender_ids"]})
        if not content:
            raise HTTPException(409, "Chưa có minh chứng nào đạt để tạo kết quả")
        if old:
            old["history"].append({k: v for k, v in old.items() if k != "history"})
            old |= content | {"version": old["version"] + 1, "status": "NEEDS_REVIEW", "reviewer": None, "created_at": now()}
        else:
            state.outputs.append({"id": f"O{len(state.outputs) + 1:02}", "job_id": job_id, "name": job["name"], "tender_ids": job["tender_ids"], "version": 1,
                                  "status": "NEEDS_REVIEW", "note": "", "reviewer": None, "created_at": now(), "history": []} | content)
        state.log("work", None, f"Tạo kết quả: {job['name']}")
        return get_work()


class ReviewOutput(BaseModel):
    staff_id: str
    note: str = Field(default="", max_length=2000)


@router.post("/work/{job_id}/verify")
def post_verify(job_id: str, body: ReviewOutput):
    """Duyệt kết quả chung, xác nhận dùng cho một gói, hoặc duyệt phần chuyên gia đã làm."""
    with lock:
        job, who = _job(job_id), _person(body.staff_id)
        if job["kind"] == "review":
            use = job["use"]
            if not use or use["status"] not in ("READY", "STALE") or _output_state(_output_of(job["task_id"])) != "VERIFIED":
                raise HTTPException(409, "Kết quả chung chưa được duyệt, hoặc không dùng được cho gói này")
            _apply(_output_of(job["task_id"]), job["tender_ids"][0], who, adapt=body.note.strip() or (job["adapt"] and job["adapt"]["text"]))
        elif job["output"]:
            if job["status"] != "NEEDS_REVIEW":
                raise HTTPException(409, "Kết quả này không ở trạng thái chờ duyệt")
            if execution.is_stale(job["output"], state.company["evidence"]):
                raise HTTPException(409, "Minh chứng đã đổi, hãy tạo lại kết quả trước khi duyệt")
            job["output"] |= {"status": "VERIFIED", "reviewer": who["id"], "note": body.note.strip()}
            if job["kind"] == "own":
                _apply(job["output"], job["tender_ids"][0], who)
        elif job["result"] and job["result"]["status"] == "NEEDS_REVIEW":
            job["result"] |= {"status": "VERIFIED", "reviewer": who["id"]}
        else:
            raise HTTPException(409, "Việc này chưa có kết quả để duyệt")
        state.log("work", job["tender_ids"][0] if len(job["tender_ids"]) == 1 else None, f"{who['id']} xác minh: {job['name']}")
        return get_work()


def _apply(output: dict, tender_id: str, who: dict, reused_from: str | None = None, adapt: str | None = None):
    checks = execution.check_for(output, state.assess(tender_id))
    if not execution.applicable(checks):
        raise HTTPException(409, "Kết quả này không đáp ứng yêu cầu của gói")
    state.applicability[f"{output['id']}|{tender_id}"] = {"output_version": output["version"], "signature": _use_signature(checks), "reviewer": who["id"],
                                                         "at": now(), "reused_from": reused_from, "adapt": adapt}


class Result(BaseModel):
    text: str = Field(min_length=5, max_length=5000)
    staff_id: str


@router.post("/work/{job_id}/result")
def post_result(job_id: str, body: Result):
    with lock:
        job, who = _job(job_id), _person(body.staff_id)
        if job["mode"] != "EXPERT":
            raise HTTPException(409, "Việc này do hệ thống soạn từ minh chứng")
        if job["status"] == "PLANNED":
            raise HTTPException(409, "Còn việc phải xong trước")
        if job["skill"] not in who["skills"]:
            raise HTTPException(403, f"{who['id']} không có chuyên môn cho việc này")
        state.results[job_id] = {"text": body.text.strip(), "by": who["id"], "at": now(), "status": "NEEDS_REVIEW", "reviewer": None}
        return get_work()


class TimeLog(BaseModel):
    """Mỗi phút chỉ thuộc một loại: làm, kiểm tra hoặc sửa lại."""
    execution: int = Field(default=0, ge=0, le=200 * 60)
    review: int = Field(default=0, ge=0, le=200 * 60)
    rework: int = Field(default=0, ge=0, le=200 * 60)


@router.put("/work/{job_id}/time")
def put_time(job_id: str, body: TimeLog):
    with lock:
        job, total = _job(job_id), body.execution + body.review + body.rework
        if not total:
            raise HTTPException(422, "Chưa nhập giờ nào")
        if job["kind"] == "review" and body.execution:
            raise HTTPException(422, "Việc kiểm tra riêng chỉ ghi giờ kiểm tra hoặc sửa lại, giờ làm đã ghi ở việc chung")
        state.timelogs[job_id] = body.model_dump() | {"minutes": total, "simulated": False}
        return get_work()


# ---------- Phase 4: hồ sơ từng gói ----------

def _facts(tender_id: str) -> dict:
    files = dict.fromkeys(r["file_id"] for r in state.requirements if r["tender_id"] == tender_id and r["file_id"])
    facts = {}
    for f in files:
        facts = bidfile.read_facts(_pages(_file(f))) | facts
    return facts


def _checked(row: dict) -> dict | None:
    """Xác nhận tay chỉ có giá trị với đúng phiên bản minh chứng lúc xác nhận."""
    saved, e = state.checks.get(row["requirement"]["id"]), row["evidence"]
    return saved if saved and e and [saved["evidence_id"], saved["evidence_version"]] == [e["id"], e["version"]] else None


def _planned_works(tender_id: str) -> set[str]:
    return {planning.work_of(j["task_id"]) for j in (state.portfolio or {"jobs": []})["jobs"] if tender_id in j["tender_ids"]}


def _trace(tender_id: str, assessment: dict) -> dict[str, dict]:
    """Từng yêu cầu đang ở mức nào: thiếu minh chứng, có minh chứng, đã làm, đã kiểm tra; kèm việc và kết quả đã dùng."""
    names = {t["id"]: t["name"] for t in state.base_tasks} | {w["id"]: w["name"] for w in cluster._works([state.tender(tender_id)]).values()}
    planned, uses = _planned_works(tender_id), {}
    for o in state.outputs:
        if o["status"] != "REVOKED" and (tender_id in o["tender_ids"] or f"{o['id']}|{tender_id}" in state.applicability):
            use = _use(o, tender_id)
            # Gói có thể vừa có kết quả riêng vừa dùng lại kết quả cũ: lấy bản đã xác nhận.
            if o["work_id"] not in uses or use["status"] == "PASS":
                uses[o["work_id"]] = (o, use)
    out = {}
    for r in assessment["rows"]:
        key, checked = work_key(r["requirement"]), _checked(r)
        output, use = uses.get(key, (None, None))
        stage = bidfile.EVIDENCE
        if r["status"] != rules.MET:
            stage = bidfile.MISSING
        elif checked or use and use["status"] == "PASS":
            stage = bidfile.VERIFIED
        elif use and use["status"] in ("WAITING", "READY"):
            stage = bidfile.PREPARED
        out[r["requirement"]["id"]] = {"stage": stage, "work": {"id": key, "name": names.get(key, r["requirement"]["text"]), "tender_ids": output["tender_ids"] if output else [tender_id]},
                                       "output": output and {"id": output["id"], "version": output["version"], "stale": use["status"] == "STALE"}, "checked_by": checked and checked["by"],
                                       "manual": stage == bidfile.EVIDENCE and key.startswith("N_") and key not in planned}
    return out


def _works(assessment: dict, trace: dict[str, dict]) -> dict[str, str]:
    """Mỗi phần việc mà điều kiện bắt buộc của gói cần: đã có người kiểm tra cho gói này chưa."""
    out = {}
    for r in assessment["rows"]:
        if r["requirement"]["mandatory"]:
            t = trace[r["requirement"]["id"]]
            ok = t["stage"] == bidfile.VERIFIED and out.get(t["work"]["name"], bidfile.PASS) == bidfile.PASS
            out[t["work"]["name"]] = bidfile.PASS if ok else "MISSING"
    return out


def _source_signature(tender_id: str, assessment: dict) -> str:
    """Những gì bản nháp được lập từ đó."""
    return sign([state.tender(tender_id)["offered_product_id"], _solution(tender_id)] + [
        [r["requirement"]["id"], r["requirement"]["text"], r["requirement"]["value"], r["status"], r["evidence"] and [r["evidence"]["id"], r["evidence"]["version"]]] for r in assessment["rows"]])


def _solution(tender_id: str) -> str | None:
    """Phương án kỹ thuật do chuyên gia làm và đã được duyệt."""
    ids = [j["id"] for j in (state.portfolio or {"jobs": []})["jobs"] if j["tender_ids"] == [tender_id] and j["skill"] == "tech" and j["mode"] == "EXPERT"]
    return "\n".join(state.results[i]["text"] for i in ids if state.results.get(i, {}).get("status") == "VERIFIED") or None


def _adaptations(tender_id: str) -> list[dict]:
    """Phần điều chỉnh riêng đã được xác nhận, đi kèm hồ sơ của gói."""
    out = []
    for o in state.outputs:
        saved = state.applicability.get(f"{o['id']}|{tender_id}")
        if saved and saved.get("adapt") and _use(o, tender_id)["status"] == "PASS":
            out.append({"output_id": o["id"], "version": o["version"], "name": o["name"], "text": saved["adapt"], "reviewer": saved["reviewer"]})
    return out


def _bid(tender_id: str) -> dict:
    tender, assessment = state.tender(tender_id), state.assess(tender_id)
    saved, facts, trace = state.bids.get(tender_id), _facts(tender_id), _trace(tender_id, assessment)
    works = _works(assessment, trace)
    participation = state.package.get(tender_id, {}).get("status") == "APPROVED"
    jobs = (state.portfolio or {"jobs": []})["jobs"]
    owners = {planning.work_of(j["task_id"]): j["staff_id"] for j in jobs if tender_id in j["tender_ids"] and planning.work_of(j["task_id"]) and j["kind"] != "review"}
    view = {"tender_id": tender_id, "status": "NONE", "facts": facts, "matrix": assessment["rows"], "qualification": assessment["qualification"], "participation": participation,
            "checklist": bidfile.checklist(assessment, rules.compliance_issues(assessment), owners, remedy.due_date(tender).isoformat(), trace),
            "adapt": _adaptations(tender_id), "lesson": "",
            "revision": 0, "sections": [], "quote": None, "findings": [], "final": None, "submission": None, "outcome": None}
    if not saved:
        return view
    fresh = saved["source"] == _source_signature(tender_id, assessment)
    findings = bidfile.check(assessment, saved["sections"], saved["quote"], facts, works, participation, fresh)
    ready = not any(f["blocking"] and f["status"] != bidfile.PASS for f in findings)
    content = sign([saved["sections"], saved["quote"], saved["source"]])
    status = "READY_FOR_REVIEW" if ready else "IN_PREPARATION"
    if saved["final"]:
        status = "READY_FOR_SUBMISSION" if ready and saved["final"]["content"] == content else "STALE"
    if saved["submission"]:
        status = "SUBMITTED"
    return view | saved | {"findings": findings, "status": status, "content": content}


@router.get("/bids/{tender_id}")
def get_bid(tender_id: str):
    return _bid(tender_id)


def _open_bid(tender_id: str) -> dict:
    state.tender(tender_id)
    saved = state.bids.get(tender_id)
    if not saved:
        raise HTTPException(409, "Chưa tạo hồ sơ cho gói này")
    if saved["submission"]:
        raise HTTPException(409, "Hồ sơ đã nộp nên không sửa được")
    return saved


@router.post("/bids/{tender_id}/generate")
def post_generate(tender_id: str):
    """Tạo lại thì giữ các mục người dùng đã sửa tay."""
    with lock:
        tender, assessment = state.tender(tender_id), state.assess(tender_id)
        if not assessment["rows"]:
            raise HTTPException(409, "Gói này chưa có yêu cầu nào từ HSMT")
        old = _open_bid(tender_id) if tender_id in state.bids else None
        product = next(p["name"] for p in state.catalog["products"] if p["id"] == tender["offered_product_id"])
        sections = bidfile.draft(tender, state.company["name"], product, assessment, _solution(tender_id))
        edited = {s["key"]: s for s in old["sections"] if s["edited"]} if old else {}
        state.bids[tender_id] = {"revision": old["revision"] + 1 if old else 1, "sections": [edited.get(s["key"], s) for s in sections], "quote": old and old["quote"],
                                 "source": _source_signature(tender_id, assessment), "final": old and old["final"], "submission": None, "outcome": None}
        state.log("bid", tender_id, f"Tạo hồ sơ bản {state.bids[tender_id]['revision']}")
        return _bid(tender_id)


class ManualCheck(BaseModel):
    staff_id: str


@router.post("/bids/{tender_id}/checklist/{requirement_id}/verify")
def post_checklist(tender_id: str, requirement_id: str, body: ManualCheck):
    """Người dùng tự kiểm tra tài liệu của yêu cầu không có việc trong kế hoạch. Không dùng để bỏ qua kết quả chung."""
    with lock:
        _open_bid(tender_id)
        who, assessment = _person(body.staff_id), state.assess(tender_id)
        row = next((r for r in assessment["rows"] if r["requirement"]["id"] == requirement_id), None)
        if not row:
            raise HTTPException(404, "Gói này không có yêu cầu đó")
        if not _trace(tender_id, assessment)[requirement_id]["manual"]:
            raise HTTPException(409, "Yêu cầu này chưa đạt, hoặc phải hoàn tất ở phần Thực hiện")
        state.checks[requirement_id] = {"by": who["id"], "at": now(), "evidence_id": row["evidence"]["id"], "evidence_version": row["evidence"]["version"]}
        state.log("bid", tender_id, f"{who['id']} kiểm tra tài liệu cho {requirement_id}")
        return _bid(tender_id)


class SectionEdit(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


@router.patch("/bids/{tender_id}/sections/{key}")
def patch_section(tender_id: str, key: str, body: SectionEdit):
    with lock:
        bid = _open_bid(tender_id)
        section = next((s for s in bid["sections"] if s["key"] == key), None)
        if not section:
            raise HTTPException(404, "Không có mục này")
        section |= {"text": body.text.strip(), "edited": True}
        bid["revision"] += 1
        return _bid(tender_id)


class QuoteItem(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    unit: str = Field(max_length=30)
    quantity: int = Field(ge=0, le=10**7)
    unit_price: int = Field(ge=0, le=10**12)
    total: int = Field(ge=0, le=10**15)


class Quote(BaseModel):
    items: list[QuoteItem] = Field(min_length=1, max_length=200)
    tax_percent: float = Field(ge=0, le=100)
    grand_total: int = Field(ge=0, le=10**16)
    warranty_months: int = Field(ge=0, le=240)
    validity_days: int = Field(ge=0, le=1000)


@router.put("/bids/{tender_id}/quote")
def put_quote(tender_id: str, body: Quote):
    with lock:
        bid = _open_bid(tender_id)
        bid["quote"] = body.model_dump()
        bid["revision"] += 1
        return _bid(tender_id)


# Đơn giá giả lập theo loại hàng, chỉ để thử phần kiểm tra báo giá.
SAMPLE_PRICES = (("máy trạm", 38_000_000), ("máy tính xách tay", 18_500_000), ("phần mềm", 1_900_000), ("màn hình", 4_200_000))


@router.get("/bids/{tender_id}/sample-quote")
def get_sample_quote(tender_id: str, broken: bool = False):
    """Báo giá giả lập để điền thử. `broken`: bảo hành thiếu và cộng sai một dòng, để xem hệ thống chặn."""
    items = _facts(tender_id).get("items", {}).get("value", [])
    if not items:
        raise HTTPException(409, "Chưa đọc được danh mục hàng trong HSMT")
    rows = []
    for i in items:
        price = next((p for word, p in SAMPLE_PRICES if i["name"].lower().startswith(word)), 350_000)
        rows.append(i | {"unit_price": price, "total": price * i["quantity"]})
    months = next((r["value"] for r in state.requirements if r["tender_id"] == tender_id and r["attribute"] == "warranty" and r["value"] is not None), 24)
    if broken:
        rows[0]["total"] += 1_000_000
        months -= 12
    return {"items": rows, "tax_percent": 10, "grand_total": round(sum(r["total"] for r in rows) * 1.1), "warranty_months": max(months, 0), "validity_days": 90}


class Approver(BaseModel):
    staff_id: str


@router.post("/bids/{tender_id}/approve")
def post_final_approve(tender_id: str, body: Approver):
    with lock:
        bid, who = _open_bid(tender_id), _person(body.staff_id, "manage")
        view = _bid(tender_id)
        if bad := [f["name"] for f in view["findings"] if f["blocking"] and f["status"] != bidfile.PASS]:
            raise HTTPException(409, f"Còn {len(bad)} mục chặn: {', '.join(bad)}")
        bid["final"] = {"approver": f"{who['role']} ({who['id']})", "at": now(), "revision": bid["revision"], "content": view["content"], "findings": view["findings"]}
        state.log("bid", tender_id, f"{who['id']} duyệt hồ sơ bản {bid['revision']} để nộp")
        return _bid(tender_id)


class Submission(BaseModel):
    receipt: str = Field(min_length=2, max_length=200)
    staff_id: str


@router.post("/bids/{tender_id}/submission")
def post_submission(tender_id: str, body: Submission):
    """Ghi nhận việc đã nộp ở bên ngoài. Hệ thống không tự nộp."""
    with lock:
        bid, who = _open_bid(tender_id), _person(body.staff_id)
        view = _bid(tender_id)
        if view["status"] != "READY_FOR_SUBMISSION":
            raise HTTPException(409, "Chỉ ghi nhận được hồ sơ đã duyệt để nộp")
        # Giữ nguyên bản đã nộp, dù minh chứng sau này thay đổi.
        bid["submission"] = {"receipt": body.receipt.strip(), "by": who["id"], "at": now(), "revision": bid["revision"],
                             "matrix": json.loads(json.dumps(view["matrix"])), "checklist": view["checklist"], "adapt": view["adapt"]}
        state.log("bid", tender_id, f"{who['id']} ghi nhận đã nộp, mã {body.receipt.strip()}")
        return _bid(tender_id)


class Outcome(BaseModel):
    outcome: Literal["WON", "LOST", "DISQUALIFIED", "CANCELLED"]
    lesson: str = Field(default="", max_length=2000)


@router.post("/bids/{tender_id}/outcome")
def post_outcome(tender_id: str, body: Outcome):
    with lock:
        bid = state.bids.get(tender_id)
        if not bid or not bid["submission"]:
            raise HTTPException(409, "Chỉ ghi kết quả cho hồ sơ đã nộp")
        bid |= {"outcome": body.outcome, "lesson": body.lesson.strip() or bid.get("lesson", "")}
        return _bid(tender_id)


STAGE = {"MISSING": "Thiếu minh chứng", "EVIDENCE": "Có minh chứng", "PREPARED": "Đã làm, chờ kiểm tra", "VERIFIED": "Đã kiểm tra"}
FINDING = {"PASS": "Đạt", "FAIL": "Lỗi", "NOT_CHECKED": "Chưa kiểm tra"}


def _export_data(tender_id: str) -> tuple[str, dict]:
    bid = _bid(tender_id)
    if bid["status"] == "NONE":
        raise HTTPException(409, "Chưa tạo hồ sơ cho gói này")
    if bid["submission"]:
        bid |= {k: bid["submission"][k] for k in ("matrix", "checklist", "adapt") if k in bid["submission"]} | {"findings": bid["final"]["findings"]}
    approved = bid["status"] in ("READY_FOR_SUBMISSION", "SUBMITTED")
    label = f"Gói {tender_id}, bản {bid['revision']}. " + (f"Đã duyệt bởi {bid['final']['approver']} lúc {bid['final']['at']}" if approved else "BẢN NHÁP, CHƯA DUYỆT")
    return label + ". Prototype, dữ liệu công ty giả lập.", bid


def _made(c: dict) -> str:
    if c.get("output"):
        return f"{c['output']['id']}, bản {c['output']['version']}" + (" (hết hiệu lực)" if c["output"]["stale"] else "")
    return f"{c['checked_by']} kiểm tra tay" if c.get("checked_by") else ""


def _tables(bid: dict) -> list[tuple[str, list[list]]]:
    label = {rules.MET: "Đạt", rules.NOT_MET: "Chưa đạt", rules.UNVERIFIED: "Chưa xác minh"}
    return [
        ("Checklist", [["Trang HSMT", "Yêu cầu", "Bắt buộc", "Tài liệu", "Phần việc", "Kết quả đã dùng", "Mức sẵn sàng", "Việc cần làm", "Phụ trách", "Hạn"]] + [
            [c["page"], c["text"], "Có" if c["mandatory"] else "Không", c["document"] or "Chưa có", c.get("work", {}).get("name", ""), _made(c),
             STAGE.get(c.get("stage"), "Đã kiểm tra" if c["done"] else "Chưa"), c["action"], c["owner"] or "", c["due"]] for c in bid["checklist"]]),
        ("Ma tran dap ung", [["Trang HSMT", "Câu gốc", "Yêu cầu", "Đáp ứng", "Minh chứng", "Bản", "Kết quả", "Lý do"]] + [
            [r["requirement"]["page"], r["requirement"]["quote"], r["requirement"]["text"],
             f"{r['evidence']['value']} {r['evidence']['unit']}" if r["evidence"] and r["evidence"]["value"] is not None else "",
             r["evidence"]["source"] if r["evidence"] else "", r["evidence"]["version"] if r["evidence"] else "", label[r["status"]], r["reason"]] for r in bid["matrix"]]),
        ("Kiem tra", [["Kiểm tra", "Kết quả", "Chi tiết", "Chặn duyệt", "Nguồn"]] + [
            [f["name"], FINDING[f["status"]], f["detail"], "Có" if f["blocking"] else "Không", f["source"] or ""] for f in bid["findings"]])]


@router.get("/bids/{tender_id}/export.xlsx")
def get_bid_xlsx(tender_id: str):
    label, bid = _export_data(tender_id)
    wb = Workbook()
    wb.remove(wb.active)
    for title, table in _tables(bid):
        sheet = wb.create_sheet(title)
        for y, values in enumerate([[label], *table], 1):
            for x, value in enumerate(values, 1):
                cell = sheet.cell(y, x, value)
                if isinstance(value, str):
                    cell.data_type = "s"  # chữ bắt đầu bằng "=" không được thành công thức
                cell.alignment, cell.font = Alignment(wrap_text=y > 1, vertical="top"), Font(bold=y <= 2)
        for x in range(len(table[0])):
            sheet.column_dimensions["ABCDEFGHIJ"[x]].width = 26
        sheet.freeze_panes = "A3"
    out = BytesIO()
    wb.save(out)
    return Response(out.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="ho-so-{tender_id}.xlsx"'})


@router.get("/bids/{tender_id}/export.docx")
def get_bid_docx(tender_id: str):
    label, bid = _export_data(tender_id)
    doc = Document()
    doc.add_heading("Bản nháp hồ sơ kỹ thuật", 0)
    doc.add_paragraph(label)
    for s in bid["sections"]:
        doc.add_heading(s["title"], 1)
        for line in s["text"].splitlines():
            doc.add_paragraph(line.removeprefix("- "), style="List Bullet" if line.startswith("- ") else None)
    if bid["adapt"]:
        doc.add_heading("Phần điều chỉnh riêng cho gói này", 1)
        for a in bid["adapt"]:
            doc.add_paragraph(f"{a['name']} ({a['output_id']}, bản {a['version']})")
            for line in a["text"].splitlines():
                doc.add_paragraph(line.removeprefix("- "), style="List Bullet" if line.startswith("- ") else None)
    out = BytesIO()
    doc.save(out)
    return Response(out.getvalue(), media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": f'attachment; filename="ban-nhap-{tender_id}.docx"'})


# ---------- Phase 5: kho tri thức ----------

@router.get("/knowledge")
def get_knowledge():
    """Mỗi kết quả chung đã duyệt và đã dùng cho ít nhất một gói là một mục tri thức."""
    out = []
    for o in state.outputs:
        used = [k.split("|")[1] for k in state.applicability if k.startswith(o["id"] + "|")]
        if used and o["status"] != "NEEDS_REVIEW":
            out.append(o | {"status": _output_state(o), "used_by": used, "reused": sum(bool(state.applicability[f"{o['id']}|{t}"]["reused_from"]) for t in used)})
    return out


@router.get("/tenders/{tender_id}/suggestions")
def get_suggestions(tender_id: str):
    """Kết quả từ gói cũ có thể dùng lại, đã kiểm tra lại với yêu cầu của gói này."""
    state.tender(tender_id)
    out = []
    for item in get_knowledge():
        if tender_id in item["tender_ids"]:
            continue  # việc này vốn nằm trong kế hoạch của gói
        use = _use(next(o for o in state.outputs if o["id"] == item["id"]), tender_id)
        if use["checks"]:
            out.append({k: item[k] for k in ("id", "name", "version", "tender_ids", "reviewer", "created_at")} | {"use": use, "rejected": state.rejected.get(f"{item['id']}|{tender_id}")})
    return out


def _known(output_id: str) -> dict:
    found = next((o for o in state.outputs if o["id"] == output_id), None)
    if not found:
        raise HTTPException(404, "Không có kết quả này")
    return found


class Reuse(BaseModel):
    output_id: str
    accept: bool
    staff_id: str
    reason: str = Field(default="", max_length=500)


@router.post("/tenders/{tender_id}/reuse")
def post_reuse(tender_id: str, body: Reuse):
    with lock:
        state.tender(tender_id)
        output, who = _known(body.output_id), _person(body.staff_id)
        key = f"{output['id']}|{tender_id}"
        if not body.accept:
            if not body.reason.strip():
                raise HTTPException(422, "Cần lý do khi không dùng lại")
            state.rejected[key] = body.reason.strip()
            state.applicability.pop(key, None)
        else:
            if _output_state(output) != "VERIFIED":
                raise HTTPException(409, "Kết quả này đã hết hiệu lực hoặc bị thu hồi")
            _apply(output, tender_id, who, reused_from=output["tender_ids"][0])
            state.rejected.pop(key, None)
            state.log("knowledge", tender_id, f"{who['id']} dùng lại kết quả {output['name']} từ gói {output['tender_ids'][0]}")
    return get_suggestions(tender_id)


@router.post("/knowledge/{output_id}/revoke")
def post_revoke(output_id: str, body: Approver):
    with lock:
        output, who = _known(output_id), _person(body.staff_id, "manage")
        output["status"] = "REVOKED"
        state.log("knowledge", None, f"{who['id']} thu hồi kết quả {output['name']}")
    return get_knowledge()


@router.get("/lessons")
def get_lessons():
    """Bài học người dùng ghi sau khi có kết quả thầu. Chỉ để đọc lại, không dùng để dự đoán tỷ lệ trúng."""
    return [{"tender_id": i, "name": state.tender(i)["name"], "outcome": b["outcome"], "lesson": b["lesson"], "at": b["submission"]["at"]}
            for i, b in state.bids.items() if b["submission"] and b["outcome"] and b.get("lesson")]


@router.get("/next")
def get_next():
    """Việc của cả đội đang giữ nhiều gói lại, và hồ sơ còn mục chặn."""
    out, work = [], get_work()
    say = {"READY": "Làm", "NEEDS_REVIEW": "Duyệt", "STALE": "Làm lại"}
    for j in work["jobs"] if work else []:
        if j["kind"] == "shared" and j["status"] in say:
            out.append({"kind": "shared", "title": f"{say[j['status']]} việc chung: {j['name']}", "tender_ids": j["tender_ids"], "detail": f"{len(j['tender_ids'])} gói đang chờ kết quả này"})
        elif j["kind"] == "shared" and j["status"] == "VERIFIED":
            if left := [r["tender_ids"][0] for r in work["jobs"] if r["kind"] == "review" and r["task_id"] == j["task_id"] and r["status"] in ("READY", "STALE", "BLOCKED")]:
                out.append({"kind": "shared", "title": f"Kiểm tra riêng: {j['name']}", "tender_ids": left, "detail": "Kết quả chung đã duyệt, cần xác nhận dùng được cho từng gói"})
    for t in state.tenders:
        if t["id"] in state.bids:
            bid = _bid(t["id"])
            if bid["status"] == "SUBMITTED":
                continue
            bad = [f["name"] for f in bid["findings"] if f["blocking"] and f["status"] != bidfile.PASS]
            if bad or bid["status"] in ("READY_FOR_REVIEW", "STALE", "READY_FOR_SUBMISSION"):
                title = f"Hồ sơ {t['id']} còn {len(bad)} mục chặn" if bad else f"Nộp hồ sơ {t['id']} rồi ghi mã xác nhận" if bid["status"] == "READY_FOR_SUBMISSION" else f"Duyệt hồ sơ {t['id']}"
                out.append({"kind": "bid", "title": title, "tender_ids": [t["id"]], "detail": ", ".join(bad) if bad else "Mọi mục bắt buộc đã đạt"})
    return out


# ---------- Phase 6: hiệu quả ----------

def _actual(logged: list[tuple[dict, dict]]) -> dict:
    """Cộng theo loại giờ. Bản ghi cũ chỉ có tổng thì tính vào giờ làm."""
    total = lambda key: sum(a.get(key, 0) for _, a in logged)
    review, rework, minutes = total("review"), total("rework"), total("minutes")
    return {"jobs": len(logged), "estimate": sum(j["minutes"] for j, _ in logged), "minutes": minutes, "execution": minutes - review - rework, "review": review, "rework": rework}


@router.get("/metrics")
def get_metrics():
    assess = {t["id"]: state.assess(t["id"]) for t in state.tenders}
    qualified = [i for i, a in assess.items() if a["qualification"] == "QUALIFIED"]
    recovered = [i for i in qualified if remedy.verified(assess[i], state.tender(i), state.remedies)]
    work, bids = get_work(), {t["id"]: _bid(t["id"]) for t in state.tenders if t["id"] in state.bids}
    logged = [(j, j["actual"]) for j in work["jobs"] if j["actual"]] if work else []
    findings = [f for b in bids.values() for f in b["findings"] if f["blocking"]]
    done = lambda *s: [i for i, b in bids.items() if b["status"] in s]
    return {
        "tenders": len(state.tenders), "with_requirements": sum(bool(a["rows"]) for a in assess.values()), "qualified": qualified, "recovered": recovered,
        "selected": work["selected"] if work else [], "baseline_minutes": work["baseline_minutes"] if work else 0, "optimized_minutes": work["optimized_minutes"] if work else 0,
        "jobs": len(work["jobs"]) if work else 0, "jobs_done": sum(j["status"] == "VERIFIED" for j in work["jobs"]) if work else 0,
        "measured": _actual([x for x in logged if not x[1]["simulated"]]), "simulated": _actual([x for x in logged if x[1]["simulated"]]),
        "bids": len(bids), "ready": done("READY_FOR_SUBMISSION", "SUBMITTED"), "submitted": done("SUBMITTED"), "won": [i for i, b in bids.items() if b["outcome"] == "WON"],
        "failed": sum(f["status"] == "FAIL" for f in findings), "not_checked": sum(f["status"] == "NOT_CHECKED" for f in findings),
        "shared_uses": sum(1 for k in state.applicability if _use(_known(k.split("|")[0]), k.split("|")[1])["status"] == "PASS"),
        "outputs": sum(_output_state(o) == "VERIFIED" for o in state.outputs), "reused": sum(bool(a["reused_from"]) for a in state.applicability.values())}
