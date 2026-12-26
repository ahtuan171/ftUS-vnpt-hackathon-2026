"""Chia việc xử lý thiếu sót cho AI hoặc người (bước 4)."""

from threading import Lock

from fastapi import APIRouter, HTTPException

from engine import triage

from .state import state

router = APIRouter(prefix="/api/tenders/{tender_id}/triage")
running = Lock()  # gọi AI mất nhiều giây: không giữ khóa chung, chỉ chặn bấm hai lần


@router.get("")
def get_triage(tender_id: str):
    """null nếu chưa chia việc, hoặc thiếu sót đã khác lúc chia."""
    saved, gaps = state.triage.get(tender_id), triage.find_gaps(state.assess(tender_id))
    return saved["result"] if saved and saved["gaps"] == gaps else None


@router.post("")
def post_triage(tender_id: str):
    tender, gaps = state.tender(tender_id), triage.find_gaps(state.assess(tender_id))
    if not running.acquire(blocking=False):
        raise HTTPException(409, "AI đang chia việc, hãy chờ xong rồi thử lại")
    try:
        store = state.triage  # đặt lại dữ liệu giữa chừng thì kết quả này bị bỏ
        result = triage.run(tender, gaps, state.usable_evidence(tender_id), state.company["staff"], state.company["name"])
        store[tender_id] = {"gaps": gaps, "result": result}
        return result
    finally:
        running.release()
