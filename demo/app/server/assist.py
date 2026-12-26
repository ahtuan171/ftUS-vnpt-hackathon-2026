"""API khung trợ lý cạnh từng bước. Chỉ trả bản đề xuất, không đổi trạng thái gói."""

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from engine import assist, bidfile, remedy

from .delivery import _open_bid
from .state import state

router = APIRouter(prefix="/api/assist")
_dmy = lambda iso: "/".join(reversed(iso.split("-")))


class EmailRequest(BaseModel):
    remedy_id: str


@router.post("/email")
def post_email(body: EmailRequest):
    requirement = state.requirement(body.remedy_id.split(".")[0])
    tender, assessment = state.tender(requirement["tender_id"]), state.assess(requirement["tender_id"])
    option = next((o for i in assessment["remedies"] for o in i["options"] if o["id"] == body.remedy_id), None)
    if not option:
        raise HTTPException(404, "Phương án này không còn phù hợp")
    if option["kind"] not in ("RENEW", "REQUEST_DOCUMENT"):
        raise HTTPException(409, "Phương án này không cần gửi email")
    facts = {"company": state.company["name"], "tender": tender["name"], "need": requirement["text"],
             "deadline": _dmy(tender["deadline"]), "due": _dmy(remedy.due_date(tender).isoformat())}
    if option["kind"] == "RENEW":
        e = next(e for e in state.company["evidence"] if e["id"] == option["source_id"])
        facts |= {"to": "Đơn vị cấp chứng chỉ", "document": e["name"], "expires": _dmy(e["valid_until"])}
    else:
        facts |= {"to": next(p["name"] for p in state.catalog["partners"] if p["id"] == option["source_id"]),
                  "product": next(p["name"] for p in state.catalog["products"] if p["id"] == tender["offered_product_id"])}
    return assist.email(option["kind"], facts)


class RewriteRequest(BaseModel):
    tender_id: str
    key: str
    style: Literal["formal", "short"]


@router.post("/section")
def post_section(body: RewriteRequest):
    section = next((s for s in _open_bid(body.tender_id)["sections"] if s["key"] == body.key), None)
    if not section:
        raise HTTPException(404, "Không có mục này")
    if bidfile.PLACEHOLDER in section["text"]:
        raise HTTPException(409, "Mục này còn chỗ trống. Hãy điền nội dung trước, trợ lý không tự bịa phần còn thiếu.")
    return assist.rewrite(section["title"], section["text"], body.style)
