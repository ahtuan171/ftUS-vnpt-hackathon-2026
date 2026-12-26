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

from engine import bidfile, execution, planning, remedy, rules, solver
from engine.reuse import WORK_OF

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
    return sign([[t["id"], t["deadline"], t["offered_product_id"], state.assess(t["id"])["qualification"]] for t in state.tenders] + [state.tasks])


def _capacity(hours: dict[str, float]) -> dict[str, int]:
    return {s["id"]: round(hours.get(s["id"], s["hours"]) * 60) for s in state.company["staff"]}


def _plan(tenders: list[dict], hours: dict, sharing: bool, reuse_type: dict) -> dict:
    staff = state.company["staff"]
    result = solver.optimize(tenders, state.tasks, staff, hours, sharing)
    chosen = [t for t in tenders if t["id"] in result["selected"]]
    jobs = planning.schedule(result["assignments"], chosen, state.today())
    required = {j["id"] for j in solver.expand_tasks(state.tasks, [t["id"] for t in tenders], sharing) if set(j["tender_ids"]) & set(result["selected"])}
    for j in jobs:
        j["mode"], j["mode_reason"] = planning.mode_of(j, reuse_type.get(j["task_id"], "UNIQUE"))
    checks = planning.check(jobs, required, chosen, staff, _capacity(hours))
    return {k: result[k] for k in ("status", "selected", "excluded", "baseline_minutes", "optimized_minutes")} | {"jobs": jobs, "checks": checks}


class Hours(BaseModel):
    staff_hours: dict[str, Annotated[float, Field(ge=0, le=168)]] = {}


def _overview(hours: dict) -> dict:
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
    tasks = [t | planning.classify(t, rows) for t in state.tasks]
    kinds = {t["id"]: t["reuse_type"] for t in tasks}
    return {"main": {"shared": _plan(main, hours, True, kinds), "separate": _plan(main, hours, False, kinds)},
            "conditional": _plan(main + conditional, hours, True, kinds) if conditional else None,
            "outside": out, "tasks": tasks, "day_hours": planning.DAY_MINUTES / 60}


@router.post("/portfolio/plan")
def post_plan(body: Hours):
    return _overview(body.staff_hours)


class ApprovePlan(Hours):
    staff_id: str


@router.post("/portfolio/approve")
def post_approve_plan(body: ApprovePlan):
    with lock:
        who = _person(body.staff_id, "manage")
        plan = _overview(body.staff_hours)["main"]["shared"]
        if not plan["selected"]:
            raise HTTPException(409, "Chưa có gói nào đủ điều kiện để đưa vào kế hoạch")
        if bad := [c["name"] for c in plan["checks"] if not c["ok"]]:
            raise HTTPException(409, "Kế hoạch chưa qua kiểm tra: " + ", ".join(bad))
        state.portfolio = plan | {"approver": f"{who['role']} ({who['id']})", "approved_at": now(), "signature": _signature()}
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


def _job_view(job: dict, done: set[str]) -> dict:
    ready = "READY" if set(job["depends_on"]) <= done else "PLANNED"
    view = job | {"output": None, "use": None, "result": state.results.get(job["id"]), "actual": state.timelogs.get(job["id"])}
    if job["kind"] == "review":
        output = _output_of(job["task_id"])
        view["use"] = _use(output, job["tender_ids"][0]) if output else None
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
            _apply(_output_of(job["task_id"]), job["tender_ids"][0], who)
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


def _apply(output: dict, tender_id: str, who: dict, reused_from: str | None = None):
    checks = execution.check_for(output, state.assess(tender_id))
    if not execution.applicable(checks):
        raise HTTPException(409, "Kết quả này không đáp ứng yêu cầu của gói")
    state.applicability[f"{output['id']}|{tender_id}"] = {"output_version": output["version"], "signature": _use_signature(checks), "reviewer": who["id"],
                                                         "at": now(), "reused_from": reused_from}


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
    minutes: int = Field(ge=1, le=200 * 60)


@router.put("/work/{job_id}/time")
def put_time(job_id: str, body: TimeLog):
    with lock:
        _job(job_id)
        state.timelogs[job_id] = {"minutes": body.minutes, "simulated": False}
        return get_work()


# ---------- Phase 4: hồ sơ từng gói ----------

def _facts(tender_id: str) -> dict:
    files = dict.fromkeys(r["file_id"] for r in state.requirements if r["tender_id"] == tender_id and r["file_id"])
    facts = {}
    for f in files:
        facts = bidfile.read_facts(_pages(_file(f))) | facts
    return facts


def _works(tender_id: str, assessment: dict) -> dict[str, str]:
    """Việc chung mà điều kiện bắt buộc của gói cần, và đã có kết quả xác minh cho gói chưa."""
    names = {t["id"]: t["name"] for t in state.base_tasks if t["shared"]}
    needed = dict.fromkeys(WORK_OF[r["requirement"]["attribute"]] for r in assessment["rows"] if r["requirement"]["mandatory"] and r["requirement"]["attribute"] in WORK_OF)
    passed = {o["work_id"] for o in state.outputs if f"{o['id']}|{tender_id}" in state.applicability and _use(o, tender_id)["status"] == "PASS"}
    return {names[w]: "PASS" if w in passed else "MISSING" for w in needed}


