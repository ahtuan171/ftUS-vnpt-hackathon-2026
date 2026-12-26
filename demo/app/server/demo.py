"""Dựng nhanh kịch bản demo bằng chính các API thật, để không phải bấm lại từ đầu mỗi lần trình bày.

Phần do con người làm (phương án kỹ thuật, giờ thực tế) là nội dung giả lập và được ghi rõ như vậy.
"""

from datetime import date
from io import BytesIO
from typing import Literal

from fastapi import APIRouter, HTTPException, UploadFile
from pydantic import BaseModel

from engine import planning

from . import cluster, delivery, remedies, workflow
from .state import DATA_DIR, state

router = APIRouter(prefix="/api")
STAGES = ("qualified", "planned", "executed", "drafted")
MANAGER = "NV1"
AUTHORIZATION = "giay-uy-quyen_gia-lap.pdf"
TEXT = {"tech": "Nội dung giả lập: giao thử 10 máy để chốt cấu hình, giao phần còn lại theo hai đợt, cài đặt và hướng dẫn tại nơi sử dụng.",
        "finance": "Nội dung giả lập: đã lập bảng giá theo danh mục hàng của HSMT.",
        "bid": "Nội dung giả lập: đã ghép đủ các phần của hồ sơ.", "manage": "Nội dung giả lập: đã rà soát hồ sơ."}


def _qualify():
    from . import main
    for remedy_id in ("T2-R03.RENEW.E07", "T3-R09.REQUEST_DOCUMENT.N01"):
        remedies.patch_remedy(remedy_id, remedies.Progress(status="ACCEPTED_FOR_ACTION", owner=MANAGER))
    main.post_renew("E07", main.RenewRequest(valid_until=date(2027, 11, 30)))
    file = workflow.post_file(UploadFile(BytesIO((DATA_DIR / "samples" / AUTHORIZATION).read_bytes()), filename=AUTHORIZATION))
    guess = workflow.post_read_evidence(file["id"])
    workflow.post_evidence(workflow.NewEvidence(**{k: v for k, v in guess.items() if k != "notes"}, file_id=file["id"]))


def _plan():
    view = cluster.post_analysis(cluster.Analyse(tender_ids=[t["id"] for t in state.planned_tenders()]))
    cluster.post_decide(cluster.Decide(staff_id=MANAGER, versions={g["id"]: g["version"] for g in view["groups"] if not g["problem"]}))
    delivery.post_approve_plan(delivery.ApprovePlan(staff_id=MANAGER, reason="Kịch bản demo: hai giấy tờ còn lại kiểm tra tay ở checklist, mặt hàng chưa có số liệu sẽ hỏi nhà cung cấp"))


def _execute():
    for job in state.portfolio["jobs"]:
        if job["mode"] == "EXPERT":
            delivery.post_result(job["id"], delivery.Result(text=TEXT[job["skill"]], staff_id=job["staff_id"]))
        elif job["kind"] != "review" and planning.work_of(job["task_id"]):
            delivery.post_execute(job["id"])
        delivery.post_verify(job["id"], delivery.ReviewOutput(staff_id=MANAGER))
        spent = {"execution": 0, "review": job["minutes"], "rework": 0} if job["kind"] == "review" else {"execution": job["minutes"], "review": 0, "rework": 0}
        state.timelogs[job["id"]] = spent | {"minutes": job["minutes"], "simulated": True}


def _draft():
    from . import main
    for tender_id in state.portfolio["selected"]:
        main.post_approve(tender_id, main.ApproveRequest(approver=f"Bid Manager ({MANAGER})"))
        bid = delivery.post_generate(tender_id)
        for c in bid["checklist"]:
            if c["manual"]:
                delivery.post_checklist(tender_id, c["requirement_id"], delivery.ManualCheck(staff_id=MANAGER))
        # T1 cố ý có lỗi để cho thấy hệ thống chặn.
        delivery.put_quote(tender_id, delivery.Quote(**delivery.get_sample_quote(tender_id, broken=tender_id == "T1")))


class Prepare(BaseModel):
    stage: Literal[STAGES]


@router.post("/demo/prepare")
def post_prepare(body: Prepare):
    """Đặt lại về dữ liệu mẫu rồi chạy tới đúng giai đoạn được chọn."""
    from . import main
    main.post_reset()
    try:
        for step in (_qualify, _plan, _execute, _draft)[:STAGES.index(body.stage) + 1]:
            step()
    except HTTPException as e:
        raise HTTPException(409, f"Không dựng được kịch bản tới bước này: {e.detail}")
    state.log("demo", None, "Dựng sẵn kịch bản demo giả lập")
    return {"ok": True}
