"""Luật đối chiếu và chặn lỗi (DEMO_FEATURES mục 2, Tab 2 và Tab 4). Không dùng LLM."""

from datetime import date

MET, NOT_MET, UNVERIFIED = "MET", "NOT_MET", "UNVERIFIED"
REJECTED = "Bạn đã bác kết luận này"

_COMPARE = {
    "gte": (lambda have, need: have >= need, "<"),
    "lte": (lambda have, need: have <= need, ">"),
    "eq": (lambda have, need: have == need, "≠"),
}


def _is_number(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _dmy(iso: str) -> str:
    return date.fromisoformat(iso).strftime("%d/%m/%Y")


def _evaluate(req: dict, ev: dict, deadline: str) -> tuple[str, str, bool]:
    """Trả (trạng thái, lý do, có thể bổ sung kịp không) cho một minh chứng."""
    if ev["valid_until"] and date.fromisoformat(ev["valid_until"]) < date.fromisoformat(deadline):
        return NOT_MET, f"Hết hạn ngày {_dmy(ev['valid_until'])}", True
    # AI có thể ghép nhầm: khác thuộc tính thì không được coi là đạt.
    if ev["attribute"] != req["attribute"]:
        return UNVERIFIED, "Không so sánh được", True
    if req["operator"] == "exists":
        return MET, ev["name"], True
    have, need = ev["value"], req["value"]
    if not _is_number(have) or not _is_number(need) or ev["unit"] != req["unit"]:
        return UNVERIFIED, "Không so sánh được", True
    satisfied, sign = _COMPARE[req["operator"]]
    if satisfied(have, need):
        return MET, ev["name"], True
    # Cấu hình kỹ thuật còn đổi được; doanh thu, hợp đồng thì không kịp.
    return NOT_MET, f"{have} {ev['unit']} {sign} {need} {req['unit']}", req["type"] == "technical"


def assess(tender: dict, requirements: list, evidence: list, matches: list, hold: dict | None = None) -> dict:
    """hold: requirement_id -> lý do. Dòng chờ người kiểm tra không được kết luận, dù luật cho là đạt."""
    hold = hold or {}
    by_id = {e["id"]: e for e in evidence}
    rows = []
    for req in (r for r in requirements if r["tender_id"] == tender["id"]):
        candidates = sorted(
            (m for m in matches if m["requirement_id"] == req["id"]), key=lambda m: -m["score"]
        )
        results = [
            (by_id[m["evidence_id"]], *_evaluate(req, by_id[m["evidence_id"]], tender["deadline"]))
            for m in candidates
        ]
        # Có minh chứng đạt thì dùng; không thì hiện ứng viên có điểm cao nhất.
        ev, status, reason, fixable = next(
            (r for r in results if r[1] == MET),
            results[0] if results else (None, UNVERIFIED, "Chưa có minh chứng", True),
        )
        if req["id"] in hold:
            status, reason, fixable = UNVERIFIED, hold[req["id"]], True
        rows.append(
            {"requirement": req, "evidence": ev, "status": status, "reason": reason, "fixable": fixable}
        )

    blocking = [r for r in rows if r["requirement"]["mandatory"] and r["status"] != MET]
    if not blocking:
        recommendation = "Bid"
    elif all(r["fixable"] for r in blocking):
        recommendation = "Conditional Bid"
    else:
        recommendation = "No-bid"
    return {
        "tender_id": tender["id"],
        "counts": {s: sum(r["status"] == s for r in rows) for s in (MET, NOT_MET, UNVERIFIED)},
        "recommendation": recommendation,
        "rows": rows,
    }


def compliance_issues(assessment: dict) -> list[dict]:
    """BR-16: yêu cầu bắt buộc chưa Đạt là lỗi nghiêm trọng, kể cả khi chưa xác minh."""
    issues = []
    for row in assessment["rows"]:
        if row["status"] == MET:
            continue
        req, ev = row["requirement"], row["evidence"]
        expired = row["reason"].startswith("Hết hạn")
        if req["needs_review"] or row["reason"] == REJECTED:
            fix = "Kiểm tra câu gốc và minh chứng, rồi xác nhận"
        elif ev is None:
            fix = "Bổ sung minh chứng"
        elif expired:
            fix = f"Cập nhật {ev['name']} còn hiệu lực"
        elif row["status"] == NOT_MET:
            fix = "Đổi cấu hình chào hoặc dùng minh chứng khác"
        else:
            fix = "Kiểm tra lại giá trị và đơn vị"
        issues.append(
            {
                "requirement_id": req["id"],
                "severity": "CRITICAL" if req["mandatory"] else "WARNING",
                "description": f"{req['text']}: {row['reason']}",
                "fix": fix,
                "renewable_evidence_id": ev["id"] if expired else None,
            }
        )
    return sorted(issues, key=lambda i: i["severity"] != "CRITICAL")
