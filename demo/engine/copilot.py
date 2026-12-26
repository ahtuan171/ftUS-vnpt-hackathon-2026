"""Trợ lý hỏi đáp theo ngữ cảnh gói thầu. Chưa có mô hình ngôn ngữ.

Nhận diện ý hỏi bằng từ khóa rồi trả lời từ kết quả của luật và bộ tối ưu, nên câu nào cũng có nguồn.
Khi có LLM, thay `answer` bằng lời gọi mô hình với cùng `context` và giữ nguyên dạng trả về.
"""

import re

from .patterns import ATTRIBUTES

STATUS = {"MET": "đạt", "NOT_MET": "chưa đạt", "UNVERIFIED": "chưa đủ căn cứ để kết luận"}
SKILL = {"manage": "quản lý", "bid": "hồ sơ thầu", "tech": "kỹ thuật", "finance": "tài chính"}
RECOMMEND = {"Bid": "nên tham gia", "Conditional Bid": "cần cân nhắc", "No-bid": "không phù hợp"}
SUGGESTIONS = ["Gói này có nên tham gia không?", "Yêu cầu nào chưa đạt?", "Cần làm gì trước khi nộp?", "Ai phù hợp để làm gói này?"]


def _dmy(iso: str) -> str:
    return "/".join(reversed(iso.split("-")))


def _hours(minutes: int) -> str:
    return f"{minutes / 60:.1f}".removesuffix(".0").replace(".", ",")


def _source(row: dict) -> list[dict]:
    r, e = row["requirement"], row["evidence"]
    out = [{"kind": "requirement", "id": r["id"], "label": f"{r['document']}, trang {r['page']}"}]
    if e:
        out.append({"kind": "evidence", "id": e["id"], "label": e["source"]})
    return out


def _low(text: str) -> str:
    """Chữ đầu viết thường để nối câu; giữ nguyên đơn vị như GB."""
    return text[:1].lower() + text[1:]


def _reply(lines: list[str], rows: list[dict] = (), followups: list[str] = (), understood: bool = True) -> dict:
    sources = {s["kind"] + s["id"]: s for row in rows for s in _source(row)}
    return {"lines": lines, "sources": list(sources.values()), "followups": list(followups) or SUGGESTIONS[:3],
            "understood": understood}


def _find_rows(question: str, requirement_id: str | None, rows: list[dict]) -> list[dict]:
    if code := re.search(r"\bR\s*0?(\d{1,2})\b", question, re.I):
        return [r for r in rows if re.search(rf"-[RX]0?{int(code[1])}$", r["requirement"]["id"])]
    named = [a for a, (*_, pattern) in ATTRIBUTES.items() if re.search(pattern, question, re.I)]
    if named:
        return [r for r in rows if r["requirement"]["attribute"] in named]
    if requirement_id and re.search(r"yêu cầu này|điều kiện này|vì sao|tại sao|thay thế", question, re.I):
        return [r for r in rows if r["requirement"]["id"] == requirement_id]
    return []


def _explain(row: dict, deadline: str) -> list[str]:
    r, e = row["requirement"], row["evidence"]
    level = "bắt buộc" if r["mandatory"] else "không bắt buộc"
    lines = [f"“{r['text']}” là yêu cầu {level}, hiện {STATUS[row['status']]}."]
    if e is None:
        lines.append("Kho tài liệu chưa có minh chứng phù hợp. Điều này không có nghĩa là công ty không đáp ứng.")
    elif e["valid_until"]:
        verb = "còn hiệu lực đến" if e["valid_until"] >= deadline else "chỉ có hiệu lực đến"
        lines.append(f"{e['name']} {verb} {_dmy(e['valid_until'])}, còn hạn nộp thầu là {_dmy(deadline)}.")
    elif e["value"] is not None and r["value"] is not None:
        sign = {"gte": "tối thiểu", "lte": "tối đa"}.get(r["operator"], "đúng")
        lines.append(f"HSMT cần {sign} {r['value']} {r['unit']}. {e['name']} ghi {e['value']} {e['unit']}.")
    else:
        lines.append(f"Minh chứng đang dùng: {e['name']}.")
    if row["status"] != "MET" and e is not None and not row["reason"].startswith("Hết hạn"):
        lines.append(f"Lý do: {row['reason']}.")
    return lines