def _source_signature(tender_id: str, assessment: dict) -> str:
    """Những gì bản nháp được lập từ đó."""
    return sign([state.tender(tender_id)["offered_product_id"], _solution(tender_id)] + [
        [r["requirement"]["id"], r["requirement"]["text"], r["requirement"]["value"], r["status"], r["evidence"] and [r["evidence"]["id"], r["evidence"]["version"]]] for r in assessment["rows"]])


def _solution(tender_id: str) -> str | None:
    """Phương án kỹ thuật do chuyên gia làm và đã được duyệt."""
    ids = [j["id"] for j in (state.portfolio or {"jobs": []})["jobs"] if j["tender_ids"] == [tender_id] and j["skill"] == "tech" and j["mode"] == "EXPERT"]
    return "\n".join(state.results[i]["text"] for i in ids if state.results.get(i, {}).get("status") == "VERIFIED") or None


def _bid(tender_id: str) -> dict:
    tender, assessment = state.tender(tender_id), state.assess(tender_id)
    saved, facts, works = state.bids.get(tender_id), _facts(tender_id), _works(tender_id, assessment)
    participation = state.package.get(tender_id, {}).get("status") == "APPROVED"
    jobs = (state.portfolio or {"jobs": []})["jobs"]
    owners = {planning.work_of(j["task_id"]): j["staff_id"] for j in jobs if tender_id in j["tender_ids"] and planning.work_of(j["task_id"]) and j["kind"] != "review"}
    view = {"tender_id": tender_id, "status": "NONE", "facts": facts, "matrix": assessment["rows"], "qualification": assessment["qualification"], "participation": participation,
            "checklist": bidfile.checklist(assessment, rules.compliance_issues(assessment), owners, remedy.due_date(tender).isoformat()),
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
                             "matrix": json.loads(json.dumps(view["matrix"])), "checklist": view["checklist"]}
        state.log("bid", tender_id, f"{who['id']} ghi nhận đã nộp, mã {body.receipt.strip()}")
        return _bid(tender_id)


class Outcome(BaseModel):
    outcome: Literal["WON", "LOST", "DISQUALIFIED", "CANCELLED"]


@router.post("/bids/{tender_id}/outcome")
def post_outcome(tender_id: str, body: Outcome):
    with lock:
        bid = state.bids.get(tender_id)
        if not bid or not bid["submission"]:
            raise HTTPException(409, "Chỉ ghi kết quả cho hồ sơ đã nộp")
        bid["outcome"] = body.outcome
        return _bid(tender_id)


FINDING = {"PASS": "Đạt", "FAIL": "Lỗi", "NOT_CHECKED": "Chưa kiểm tra"}


def _export_data(tender_id: str) -> tuple[str, dict]:
    bid = _bid(tender_id)
    if bid["status"] == "NONE":
        raise HTTPException(409, "Chưa tạo hồ sơ cho gói này")
    if bid["submission"]:
        bid |= {k: bid["submission"][k] for k in ("matrix", "checklist")} | {"findings": bid["final"]["findings"]}
    approved = bid["status"] in ("READY_FOR_SUBMISSION", "SUBMITTED")
    label = f"Gói {tender_id}, bản {bid['revision']}. " + (f"Đã duyệt bởi {bid['final']['approver']} lúc {bid['final']['at']}" if approved else "BẢN NHÁP, CHƯA DUYỆT")
    return label + ". Prototype, dữ liệu công ty giả lập.", bid


def _tables(bid: dict) -> list[tuple[str, list[list]]]:
    label = {rules.MET: "Đạt", rules.NOT_MET: "Chưa đạt", rules.UNVERIFIED: "Chưa xác minh"}
    return [
        ("Checklist", [["Yêu cầu", "Bắt buộc", "Tài liệu", "Việc cần làm", "Phụ trách", "Hạn", "Xong"]] + [
            [c["text"], "Có" if c["mandatory"] else "Không", c["document"] or "Chưa có", c["action"], c["owner"] or "", c["due"], "Có" if c["done"] else "Chưa"] for c in bid["checklist"]]),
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
            sheet.column_dimensions["ABCDEFGH"[x]].width = 26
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


# ---------- Phase 6: hiệu quả ----------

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
        "logged_jobs": len(logged), "logged_estimate": sum(j["minutes"] for j, _ in logged), "logged_actual": sum(a["minutes"] for _, a in logged),
        "logged_simulated": any(a["simulated"] for _, a in logged),
        "bids": len(bids), "ready": done("READY_FOR_SUBMISSION", "SUBMITTED"), "submitted": done("SUBMITTED"), "won": [i for i, b in bids.items() if b["outcome"] == "WON"],
        "failed": sum(f["status"] == "FAIL" for f in findings), "not_checked": sum(f["status"] == "NOT_CHECKED" for f in findings),
        "shared_uses": sum(1 for k in state.applicability if _use(_known(k.split("|")[0]), k.split("|")[1])["status"] == "PASS"),
        "outputs": sum(_output_state(o) == "VERIFIED" for o in state.outputs), "reused": sum(bool(a["reused_from"]) for a in state.applicability.values())}
