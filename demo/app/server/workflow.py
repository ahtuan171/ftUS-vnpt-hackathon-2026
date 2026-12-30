"""Luồng phân tích hồ sơ: tải tài liệu, chạy từng bước, con người xác nhận, hỏi đáp.

Mỗi bước tự khai ai làm (`by`): code, ai, sample, rules, solver. Bước cần AI mà chưa có dịch vụ thì
báo "attention" và nói rõ đang dùng cách dự phòng nào.
"""

import threading
import time
from datetime import date, datetime
from io import BytesIO
from typing import Annotated, Literal

from fastapi import APIRouter, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from engine import assist, copilot, llm, patterns, remedy, reuse, rules, solver, worklist
from engine.extract.ocr import UnreadScan
from engine.extract.pipeline import extract, quote_in_page, read_pages
from engine.extract import locate
from engine.extract.provider import ProviderNotReady, get_provider

from .state import DATA_DIR, state

router = APIRouter(prefix="/api")
lock = threading.Lock()  # các bước đọc và ghi trạng thái chung

MAX_UPLOAD_BYTES = 30 * 1024 * 1024
MAX_STORED_BYTES = 150 * 1024 * 1024
MAX_FILES = 60
STAGES = ("ingest", "text", "classify", "extract", "match", "comply", "risk", "resource")
OPTIONAL_STAGES = {"risk", "resource"}
ATTRIBUTE = Literal[tuple(patterns.ATTRIBUTES)]


# ---------- Tài liệu ----------

def _file(file_id: str) -> dict:
    found = state.files.get(file_id)
    if not found:
        raise HTTPException(404, "Không tìm thấy tài liệu")
    return found


def _pages(file: dict) -> list[str]:
    if file["pages"] is None:
        file["pages"] = read_pages(BytesIO(file["data"]))
    return file["pages"]


def _public(file: dict) -> dict:
    return {"id": file["id"], "name": file["name"], "size": len(file["data"]), "pages": len(file["pages"] or []) or None,
            "tender_id": file["tender_id"], "sample": file["sample"]}


@router.get("/files")
def get_files():
    return [_public(f) for f in state.files.values()]


@router.post("/files")
def post_file(file: UploadFile, tender_id: Annotated[str | None, Form()] = None):
    data = file.file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File vượt quá 30 MB")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(422, "Chỉ nhận file PDF")
    if tender_id:
        state.tender(tender_id)
    item = {"id": None, "name": file.filename or "tai-lieu.pdf", "data": data, "pages": None, "tender_id": tender_id, "sample": False}
    try:
        _pages(item)  # OCR có thể mất nhiều phút, nên không giữ khóa
    except ValueError as e:
        raise HTTPException(422, str(e))
    except Exception:  # pypdf ném nhiều loại lỗi khác nhau với file hỏng
        raise HTTPException(422, "Không đọc được PDF này")
    with lock:
        uploads = [f for f in state.files.values() if not f["sample"]]
        if len(uploads) >= MAX_FILES or sum(len(f["data"]) for f in uploads) + len(data) > MAX_STORED_BYTES:
            raise HTTPException(413, "Bộ nhớ tạm của bản demo đã đầy. Hãy đặt lại dữ liệu.")
        item["id"] = f"F{max([int(f['id'][1:]) for f in uploads], default=0) + 1}"
        state.files[item["id"]] = item
    return _public(item)


@router.delete("/files/{file_id}")
def delete_file(file_id: str):
    item = _file(file_id)
    used = any(r.get("file_id") == file_id for r in state.requirements) or any(e["file_id"] == file_id for e in state.company["evidence"])
    if item["sample"] or used:
        raise HTTPException(409, "Tài liệu đang được dùng, không xóa được")
    state.files.pop(file_id, None)
    return {"ok": True}


@router.get("/files/{file_id}/content")
def get_file_content(file_id: str):
    return Response(_file(file_id)["data"], media_type="application/pdf",
                    headers={"Content-Disposition": "inline", "X-Content-Type-Options": "nosniff"})