def _replacement(row: dict, evidence: list[dict], deadline: str) -> list[str]:
    r, used = row["requirement"], row["evidence"]
    others = [e for e in evidence if e["attribute"] == r["attribute"] and (not used or e["id"] != used["id"])
              and (not e["valid_until"] or e["valid_until"] >= deadline)]
    if others:
        return ["Có thể xem thêm: " + ", ".join(e["name"] for e in others) + ". Bạn cần kiểm tra trước khi thay."]
    return [f"Kho tài liệu không có bản nào khác cho “{r['text']}”.",
            "Tài liệu khác loại không thay được theo luật hiện tại. Nếu muốn dùng tài liệu tương đương, hãy hỏi bên mời thầu."]


def _summary(tender: dict, rows: list[dict]) -> dict:
    must = [r for r in rows if r["requirement"]["mandatory"]]
    lines = [f"HSMT của gói {tender['id']} có {len(rows)} yêu cầu, {len(must)} bắt buộc. Hạn nộp {_dmy(tender['deadline'])}.", "Điều kiện bắt buộc:"]
    return _reply(lines + [f"- {r['requirement']['text']} (trang {r['requirement']['page']})" for r in must], must[:3], ["Yêu cầu nào nên soát kỹ?"])


def _to_check(rows: list[dict]) -> dict:
    waiting = [r for r in rows if r["requirement"]["needs_review"]]
    # Con số đọc sai thì kết luận sai ngay, nên soát trước; câu chưa khớp trang còn gấp hơn.
    rank = lambda r: (r["requirement"].get("quote_verified", True), r["requirement"]["value"] is None, not r["requirement"]["mandatory"])
    picked = sorted(waiting or rows, key=rank)[:3]
    why = lambda r: "câu gốc chưa khớp với trang" if not r["requirement"].get("quote_verified", True) else "có con số, đọc sai là kết luận sai" if r["requirement"]["value"] is not None else "điều kiện bắt buộc" if r["requirement"]["mandatory"] else "nên xem lại cách hiểu"
    head = f"Còn {len(waiting)} yêu cầu chờ xác nhận. Nên soát trước:" if waiting else "Mọi yêu cầu đã được xác nhận. Nếu soát lại, nên bắt đầu từ:"
    return _reply([head] + [f"- {r['requirement']['text']}: {why(r)}. Câu gốc ở trang {r['requirement']['page']}: “{r['requirement']['quote'] or r['requirement']['text']}”" for r in picked],
                  picked, ["Yêu cầu nào chưa đạt?"])


FEASIBLE = {"FEASIBLE": "kịp hạn", "NOT_FEASIBLE": "không kịp hạn", "UNKNOWN": "chưa rõ có kịp không"}


def _compare(rows: list[dict], remedies: list[dict]) -> dict:
    row_of = {r["requirement"]["id"]: r for r in rows}
    lines, used = [], []
    for item in sorted(remedies, key=lambda i: not i["mandatory"]):
        options = [o for o in item["options"] if o["status"] != "REJECTED"]
        if not options:
            continue
        row = row_of[item["requirement_id"]]
        used.append(row)
        lines.append(f"{row['requirement']['text']} ({'bắt buộc' if item['mandatory'] else 'không bắt buộc'}):")
        for o in options:
            days = "chưa biết số ngày" if o["lead_time_days"] is None else f"{o['lead_time_days']} ngày"
            lines.append(f"- {o['title']}: {o['kind'] == 'MANUAL_REVIEW' and 'cần người kiểm tra' or f'{days}, ' + FEASIBLE[o['feasibility']]}.")
    if not lines:
        waiting = any(r["requirement"]["needs_review"] for r in rows)
        return _reply(["Còn yêu cầu chờ xác nhận, hãy xong bước 3 trước." if waiting else "Không còn điều kiện nào cần bù."])
    return _reply(lines + ["Số ngày là ước tính, bạn quyết định dùng cách nào."], used, ["Rủi ro lớn nhất là gì?"])


