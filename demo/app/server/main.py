"""API demo (DEMO_FEATURES mục 5). Trạng thái nằm trong bộ nhớ, đọc lại từ demo/data khi reset."""

from contextlib import asynccontextmanager
from datetime import date
from io import BytesIO
from typing import Annotated

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.staticfiles import StaticFiles
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from pydantic import BaseModel, Field

from engine import rules, solver

from . import assist, cluster, delivery, demo, feed, persist, remedies, workflow
from .state import DEMO_DIR, state

WEB_DIST = DEMO_DIR / "app" / "web" / "dist"
STATUS_LABEL = {rules.MET: "Đạt", rules.NOT_MET: "Chưa đạt", rules.UNVERIFIED: "Chưa xác minh"}
READ_ONLY = {"/api/optimize", "/api/portfolio/plan", "/api/copilot", "/api/copilot/company", "/api/assist/email", "/api/assist/section", "/api/discovery/sync", "/api/discovery/import", "/api/discovery/profile"}  # không đổi trạng thái gói
SIGN = {"gte": "≥", "lte": "≤", "eq": "="}


@asynccontextmanager
async def lifespan(app):
    persist.load()
    async with feed.lifespan(app):
        yield


app = FastAPI(title="BidScale AI demo", lifespan=lifespan)
app.include_router(workflow.router)
app.include_router(remedies.router)
app.include_router(delivery.router)
app.include_router(cluster.router)
app.include_router(assist.router)
app.include_router(demo.router)
app.include_router(feed.router)


@app.middleware("http")
async def save_changes(request: Request, call_next):
    """Lưu xong mới trả lời, để thao tác đã báo thành công thì không mất khi server dừng."""
    response = await call_next(request)
    if request.method not in ("GET", "HEAD") and response.status_code < 400 and request.url.path not in READ_ONLY:
        await run_in_threadpool(persist.save)
    return response


@app.get("/api/tenders")
def get_tenders():
    def summary(t):
        reqs = [r for r in state.requirements if r["tender_id"] == t["id"]]
        return t | {"requirement_count": len(reqs), "mandatory_count": sum(r["mandatory"] for r in reqs)}

    return [summary(t) for t in state.tenders]


@app.get("/api/requirements")
def get_requirements(tender_id: str | None = None):
    if tender_id:
        state.tender(tender_id)
    return [r for r in state.requirements if tender_id in (None, r["tender_id"])]


@app.get("/api/staff")
def get_staff():
    return state.company["staff"]


@app.get("/api/company")
def get_company():
    return {"name": state.company["name"], "evidence": [e | {"page": state.passage(e)["page"]} for e in state.company["evidence"]]}


@app.get("/api/assessment")
def get_assessment(tender_id: str):
    return state.assess(tender_id)


@app.get("/api/tasks")
def get_tasks():
    ids = [t["id"] for t in state.tenders]
    return {
        "tasks": state.tasks,
        "baseline_minutes": solver.total_minutes(state.tasks, ids, sharing=False),
        "shared_minutes": solver.total_minutes(state.tasks, ids, sharing=True),
    }


class OptimizeRequest(BaseModel):
    sharing: bool = True
    staff_hours: dict[str, Annotated[float, Field(ge=0, le=168)]] = {}


@app.post("/api/optimize")
def post_optimize(body: OptimizeRequest):
    staff = state.company["staff"]
    unknown = set(body.staff_hours) - {s["id"] for s in staff}
    if unknown:
        raise HTTPException(422, f"Không có nhân sự: {', '.join(sorted(unknown))}")
    return solver.optimize(state.planned_tenders(), state.tasks, staff, body.staff_hours, body.sharing)


@app.get("/api/compliance")
def get_compliance(tender_id: str):
    assessment = state.assess(tender_id)
    issues = rules.compliance_issues(assessment)
    return {
        "tender_id": tender_id,
        "rows": assessment["rows"],
        "issues": issues,
        "critical_count": sum(i["severity"] == "CRITICAL" for i in issues),
        "package": state.package.get(tender_id, {"status": "DRAFT", "approver": None}),
    }


def _require_no_critical(tender_id: str):
    count = get_compliance(tender_id)["critical_count"]
    if count:
        raise HTTPException(409, f"Còn {count} lỗi nghiêm trọng")


@app.post("/api/tenders/{tender_id}/ready")
def post_ready(tender_id: str):
    with workflow.lock:
        _require_no_critical(tender_id)
        state.package[tender_id] = {"status": "READY", "approver": None}
        return state.package[tender_id]


class ApproveRequest(BaseModel):
    approver: str = Field(min_length=1, max_length=100)


@app.post("/api/tenders/{tender_id}/approve")
def post_approve(tender_id: str, body: ApproveRequest):
    with workflow.lock:
        _require_no_critical(tender_id)
        state.package[tender_id] = {"status": "APPROVED", "approver": body.approver, "snapshot": state.approval_snapshot(tender_id)}
        state.log("approve", tender_id, f"{body.approver} phê duyệt hồ sơ")
        return state.package[tender_id]


