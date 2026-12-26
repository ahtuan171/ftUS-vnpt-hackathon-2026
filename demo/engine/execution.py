"""Tạo kết quả cho việc dùng chung từ minh chứng đã xác nhận, và kiểm tra kết quả đó cho từng gói. Không dùng AI.

Nội dung soạn theo mẫu; mỗi dòng dẫn về đúng tài liệu và phiên bản. Dữ liệu nguồn đổi thì kết quả hết hiệu lực.
"""

from engine import rules
from engine.planning import work_of
from engine.reuse import work_key

SIGN = {"gte": "tối thiểu", "lte": "tối đa", "eq": "đúng"}


def _rows(work: str, assessment: dict) -> list[dict]:
    return [r for r in assessment["rows"] if work_key(r["requirement"]) == work]


def need(req: dict) -> str:
    return "phải có" if req["value"] is None else f"{SIGN[req['operator']]} {req['value']} {req['unit']}"


def build(task_id: str, assessments: dict[str, dict]) -> dict | None:
    """Trả None khi chưa có minh chứng nào đạt."""
    lines, work = {}, work_of(task_id)
    for tender_id, assessment in assessments.items():
        for r in _rows(work, assessment):
            if r["status"] != rules.MET:
                continue
            e = r["evidence"]
            line = lines.setdefault(e["id"], {"evidence_id": e["id"], "evidence_version": e["version"], "name": e["name"], "source": e["source"],
                                              "file_id": e["file_id"], "value": f"{e['value']} {e['unit']}" if e["value"] is not None else "",
                                              "valid_until": e["valid_until"], "needs": {}})
            line["needs"][tender_id] = need(r["requirement"])
    return {"work_id": work, "lines": list(lines.values())} if lines else None


def is_stale(output: dict, evidence: list[dict]) -> bool:
    version = {e["id"]: e["version"] for e in evidence}
    return any(version.get(line["evidence_id"]) != line["evidence_version"] for line in output["lines"])


def check_for(output: dict, assessment: dict) -> list[dict]:
    """Mỗi yêu cầu của gói thuộc việc này: luật phải cho Đạt, bằng đúng tài liệu và phiên bản có trong kết quả chung."""
    refs = {(line["evidence_id"], line["evidence_version"]) for line in output["lines"]}
    out = []
    for r in _rows(output["work_id"], assessment):
        q, e = r["requirement"], r["evidence"]
        inside = bool(e) and (e["id"], e["version"]) in refs
        ok = r["status"] == rules.MET and inside
        reason = e["name"] if ok else r["reason"] if r["status"] != rules.MET else "Kết quả chung không có tài liệu mà gói này cần"
        out.append({"requirement_id": q["id"], "text": q["text"], "need": need(q), "mandatory": q["mandatory"], "ok": ok, "reason": reason,
                    "evidence_id": e and e["id"], "evidence_version": e and e["version"]})
    return out


def applicable(checks: list[dict]) -> bool:
    """Mục không bắt buộc chưa đạt thì không chặn."""
    return any(c["ok"] for c in checks) and all(c["ok"] for c in checks if c["mandatory"])


def adapt(output: dict, assessments: dict[str, dict], tender_id: str) -> list[dict]:
    """Phần riêng của một gói khi dùng kết quả chung: các yêu cầu mà mức của gói này khác gói khác."""
    needs = {t: {r["requirement"]["attribute"]: need(r["requirement"]) for r in _rows(output["work_id"], assessments[t])} for t in output["tender_ids"] if t in assessments}
    out = []
    for r in _rows(output["work_id"], assessments[tender_id]):
        q, e = r["requirement"], r["evidence"]
        others = {t: by[q["attribute"]] for t, by in needs.items() if t != tender_id and q["attribute"] in by}
        if any(n != need(q) for n in others.values()):
            out.append({"requirement_id": q["id"], "text": q["text"], "need": need(q), "others": others, "ok": r["status"] == rules.MET,
                        "have": f"{e['value']} {e['unit']}" if e and e["value"] is not None else None, "source": e and e["source"]})
    return out


def adapt_text(lines: list[dict]) -> str:
    """Nội dung mặc định cho phần riêng, không nhắc tới gói khác vì sẽ nằm trong hồ sơ nộp."""
    return "\n".join(f"- {x['text']}: " + (f"đáp ứng {x['have']}" + (f" [{x['source']}]" if x["source"] else "") if x["ok"] and x["have"] else "đáp ứng" if x["ok"] else "chưa đáp ứng") for x in lines)
