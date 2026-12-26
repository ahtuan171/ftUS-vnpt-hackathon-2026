"""API demo (DEMO_FEATURES mục 5). Trạng thái nằm trong bộ nhớ, đọc lại từ demo/data khi reset."""

import json
from datetime import date
from io import BytesIO
from pathlib import Path
from threading import Lock
from typing import Annotated

from fastapi import FastAPI, HTTPException, Response, UploadFile
from fastapi.staticfiles import StaticFiles
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font
from pydantic import BaseModel, Field
from pypdf.errors import PyPdfError

from engine import rules, solver, triage
from engine.match import match
from engine.extract.pipeline import extract, read_pages
from engine.extract.provider import ProviderNotReady, get_provider

DEMO_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = DEMO_DIR / "data"
WEB_DIST = DEMO_DIR / "app" / "web" / "dist"
MAX_UPLOAD_BYTES = 30 * 1024 * 1024
STATUS_LABEL = {rules.MET: "Đạt", rules.NOT_MET: "Chưa đạt", rules.UNVERIFIED: "Chưa xác minh"}
SIGN = {"gte": "≥", "lte": "≤", "eq": "="}


class State:
    def __init__(self):
        self.reset()

    def reset(self):
        load = lambda name: json.loads((DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))
        self.tenders = load("tenders")
        self.requirements = load("requirements")
        self.matches = load("matches")
        self.tasks = load("tasks")
        self.company = load("company")
        self.triage = {}  # tender_id -> (thiếu sót lúc chia việc, danh sách việc)
        self.package = {}  # tender_id -> {"status": READY | APPROVED, "approver": str | None}

    def tender(self, tender_id: str) -> dict:
        found = next((t for t in self.tenders if t["id"] == tender_id), None)
        if not found:
            raise HTTPException(404, f"Không có gói thầu {tender_id}")
        return found

    def gaps(self, tender_id: str) -> list[dict]:
        return triage.find_gaps([self.tender(tender_id)], self.requirements, self.company["evidence"], self.matches)

    def assess(self, tender_id: str) -> dict:
        return rules.assess(self.tender(tender_id), self.requirements, self.company["evidence"], self.matches)


app = FastAPI(title="BidScale AI demo")
state = State()
triage_lock = Lock()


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
    return solver.optimize(state.tenders, state.tasks, staff, body.staff_hours, body.sharing)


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


@app.get("/api/tenders/{tender_id}/triage")
def get_triage(tender_id: str):
    """Kết quả chia việc gần nhất; `tasks` là null nếu chưa chia hoặc thiếu sót đã thay đổi."""
    gaps, tasks = state.triage.get(tender_id, (None, None))
    return {"tasks": tasks if gaps == state.gaps(tender_id) else None}


@app.post("/api/tenders/{tender_id}/triage")
def post_triage(tender_id: str):
    gaps = state.gaps(tender_id)
    # Mỗi lần chạy đều tốn tiền, nên không cho bấm chồng lên nhau.
    if not triage_lock.acquire(blocking=False):
        raise HTTPException(409, "AI đang chia việc, hãy chờ xong rồi thử lại")
    try:
        tasks = triage.triage(gaps, state.company, triage.get_llm()) if gaps else []
    except ProviderNotReady as e:
        raise HTTPException(503, str(e))
    finally:
        triage_lock.release()
    state.triage[tender_id] = (gaps, tasks)
    return get_triage(tender_id)


def _require_no_critical(tender_id: str):
    count = get_compliance(tender_id)["critical_count"]
    if count:
        raise HTTPException(409, f"Còn {count} lỗi nghiêm trọng")


@app.post("/api/tenders/{tender_id}/ready")
def post_ready(tender_id: str):
    _require_no_critical(tender_id)
    state.package[tender_id] = {"status": "READY", "approver": None}
    return state.package[tender_id]


class ApproveRequest(BaseModel):
    approver: str = Field(min_length=1, max_length=100)


@app.post("/api/tenders/{tender_id}/approve")
def post_approve(tender_id: str, body: ApproveRequest):
    _require_no_critical(tender_id)
    state.package[tender_id] = {"status": "APPROVED", "approver": body.approver}
    return state.package[tender_id]


class RenewRequest(BaseModel):
    valid_until: date


@app.post("/api/evidence/{evidence_id}/renew")
def post_renew(evidence_id: str, body: RenewRequest):
    evidence = next((e for e in state.company["evidence"] if e["id"] == evidence_id), None)
    if not evidence:
        raise HTTPException(404, f"Không có minh chứng {evidence_id}")
    evidence["valid_until"] = body.valid_until.isoformat()
    # BR-12, BR-17: đổi minh chứng thì hồ sơ đang dùng nó phải duyệt lại.
    used_by = {m["requirement_id"] for m in state.matches if m["evidence_id"] == evidence_id}
    for r in state.requirements:
        if r["id"] in used_by:
            state.package.pop(r["tender_id"], None)
    return evidence


@app.get("/api/export")
def get_export(tender_id: str):
    tender, assessment = state.tender(tender_id), state.assess(tender_id)
    wb = Workbook()
    ws = wb.active
    ws.title = f"Bang dap ung {tender_id}"
    label = "Prototype · Dữ liệu công ty giả lập" + (" · HSMT giả lập" if tender["is_synthetic"] else "")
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
    buffer = BytesIO()
    wb.save(buffer)
    return Response(
        buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="bang-dap-ung-{tender_id}.xlsx"'},
    )


@app.post("/api/tenders/{tender_id}/extract")
def post_extract(tender_id: str, file: UploadFile):
    """F7: đọc 1 PDF và thêm yêu cầu trích được vào bảng."""
    state.tender(tender_id)
    if file.size is None or file.size > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File vượt quá 30 MB")
    try:
        rows = extract(read_pages(file.file), tender_id, file.filename or "upload.pdf", get_provider())
    except ProviderNotReady as e:
        raise HTTPException(503, str(e))
    except (PyPdfError, ValueError) as e:
        raise HTTPException(422, f"Không đọc được PDF: {e}")
    # Tải lại thì thay kết quả lần trước của gói này.
    is_old = lambda requirement_id: requirement_id.startswith(f"{tender_id}-X")
    state.requirements = [r for r in state.requirements if not is_old(r["id"])] + rows
    state.matches = [m for m in state.matches if not is_old(m["requirement_id"])]
    state.matches += match(rows, state.company["evidence"])
    state.package.pop(tender_id, None)
    return rows


@app.post("/api/reset")
def post_reset():
    state.reset()
    return {"ok": True}


if WEB_DIST.is_dir():
    app.mount("/", StaticFiles(directory=WEB_DIST, html=True))