class RenewRequest(BaseModel):
    valid_until: date


@app.post("/api/evidence/{evidence_id}/renew")
def post_renew(evidence_id: str, body: RenewRequest):
    with workflow.lock:
        evidence = next((e for e in state.company["evidence"] if e["id"] == evidence_id), None)
        if not evidence:
            raise HTTPException(404, f"Không có minh chứng {evidence_id}")
        state.new_version(evidence)
        evidence["valid_until"] = body.valid_until.isoformat()
        state.renew_file(evidence)
        state.invalidate_users_of(evidence_id)
        return evidence


def _add_action_sheets(wb: Workbook, assessment: dict):
    """Hai trang phụ: rủi ro kèm việc cần làm, và tài liệu còn thiếu hoặc hết hạn."""
    row_of = {r["requirement"]["id"]: r for r in assessment["rows"]}
    issues = rules.compliance_issues(assessment)
    risks = [["Thứ tự", "Mức", "Yêu cầu", "Lý do", "Việc cần làm", "Tài liệu", "Trang"]]
    for n, i in enumerate(issues, 1):
        r = row_of[i["requirement_id"]]
        risks.append([n, "Đang chặn" if i["severity"] == "CRITICAL" else "Lưu ý", r["requirement"]["text"], r["reason"],
                      i["fix"], r["requirement"]["document"], r["requirement"]["page"]])
    missing = [["Yêu cầu", "Bắt buộc", "Tài liệu hiện có", "Tình trạng"]]
    for i in issues:
        r = row_of[i["requirement_id"]]
        if r["evidence"] is None or r["reason"].startswith("Hết hạn"):
            missing.append([r["requirement"]["text"], "Có" if r["requirement"]["mandatory"] else "Không",
                            r["evidence"]["name"] if r["evidence"] else "Chưa có", r["reason"]])
    for title, table, widths in (("Rui ro va viec can lam", risks, (9, 12, 44, 30, 40, 26, 8)),
                                 ("Tai lieu can bo sung", missing, (44, 10, 30, 30))):
        sheet = wb.create_sheet(title)
        for y, values in enumerate(table, 1):
            for x, value in enumerate(values, 1):
                cell = sheet.cell(y, x, value)
                if isinstance(value, str):
                    cell.data_type = "s"
                cell.alignment = Alignment(wrap_text=True, vertical="top")
                cell.font = Font(bold=y == 1)
        for x, width in enumerate(widths):
            sheet.column_dimensions["ABCDEFG"[x]].width = width
        sheet.freeze_panes = "A2"


@app.get("/api/export")
def get_export(tender_id: str):
    tender, assessment = state.tender(tender_id), state.assess(tender_id)
    wb = Workbook()
    ws = wb.active
    ws.title = f"Bang dap ung {tender_id}"
    label = "Prototype · Dữ liệu công ty giả lập" + (" · HSMT giả lập" if tender["is_synthetic"] else "")
    product = next(p for p in state.catalog["products"] if p["id"] == tender["offered_product_id"])
    label += f" · Sản phẩm chào: {product['name']}"
    rows = [[f"{tender_id}: {tender['name']}"], [label]]
    rows.append(["Mã", "Yêu cầu", "Ngưỡng", "Bắt buộc", "Giá trị chào", "Minh chứng", "Trạng thái",
                 "Lý do", "Tài liệu", "Trang", "Câu gốc"])
    for row in assessment["rows"]:
        r, e = row["requirement"], row["evidence"]
        threshold = "" if r["value"] is None else f"{SIGN.get(r['operator'], '')} {r['value']} {r['unit'] or ''}"
        offered = "" if not e or e["value"] is None else f"{e['value']} {e['unit'] or ''}"
        rows.append([r["id"], r["text"], threshold.strip(), "Có" if r["mandatory"] else "Không", offered.strip(),
                     e["name"] if e else "", STATUS_LABEL[row["status"]], row["reason"], r["document"],
                     r["page"], r["quote"]])
    for y, values in enumerate(rows, 1):
        for x, value in enumerate(values, 1):
            cell = ws.cell(y, x, value)
            if isinstance(value, str):
                cell.data_type = "s"  # nội dung HSMT bắt đầu bằng "=" không được thành công thức
            cell.alignment = Alignment(wrap_text=y > 2, vertical="top")
            cell.font = Font(bold=y in (1, 3))
    for col, width in zip("ABCDEFGHIJK", (10, 44, 16, 10, 14, 32, 14, 28, 24, 8, 44)):
        ws.column_dimensions[col].width = width
    ws.freeze_panes = "A4"
    _add_action_sheets(wb, assessment)
    buffer = BytesIO()
    wb.save(buffer)
    return Response(
        buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="bang-dap-ung-{tender_id}.xlsx"'},
    )


@app.post("/api/reset")
def post_reset():
    with workflow.lock:
        state.reset()
    return {"ok": True}


if WEB_DIST.is_dir():
    app.mount("/", StaticFiles(directory=WEB_DIST, html=True))