def answer(question: str, context: dict, requirement_id: str | None = None) -> dict:
    """context: tender, assessment, issues, evidence, plan, staff, has_tasks."""
    q = question.lower()
    tender, rows, issues = context["tender"], context["assessment"]["rows"], context["issues"]
    deadline = tender["deadline"]
    row_of = {r["requirement"]["id"]: r for r in rows}
    open_rows = [row_of[i["requirement_id"]] for i in issues]
    if not rows:
        return _reply([f"Gói {tender['id']} chưa có yêu cầu nào được trích xuất. Hãy chạy phân tích hồ sơ trước."],
                      followups=["Gói này có nên tham gia không?"])

    # Ba câu gợi ý cố định của khung trợ lý ở bước 2, 3 và 4.
    if "tóm tắt hsmt" in q:
        return _summary(tender, rows)
    if re.search(r"soát kỹ|soát lại", q):
        return _to_check(rows)
    if re.search(r"cách bù|cách xử lý", q):
        return _compare(rows, context["assessment"]["remedies"])

    found = _find_rows(question, requirement_id, rows)
    if found and re.search(r"thay thế|thay được|chứng chỉ khác|tài liệu khác", q):
        return _reply([line for r in found for line in _replacement(r, context["evidence"], deadline)], found,
                      ["Cần làm gì trước khi nộp?", "Yêu cầu nào chưa đạt?"])
    if found:
        return _reply([line for r in found for line in _explain(r, deadline)], found,
                      ["Có tài liệu nào thay thế được cho " + found[0]["requirement"]["id"].split("-")[-1] + " không?",
                       "Cần làm gì trước khi nộp?"])
    if re.search(r"nhân sự|\bai\b(?! copilot)|người nào|phù hợp để làm|phân công|nguồn lực|đủ giờ", q):
        plan = context["plan"]
        if not context["has_tasks"]:
            return _reply(["Gói này chưa có danh sách việc và giờ công, nên chưa thể đề xuất người. Hãy lập danh sách việc ở bước 5, Xếp nguồn lực."])
        if tender["id"] not in plan["selected"]:
            reason = next((e["reason"] for e in plan["excluded"] if e["tender_id"] == tender["id"]), "")
            return _reply([f"Đội chưa đủ giờ cho gói này. {reason}."], followups=["Gói này có nên tham gia không?"])
        lines = []
        for s in context["staff"]:
            jobs = [a for a in plan["assignments"] if a["staff_id"] == s["id"] and tender["id"] in a["tender_ids"]]
            if jobs:
                names = ", ".join(sorted({a["name"] for a in jobs}))
                lines.append(f"{s['id']} ({s['role']}): {names}. Đúng kỹ năng {', '.join(SKILL[k] for k in s['skills'])}.")
        return _reply(["Bộ tối ưu đề xuất, bạn quyết định cuối cùng:"] + lines, followups=["Cần làm gì trước khi nộp?"])
    waiting = [r for r in rows if r["requirement"]["needs_review"]]
    if waiting and re.search(r"rủi ro|nguy cơ|nghiêm trọng|làm gì|trước khi nộp|hành động|kế hoạch|chưa đạt|không đạt|chặn|nên tham gia|có nên|đánh giá", q):
        return _reply([f"Chưa kết luận được: {len(waiting)}/{len(rows)} yêu cầu do máy đọc đang chờ bạn xác nhận.",
                       "Hãy đối chiếu với câu gốc rồi xác nhận ở bước 3, Xác nhận. Kết quả sẽ được tính lại ngay."], waiting[:3],
                      ["Tài liệu nào đang làm minh chứng?"])
    if re.search(r"rủi ro|nguy cơ|nghiêm trọng", q):
        worst = [r for r in open_rows if r["requirement"]["mandatory"]] or open_rows
        if not worst:
            return _reply(["Không còn rủi ro nào từ việc đối chiếu yêu cầu."])
        return _reply(["Rủi ro lớn nhất của gói này:"] + [f"{r['requirement']['text']}: {_low(r['reason'])}." for r in worst], worst,
                      ["Cần làm gì trước khi nộp?"])
    if re.search(r"làm gì|trước khi nộp|hành động|kế hoạch|chuẩn bị|khắc phục|xử lý", q):
        if not issues:
            return _reply([f"Không còn vấn đề nào. Bạn có thể duyệt hồ sơ trước hạn {_dmy(deadline)}."])
        order = [f"{n}. {i['fix']} ({'bắt buộc' if i['severity'] == 'CRITICAL' else 'nên làm'}): {row_of[i['requirement_id']]['requirement']['text']}."
                 for n, i in enumerate(issues, 1)]
        return _reply([f"Việc cần xong trước {_dmy(deadline)}, theo thứ tự ưu tiên:"] + order, open_rows, ["Rủi ro lớn nhất là gì?"])
    if re.search(r"chưa đạt|không đạt|chưa đáp ứng|không đáp ứng|thiếu|chặn|hết hạn", q):
        if not open_rows:
            return _reply(["Mọi yêu cầu đều đã đạt."])
        return _reply([f"Có {len(open_rows)} yêu cầu chưa đạt hoặc chưa đủ minh chứng:"]
                      + [f"{r['requirement']['text']}: {_low(r['reason'])}." for r in open_rows], open_rows,
                      ["Cần làm gì trước khi nộp?", "Rủi ro lớn nhất là gì?"])
    if re.search(r"tài liệu|minh chứng|hồ sơ nào|chứng chỉ", q):
        used = [r for r in rows if r["evidence"]]
        return _reply([f"{r['requirement']['text']}: {r['evidence']['name']}." for r in used], used, ["Yêu cầu nào chưa đạt?"])
    if re.search(r"báo cáo|xuất", q):
        return _reply(["Mở mục Báo cáo của gói này để xem trước, lưu PDF hoặc tải Excel."], followups=["Gói này có nên tham gia không?"])
    if re.search(r"nên tham gia|có nên|tóm tắt|phân tích|đánh giá|tổng quan|khả năng", q):
        met = sum(r["status"] == "MET" for r in rows)
        must = [r for r in rows if r["requirement"]["mandatory"]]
        ok = sum(r["status"] == "MET" for r in must)
        result = context["assessment"]["recommendation"]
        fits = tender["id"] in context["plan"]["selected"] if context["has_tasks"] else None
        if fits is False and result == "Bid":
            result = "Conditional Bid"
        lines = [f"Gợi ý: {RECOMMEND[result]}. Công ty đạt {met}/{len(rows)} yêu cầu, trong đó {ok}/{len(must)} điều kiện bắt buộc."]
        blocking = [r for r in open_rows if r["requirement"]["mandatory"]]
        if blocking:
            lines.append("Đang chặn: " + "; ".join(f"{r['requirement']['text']} ({_low(r['reason'])})" for r in blocking) + ".")
        lines.append({True: "Đội đủ giờ làm cùng các gói khác.", False: "Đội chưa đủ giờ cho gói này.",
                      None: "Chưa có giờ công để kiểm tra nguồn lực."}[fits])
        lines.append("Đây là gợi ý, không phải xác suất trúng thầu.")
        return _reply(lines, blocking, ["Yêu cầu nào chưa đạt?", "Ai phù hợp để làm gói này?"])
    return _reply(["Tôi chưa trả lời được câu này. Bản demo chưa nối mô hình ngôn ngữ, nên chỉ hiểu các câu về yêu cầu, "
                   "minh chứng, rủi ro, nhân sự và việc cần làm của gói đang chọn."], followups=SUGGESTIONS, understood=False)
