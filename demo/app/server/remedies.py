"""API xử lý điều kiện còn thiếu: danh mục sản phẩm và đối tác, tiến độ từng phương án, đổi sản phẩm chào."""

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from engine import remedy

from .state import state
from .workflow import lock

router = APIRouter(prefix="/api")
NEXT = {  # RECEIVED, VERIFIED, EXPIRED do hệ thống suy ra từ minh chứng và ngày, không đặt tay được
    remedy.PROPOSED: {remedy.ACCEPTED, remedy.REJECTED}, remedy.ACCEPTED: {remedy.IN_PROGRESS, remedy.PROPOSED, remedy.REJECTED},
    remedy.IN_PROGRESS: {remedy.PROPOSED, remedy.REJECTED}, remedy.REJECTED: {remedy.PROPOSED},
}


@router.get("/catalog")
def get_catalog():
    evidence = state.company["evidence"]
    return state.catalog | {"products": [p | {
        "evidence": [e for e in evidence if e["product_id"] == p["id"]],
        "tender_ids": [t["id"] for t in state.tenders if t["offered_product_id"] == p["id"]]} for p in state.catalog["products"]]}


def _view(tender_id: str) -> dict:
    tender, assessment = state.tender(tender_id), state.assess(tender_id)
    return {"tender_id": tender_id, "qualification": assessment["qualification"], "offered_product_id": tender["offered_product_id"],
            "due": remedy.due_date(tender).isoformat(), "review_days": remedy.REVIEW_DAYS, "items": assessment["remedies"],
            "verified": remedy.verified(assessment, tender, state.remedies)}


@router.get("/tenders/{tender_id}/remedies")
def get_remedies(tender_id: str):
    return _view(tender_id)


class Progress(BaseModel):
    status: Literal["PROPOSED", "ACCEPTED_FOR_ACTION", "IN_PROGRESS", "REJECTED"] | None = None
    owner: str | None = Field(default=None, max_length=100)
    reason: str | None = Field(default=None, max_length=500)
    lead_time_days: int | None = Field(default=None, ge=0, le=365)
    estimated_cost_vnd: int | None = Field(default=None, ge=0, le=10**12)
    partner_confirmation: Literal["PENDING", "CONFIRMED", "DECLINED"] | None = None


def _check_status(option: dict, options: list[dict], body: Progress, saved: dict, tender: dict):
    current = saved.get("status", remedy.PROPOSED)
    if body.status != current and body.status not in NEXT[current]:
        raise HTTPException(409, f"Không chuyển được từ {current} sang {body.status}")
    if body.status == remedy.REJECTED and not (body.reason or "").strip():
        raise HTTPException(422, "Cần lý do khi loại một phương án")
    if body.status != remedy.ACCEPTED:
        return
    # Ước tính gửi kèm lần này cũng phải được xét.
    changed = option | body.model_dump(include={"lead_time_days", "partner_confirmation"}, exclude_none=True)
    if remedy.feasibility(changed, saved, tender, state.today()) == remedy.NOT_FEASIBLE:
        raise HTTPException(409, "Phương án này không kịp hạn")
    for other in options:
        busy = state.remedies.get(other["id"], {}).get("status") in remedy.ACTIVE and other["id"] != option["id"]
        if busy and other["requirement_id"] == option["requirement_id"]:
            raise HTTPException(409, "Yêu cầu này đã có một phương án đang làm")
        if busy and other["kind"] == option["kind"] == "SWITCH_PRODUCT" and other["source_id"] != option["source_id"]:
            raise HTTPException(409, "Gói này đang có phương án đổi sang một sản phẩm khác")


@router.patch("/remedies/{remedy_id}")
def patch_remedy(remedy_id: str, body: Progress):
    """Ghi tiến độ và ước tính. Không bao giờ đổi kết quả đối chiếu của yêu cầu."""
    with lock:
        requirement = state.requirement(remedy_id.split(".")[0])
        tender = state.tender(requirement["tender_id"])
        assessment = state.assess(tender["id"])
        options = [o for i in assessment["remedies"] for o in i["options"]]
        option = next((o for o in options if o["id"] == remedy_id), None)
        if not option:
            raise HTTPException(404, "Phương án này không còn phù hợp")
        saved = state.remedies.get(remedy_id, {})
        if body.partner_confirmation and option["partner_confirmation"] is None:
            raise HTTPException(422, "Phương án này không cần đối tác xác nhận")
        if body.status:
            _check_status(option, options, body, saved, tender)
        row = next(r for r in assessment["rows"] if r["requirement"]["id"] == requirement["id"])
        new = {k: option[k] for k in ("requirement_id", "kind", "source_id", "title")} | {"status": remedy.PROPOSED} | saved
        # Chỉ lấy trường được gửi lên, nên gửi null là xóa ước tính cũ.
        new |= {k: v for k, v in body.model_dump(exclude_unset=True).items() if k != "status" or v}
        if body.status == remedy.ACCEPTED:
            new |= {"accepted_on": state.today().isoformat(), "evidence_before": row["evidence"] and [row["evidence"]["id"], row["evidence"]["version"]]}
        elif body.status in (remedy.PROPOSED, remedy.REJECTED):
            new.pop("accepted_on", None)
        state.remedies[remedy_id] = new
        if body.status and body.status != saved.get("status"):
            state.log("remedy", tender["id"], f"{option['title']}: {STATUS[body.status]}")
        return _view(tender["id"])


STATUS = {remedy.PROPOSED: "đưa về đề xuất", remedy.ACCEPTED: "nhận làm", remedy.IN_PROGRESS: "đang làm", remedy.REJECTED: "không dùng"}


class Product(BaseModel):
    product_id: str


@router.post("/tenders/{tender_id}/product")
def post_product(tender_id: str, body: Product):
    """Đổi sản phẩm chào. Mọi yêu cầu kỹ thuật được đối chiếu lại với sản phẩm mới."""
    with lock:
        tender = state.tender(tender_id)
        product = next((p for p in state.catalog["products"] if p["id"] == body.product_id), None)
        if not product:
            raise HTTPException(404, f"Không có sản phẩm {body.product_id}")
        if tender["offered_product_id"] != product["id"]:
            tender["offered_product_id"] = product["id"]
            if tender_id in state.scope:
                state.scope[tender_id] |= {e["id"] for e in state.company["evidence"] if e["product_id"] == product["id"]}
            state.unapprove(tender_id, "Sản phẩm chào đã thay đổi")
            state.reuse = None  # việc trùng về sản phẩm phải tìm lại
            state.rebuild_tasks()
            state.log("product", tender_id, f"Đổi sản phẩm chào sang {product['name']}")
        return _view(tender_id)


class ScopeItem(BaseModel):
    evidence_id: str


@router.post("/tenders/{tender_id}/evidence")
def post_use_evidence(tender_id: str, body: ScopeItem):
    """Cho gói dùng thêm một tài liệu có sẵn trong kho. Luật vẫn kiểm tra lại tài liệu đó."""
    with lock:
        state.tender(tender_id)
        item = next((e for e in state.company["evidence"] if e["id"] == body.evidence_id), None)
        if not item:
            raise HTTPException(404, f"Không có minh chứng {body.evidence_id}")
        if tender_id in state.scope and item["id"] not in state.scope[tender_id]:
            state.scope[tender_id].add(item["id"])
            state.link_evidence(item)
            state.unapprove(tender_id, "Danh sách minh chứng của gói đã thay đổi")
            state.log("document", tender_id, f"Dùng thêm tài liệu {item['name']}")
        return _view(tender_id)