@router.get("/files/{file_id}/pages/{number}")
def get_file_page(file_id: str, number: int):
    pages = _pages(_file(file_id))
    if not 1 <= number <= len(pages):
        raise HTTPException(404, "Tài liệu không có trang này")
    return {"page": number, "total": len(pages), "text": " ".join(pages[number - 1].split())}


@router.get("/files/{file_id}/pages/{number}/image")
def get_page_image(file_id: str, number: int):
    """Ảnh của trang gốc, để tô sáng đoạn trích ngay trên tài liệu."""
    image = locate.render(_file(file_id)["data"], number)
    if image is None:
        raise HTTPException(404, "Tài liệu không có trang này")
    return Response(image, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


@router.get("/requirements/{requirement_id}/passage")
def get_requirement_passage(requirement_id: str):
    r = state.requirement(requirement_id)
    if not r["file_id"]:
        raise HTTPException(404, "Yêu cầu này không kèm file gốc")
    found = locate.find(_file(r["file_id"])["data"], [r["quote"]] if r["quote"] else [], r["page"] or 0)
    return found | {"file_id": r["file_id"], "name": r["document"]}


@router.get("/evidence/{evidence_id}/passage")
def get_evidence_passage(evidence_id: str):
    e = next((e for e in state.company["evidence"] if e["id"] == evidence_id), None)
    if not e:
        raise HTTPException(404, "Không có tài liệu này")
    if not e["file_id"]:
        raise HTTPException(404, "Tài liệu này không kèm file gốc")
    return state.passage(e) | {"file_id": e["file_id"], "name": e["source"]}


SAMPLES = {p.name: p for p in (DATA_DIR / "samples").iterdir() if p.is_file()}


@router.get("/samples/{name}")
def get_sample(name: str):
    """File giả lập để người xem demo tải về rồi thử. Chỉ nhận đúng tên có trong thư mục."""
    if name not in SAMPLES:
        raise HTTPException(404, "Không có file giả lập này")
    return Response(SAMPLES[name].read_bytes(), media_type="text/csv; charset=utf-8" if name.endswith(".csv") else "application/pdf")


# ---------- Gói thầu ----------

class NewTender(BaseModel):
    name: str = Field(min_length=3, max_length=200)
    code: str | None = Field(default=None, max_length=50)
    deadline: date
    description: str | None = Field(default=None, max_length=1000)


def add_tender(name: str, deadline: str, code: str | None, description: str | None, **source) -> dict:
    """Người gọi phải giữ `lock`."""
    number = max(int(t["id"][1:]) for t in state.tenders) + 1
    tender = {"id": f"T{number}", "name": name, "deadline": deadline, "priority": 0,
              "is_synthetic": False, "code": code, "description": description, "offered_product_id": state.default_product} | source
    state.tenders.append(tender)
    state.log("tender", tender["id"], f"{'Theo dõi' if source else 'Tạo'} gói {name}")
    return tender | {"requirement_count": 0, "mandatory_count": 0}


@router.post("/tenders")
def post_tender(body: NewTender):
    if body.deadline < date.today():
        raise HTTPException(422, "Hạn nộp phải từ hôm nay trở đi")
    with lock:
        return add_tender(body.name.strip(), body.deadline.isoformat(), body.code or None, body.description or None)


# ---------- Phân tích ----------

class NewRun(BaseModel):
    tender_id: str
    file_ids: list[str] = Field(max_length=20)
    evidence_ids: list[str] | None = None
    skip: list[Literal["risk", "resource"]] = []


def _run(run_id: str) -> dict:
    found = next((r for r in state.runs if r["id"] == run_id), None)
    if not found:
        raise HTTPException(404, "Không tìm thấy lần phân tích")
    return found


@router.get("/analyses")
def get_runs():
    return state.runs


@router.get("/analyses/{run_id}")
def get_run(run_id: str):
    return _run(run_id)


@router.get("/activity")
def get_activity():
    return state.activity


@router.post("/analyses")
def post_run(body: NewRun):
    state.tender(body.tender_id)
    files = [_file(f) for f in dict.fromkeys(body.file_ids)]
    if not files:
        raise HTTPException(422, "Cần ít nhất một file HSMT")
    if any(f["sample"] and f["tender_id"] != body.tender_id for f in files):
        raise HTTPException(422, "HSMT mẫu này thuộc gói khác")
    known = {e["id"] for e in state.company["evidence"]}
    if body.evidence_ids is not None and not set(body.evidence_ids) <= known:
        raise HTTPException(422, "Có tài liệu không nằm trong kho năng lực")
    with lock:
        run = {"id": f"A{len(state.runs) + 1}", "tender_id": body.tender_id, "file_ids": [f["id"] for f in files],
               "files": [f["name"] for f in files], "evidence_ids": body.evidence_ids, "sample": all(f["sample"] for f in files),
               "status": "running", "started_at": datetime.now().isoformat(timespec="seconds"), "finished_at": None,
               "stats": {"files": len(files), "pages": None, "requirements": None, "matched": None},
               "stages": [{"key": k, "status": "skipped" if k in body.skip else "pending", "by": None, "detail": None}
                          for k in STAGES]}
        state.runs.insert(0, run)
    return run


def _stage_ingest(run, files):
    total = sum(len(f["data"]) for f in files) / 1024
    return "done", "code", f"Nhận {len(files)} file, {total:,.0f} KB".replace(",", ".")


def _stage_text(run, files):
    run["stats"]["pages"] = sum(len(_pages(f)) for f in files)
    unread = [f"{f['name']} trang {n}" for f in files for n, p in enumerate(_pages(f), 1) if isinstance(p, UnreadScan)]
    if unread:
        more = f" và {len(unread) - 5} trang khác" if len(unread) > 5 else ""
        return "attention", "code", f"Chưa đọc được {len(unread)} trang scan vì máy chủ chưa cài OCR, hãy tự kiểm tra: {', '.join(unread[:5])}{more}"
    empty = sum(not p.strip() for f in files for p in _pages(f))
    if empty:
        return "attention", "code", f"Đọc {run['stats']['pages']} trang, {empty} trang không có chữ (cần OCR)"
    return "done", "code", f"Đọc chữ từ {run['stats']['pages']} trang"


def _stage_classify(run, files):
    odd = [f["name"] for f in files if not patterns.is_tender_document(_pages(f))]
    if len(odd) == len(files):
        return "failed", "rules", "Không file nào có dấu hiệu là hồ sơ mời thầu. Kết quả cũ của gói được giữ nguyên"
    if odd:
        return "attention", "rules", "Không thấy dấu hiệu hồ sơ mời thầu trong: " + ", ".join(odd)
    return "done", "rules", "Nhận ra hồ sơ mời thầu theo từ khóa"


def _check_prepared(run, files, reason):
    """Gói mẫu mà không có AI: dùng yêu cầu soạn sẵn, chỉ kiểm tra lại câu gốc."""
    originals = [r for r in state.requirements if r["tender_id"] == run["tender_id"]]
    if not originals or any(r["origin"] != "sample" or r["file_id"] not in run["file_ids"] for r in originals):
        return None
    pages = _pages(files[0])
    checked = sum(quote_in_page(r["quote"], r["page"], pages) for r in originals)
    run["stats"]["requirements"] = len(originals)
    status = "done" if checked == len(originals) else "attention"
    return status, "sample", f"{len(originals)} yêu cầu soạn sẵn, {checked}/{len(originals)} câu gốc khớp đúng trang. AI chưa dùng được: {reason}"


def _stage_extract(run, files):
    tender_id = run["tender_id"]
    provider = get_provider()
    try:
        rows, by = _extract_all(tender_id, files, provider), "ai"
        note = f" {provider.label}."
    except ProviderNotReady as e:
        if run["sample"] and (prepared := _check_prepared(run, files, e)):
            return prepared

        class ByPattern:
            extract_requirements = staticmethod(patterns.requirements)
        rows, by = _extract_all(tender_id, files, ByPattern()), "rules"
        note = f" AI chưa dùng được ({e}) nên dùng bộ đọc theo mẫu câu."
    if not rows:
        run["stats"]["requirements"] = 0
        return "failed", by, f"Không tìm thấy yêu cầu nào.{note} Kết quả cũ của gói được giữ nguyên."
    for n, r in enumerate(rows, 1):
        # Kết quả máy đọc luôn chờ người xác nhận trước khi được dùng để kết luận.
        r |= {"id": f"{tender_id}-X{n:02}", "origin": by, "quote_verified": not r["needs_review"], "needs_review": True}
    old = {r["id"] for r in state.requirements if r["tender_id"] == tender_id}
    state.requirements = [r for r in state.requirements if r["tender_id"] != tender_id] + rows
    state.matches = [m for m in state.matches if m["requirement_id"] not in old]
    state.reviews = {k: v for k, v in state.reviews.items() if k not in old}
    state.remedies = {k: v for k, v in state.remedies.items() if v["requirement_id"] not in old}
    if not run["sample"]:
        state.tender(tender_id)["is_synthetic"] = False
    state.reuse = None  # đề xuất cũ dựa trên yêu cầu đã bị thay
    run["stats"]["requirements"] = len(rows)
    return "attention", by, f"Tìm thấy {len(rows)} yêu cầu, đang chờ bạn xác nhận.{note}"


def _extract_all(tender_id, files, provider) -> list[dict]:
    rows = []
    for f in files:
        rows += [r | {"file_id": f["id"]} for r in extract(_pages(f), tender_id, f["name"], provider)]
    return rows


def _stage_match(run, files):
    if run["evidence_ids"] is not None:
        state.scope[run["tender_id"]] = set(run["evidence_ids"])
    else:
        state.scope.pop(run["tender_id"], None)
    mine = [r for r in state.requirements if r["tender_id"] == run["tender_id"]]
    sample = bool(mine) and all(r["origin"] == "sample" for r in mine)
    if not sample:
        for e in state.company["evidence"]:
            if e["confirmed"]:
                state.link_evidence(e)
    rows = state.assess(run["tender_id"])["rows"]
    run["stats"]["matched"] = len({r["evidence"]["id"] for r in rows if r["evidence"]})
    found = sum(r["evidence"] is not None for r in rows)
    how = "theo kết quả ghép soạn sẵn" if sample else "theo đúng loại tài liệu"
    return "done", "sample" if sample else "rules", f"{found}/{len(rows)} yêu cầu có tài liệu, ghép {how}"


def _stage_comply(run, files):
    counts = state.assess(run["tender_id"])["counts"]
    return "done", "rules", f"{counts['MET']} đạt, {counts['NOT_MET']} chưa đạt, {counts['UNVERIFIED']} chưa đủ căn cứ"


def _stage_risk(run, files):
    waiting = {r["id"] for r in state.requirements if r["needs_review"]}
    issues = [i for i in rules.compliance_issues(state.assess(run["tender_id"])) if i["requirement_id"] not in waiting]
    if waiting and not issues:
        return "attention", "rules", "Cần bạn xác nhận yêu cầu trước, rủi ro sẽ được tính lại ngay sau đó"
    critical = sum(i["severity"] == "CRITICAL" for i in issues)
    return "done", "rules", f"{critical} vấn đề đang chặn, {len(issues) - critical} điểm lưu ý"


def _stage_resource(run, files):
    planned = state.planned_tenders()
    if run["tender_id"] not in {t["id"] for t in planned}:
        return "attention", "solver", "Gói này chưa có danh sách việc và giờ công. Hãy lập ở bước 5, Xếp nguồn lực"
    plan = solver.optimize(planned, state.tasks, state.company["staff"], {}, True)
    if run["tender_id"] in plan["selected"]:
        return "done", "solver", f"Đội đủ giờ. Có thể làm cùng lúc {len(plan['selected'])}/{len(planned)} gói"
    return "attention", "solver", next(e["reason"] for e in plan["excluded"] if e["tender_id"] == run["tender_id"])


@router.post("/analyses/{run_id}/step")
def post_step(run_id: str):
    """Chạy đúng một bước rồi trả về, để giao diện hiện tiến độ thật."""
    with lock:
        run = _run(run_id)
        stage = next((s for s in run["stages"] if s["status"] == "pending"), None)
        if run["status"] != "running" or stage is None:
            return run
        files = [_file(f) for f in run["file_ids"]]
        started = time.perf_counter()
        try:
            stage["status"], stage["by"], stage["detail"] = globals()[f"_stage_{stage['key']}"](run, files)
        except Exception as e:  # một bước hỏng không được làm mất kết quả các bước trước
            stage |= {"status": "failed", "by": "code", "detail": f"Lỗi khi chạy bước này: {e}"}
        stage["ms"] = round((time.perf_counter() - started) * 1000)
        if stage["key"] == "match" and stage["status"] != "failed":
            state.unapprove(run["tender_id"], "Hồ sơ đã được phân tích lại")
        if stage["status"] == "failed":
            run["status"] = "failed"
        elif not any(s["status"] == "pending" for s in run["stages"]):
            run["status"] = "attention" if any(s["status"] == "attention" for s in run["stages"]) else "done"
        if run["status"] != "running":
            run["finished_at"] = datetime.now().isoformat(timespec="seconds")
            text = {"done": "Phân tích xong", "attention": "Phân tích xong, có điểm cần chú ý", "failed": "Phân tích bị dừng"}
            state.log("analysis", run["tender_id"], f"{text[run['status']]}: {', '.join(run['files'])}")
    return run


@router.post("/analyses/{run_id}/retry")
def post_retry(run_id: str):
    with lock:
        run = _run(run_id)
        if run["status"] != "failed":
            raise HTTPException(409, "Chỉ chạy lại được lần phân tích bị dừng")
        for s in run["stages"]:
            if s["status"] == "failed":
                s |= {"status": "pending", "by": None, "detail": None}
        run |= {"status": "running", "finished_at": None}
    return run


# ---------- AI và việc trùng giữa các gói ----------

@router.get("/ai")
def get_ai():
    return llm.status()


@router.get("/reuse")
def get_reuse():
    return state.reuse


@router.post("/reuse/find")
def post_find_reuse():
    with lock:
        active = [r for r in state.requirements if state.reviews.get(r["id"]) != "rejected"]
        state.reuse = reuse.find(state.planned_tenders(), active, state.base_tasks)
        who = "AI" if state.reuse["by"] == "ai" else "Luật"
        state.log("reuse", None, f"{who} đề xuất {len(state.reuse['groups'])} việc trùng giữa các gói")
    return state.reuse


class ApplyReuse(BaseModel):
    approved: list[str]


@router.post("/reuse/apply")
def post_apply_reuse(body: ApplyReuse):
    with lock:
        if not state.reuse:
            raise HTTPException(409, "Chưa có đề xuất, hoặc yêu cầu đã thay đổi. Hãy tìm lại việc trùng")
        allowed = {g["id"] for g in state.reuse["groups"] if g["counted"]}
        if not set(body.approved) <= allowed:
            raise HTTPException(422, "Có việc không nằm trong đề xuất")
        state.approved_reuse = (state.reuse["groups"], set(body.approved))
        state.rebuild_tasks()
        state.reuse["applied"] = sorted(set(body.approved))
        state.log("reuse", None, f"Bạn duyệt {len(set(body.approved))} việc làm chung")
    return state.reuse


# ---------- Danh sách việc của gói tự thêm ----------

class OwnTask(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    skill: Literal["manage", "bid", "tech", "finance"]
    minutes: int = Field(ge=15, le=200 * 60)


class Worklist(BaseModel):
    shared: list[str]
    own: list[OwnTask] = Field(max_length=30)


def _worklist(tender_id: str) -> dict:
    mine = [r for r in state.requirements if r["tender_id"] == tender_id and state.reviews.get(r["id"]) != "rejected"]
    return worklist.suggest(tender_id, mine, state.base_tasks) | {"editable": tender_id not in state.preset}


@router.get("/tenders/{tender_id}/worklist")
def get_worklist(tender_id: str):
    state.tender(tender_id)
    return _worklist(tender_id)


@router.put("/tenders/{tender_id}/worklist")
def put_worklist(tender_id: str, body: Worklist):
    with lock:
        state.tender(tender_id)
        if tender_id in state.preset:
            raise HTTPException(409, "Gói mẫu dùng danh sách việc soạn sẵn, không sửa được")
        if not set(body.shared) <= {t["id"] for t in state.base_tasks if t["shared"]}:
            raise HTTPException(422, "Có việc không nằm trong định mức")
        own = [t.model_dump() | {"name": t.name.strip()} for t in body.own]
        if any(len(t["name"]) < 2 for t in own):
            raise HTTPException(422, "Mỗi việc cần có tên")
        if not own and not body.shared:
            raise HTTPException(422, "Cần ít nhất một việc")
        state.base_tasks = worklist.save(tender_id, set(body.shared), own, state.base_tasks)
        state.rebuild_tasks()
        if state.reuse and state.reuse["applied"] is None:
            state.reuse = None  # đề xuất chưa duyệt được lập khi chưa có danh sách việc này
        state.log("worklist", tender_id, f"Lưu danh sách {len(own) + len(set(body.shared))} việc")
        return _worklist(tender_id)


# ---------- Con người kiểm tra ----------

class Review(BaseModel):
    decision: Literal["confirmed", "rejected", "none"]


@router.post("/requirements/{requirement_id}/review")
def post_review(requirement_id: str, body: Review):
    with lock:
        requirement = state.requirement(requirement_id)
        if body.decision == "none":
            state.reviews.pop(requirement_id, None)
            requirement["needs_review"] = requirement["origin"] != "sample"
        else:
            state.reviews[requirement_id] = body.decision
            requirement["needs_review"] = False
        state.unapprove(requirement["tender_id"], "Yêu cầu hoặc đánh giá đã thay đổi")
    return requirement


class RequirementEdit(BaseModel):
    text: str = Field(min_length=3, max_length=1000)
    value: float | None = None
    mandatory: bool


@router.patch("/requirements/{requirement_id}")
def patch_requirement(requirement_id: str, body: RequirementEdit):
    with lock:
        requirement = state.requirement(requirement_id)
        if requirement["operator"] != "exists" and body.value is None:
            raise HTTPException(422, "Yêu cầu này cần một ngưỡng bằng số")
        value = body.value if requirement["operator"] != "exists" else None
        requirement |= {"text": body.text.strip(), "mandatory": body.mandatory, "needs_review": False, "edited": True,
                        "value": int(value) if value is not None and value == int(value) else value}
        state.reviews[requirement_id] = "confirmed"
        state.unapprove(requirement["tender_id"], "Yêu cầu hoặc đánh giá đã thay đổi")
    return requirement


@router.post("/tenders/{tender_id}/confirm-extracted")
def post_confirm_extracted(tender_id: str):
    """Xác nhận hàng loạt, chỉ áp dụng cho dòng có câu gốc khớp đúng trang."""
    state.tender(tender_id)
    with lock:
        rows = [r for r in state.requirements if r["tender_id"] == tender_id and r["needs_review"] and r.get("quote_verified")]
        for r in rows:
            r["needs_review"] = False
            state.reviews[r["id"]] = "confirmed"
        if rows:
            state.unapprove(tender_id, "Yêu cầu hoặc đánh giá đã thay đổi")
            state.log("review", tender_id, f"Xác nhận {len(rows)} yêu cầu có câu gốc khớp đúng trang")
    return {"confirmed": len(rows)}


# ---------- Kho tài liệu doanh nghiệp ----------

class EvidenceInput(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    type: Literal["legal", "certificate", "financial", "contract", "product", "personnel", "other"]
    attribute: ATTRIBUTE | None = None
    value: float | None = None
    unit: str | None = Field(default=None, max_length=20)
    valid_until: date | None = None
    product_id: str | None = None


class NewEvidence(EvidenceInput):
    file_id: str


@router.post("/evidence/read/{file_id}")
def post_read_evidence(file_id: str):
    """Gợi ý thông tin từ file. Chưa lưu gì: người dùng xem, sửa rồi mới xác nhận."""
    f = _file(file_id)
    return patterns.company_document(_pages(f), f["name"], state.company["name"])


def _fields(body: EvidenceInput, product_id: str | None = None) -> dict:
    data = body.model_dump(exclude={"file_id"})
    data["product_id"] = product_id = body.product_id or product_id
    if product_id and product_id not in {p["id"] for p in state.catalog["products"]}:
        raise HTTPException(422, f"Không có sản phẩm {product_id}")
    if body.attribute in remedy.PRODUCT_ATTRIBUTES and not product_id:
        raise HTTPException(422, "Thông số này cần gắn với một sản phẩm")
    value = data["value"]
    return data | {"valid_until": body.valid_until and body.valid_until.isoformat(),
                   "value": int(value) if value is not None and value == int(value) else value}


@router.post("/evidence")
def post_evidence(body: NewEvidence):
    f = _file(body.file_id)
    with lock:
        number = max(int(e["id"][1:]) for e in state.company["evidence"]) + 1
        item = {"id": f"E{number:02}", "source": f["name"], "file_id": f["id"], "confirmed": True, "origin": "user",
                "version": 1, "history": [], "file_hash": state.file_hash(f["id"])} | _fields(body)
        state.company["evidence"].append(item)
        for allowed in state.scope.values():
            allowed.add(item["id"])  # tài liệu vừa bổ sung là để dùng cho các gói đang xét
        state.link_evidence(item)
        state.invalidate_users_of(item["id"])
        state.log("document", None, f"Thêm tài liệu {item['name']}")
    return item


@router.patch("/evidence/{evidence_id}")
def patch_evidence(evidence_id: str, body: EvidenceInput):
    with lock:
        item = next((e for e in state.company["evidence"] if e["id"] == evidence_id), None)
        if not item:
            raise HTTPException(404, f"Không có minh chứng {evidence_id}")
        fields = _fields(body, item["product_id"])
        state.invalidate_users_of(evidence_id)
        state.new_version(item)
        if item["attribute"] != body.attribute:
            state.matches = [m for m in state.matches if m["evidence_id"] != evidence_id]
        item |= fields
        state.link_evidence(item)
        state.invalidate_users_of(evidence_id)
        state.log("document", None, f"Sửa thông tin tài liệu {item['name']}")
    return item


# ---------- Trợ lý ----------

class Question(BaseModel):
    tender_id: str
    question: str = Field(min_length=1, max_length=1000)
    requirement_id: str | None = None


@router.post("/copilot")
def post_copilot(body: Question):
    assessment = state.assess(body.tender_id)
    planned = state.planned_tenders()
    context = {
        "tender": state.tender(body.tender_id), "assessment": assessment, "issues": rules.compliance_issues(assessment),
        "evidence": state.usable_evidence(body.tender_id), "staff": state.company["staff"],
        "has_tasks": body.tender_id in {t["id"] for t in planned},
        "plan": solver.optimize(planned, state.tasks, state.company["staff"], {}, True),
    }
    answer = copilot.answer(body.question, context, body.requirement_id)
    # Luật kết luận trước, AI chỉ diễn đạt lại. Câu luật không hiểu thì không hỏi AI, để khỏi trả lời ngoài dữ liệu của gói.
    return answer | (assist.chat(body.tender_id, body.question, answer["lines"]) if answer["understood"] else {"by": "rules", "note": ""})


class CompanyQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=1000)


@router.post("/copilot/company")
def post_company_copilot(body: CompanyQuestion):
    """Hỏi về cả kho tài liệu công ty. Cùng cách làm với câu hỏi theo gói: luật tính dữ kiện, AI chỉ diễn đạt."""
    rows = [r for t in state.tenders for r in state.assess(t["id"])["rows"]]
    answer = copilot.company_answer(body.question, state.tenders, rows, [e for e in state.company["evidence"] if e["confirmed"]], state.today())
    return answer | (assist.chat(None, body.question, answer["lines"]) if answer["understood"] else {"by": "rules", "note": ""})
