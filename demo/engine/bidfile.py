"""Hồ sơ hỗ trợ dự thầu của một gói: checklist, ma trận đáp ứng, bản nháp kỹ thuật, kiểm tra chặn lỗi. Không dùng AI.

Phần chưa có căn cứ được để `[CẦN BỔ SUNG]`, không tự điền.
"""

import re
from decimal import Decimal, ROUND_HALF_UP

from engine import rules
from engine.reuse import work_key

PLACEHOLDER = "[CẦN BỔ SUNG"
PASS, FAIL, NOT_CHECKED = "PASS", "FAIL", "NOT_CHECKED"
_ITEM = re.compile(r"(?<!\S)\d+ (\D.*?) (\d+) (chiếc|bản quyền|bộ|tủ|hệ thống)(?= \d+ \D| Mục| Danh mục|$)")


def read_facts(pages: list[str]) -> dict:
    """Danh mục hàng và số ngày hiệu lực hồ sơ, kèm trang. Không thấy thì thiếu khóa đó, không đoán."""
    facts = {}
    for n, page in enumerate(pages, 1):
        text = " ".join(page.split())
        if "items" not in facts and (m := re.search(r"Phạm vi cung cấp STT Danh mục hàng hóa Số lượng Đơn vị (.*)", text)):
            if items := [{"name": i[1], "quantity": int(i[2]), "unit": i[3]} for i in _ITEM.finditer(m[1])]:
                facts["items"] = {"value": items, "page": n}
        if "validity_days" not in facts and (m := re.search(r"Hiệu lực (?:của )?(?:hồ sơ dự thầu|E-HSDT|HSDT)\s*:\s*(\d+) ngày", text, re.I)):
            facts["validity_days"] = {"value": int(m[1]), "page": n, "quote": m[0]}
        if "delivery_days" not in facts and (m := re.search(r"Thời gian thực hiện (?:gói thầu|hợp đồng)\s*:\s*(\d+) ngày", text, re.I)):
            facts["delivery_days"] = {"value": int(m[1]), "page": n, "quote": m[0]}
    return facts


# Có minh chứng chưa phải là đã chuẩn bị xong: phải có kết quả, rồi có người kiểm tra cho đúng gói này.
MISSING, EVIDENCE, PREPARED, VERIFIED = "MISSING", "EVIDENCE", "PREPARED", "VERIFIED"


def checklist(assessment: dict, issues: list[dict], owners: dict[str, str], due: str, trace: dict[str, dict]) -> list[dict]:
    """trace: mã yêu cầu -> mức sẵn sàng, việc và kết quả đã làm cho yêu cầu đó."""
    fix = {i["requirement_id"]: i["fix"] for i in issues}
    action = {EVIDENCE: "Làm và kiểm tra phần việc này", PREPARED: "Duyệt kết quả và xác nhận dùng cho gói này", VERIFIED: "Đính kèm vào hồ sơ"}
    return [{"requirement_id": r["requirement"]["id"], "text": r["requirement"]["text"], "mandatory": r["requirement"]["mandatory"],
             "document": r["evidence"]["name"] if r["evidence"] else None, "action": action.get(trace[r["requirement"]["id"]]["stage"]) or fix.get(r["requirement"]["id"], "Bổ sung minh chứng"),
             "owner": owners.get(work_key(r["requirement"])), "done": trace[r["requirement"]["id"]]["stage"] == VERIFIED, "due": due, **trace[r["requirement"]["id"]],
             "page": r["requirement"]["page"], "evidence_version": r["evidence"] and r["evidence"]["version"]} for r in assessment["rows"]]


def draft(tender: dict, company: str, product: str, assessment: dict, solution: str | None) -> list[dict]:
    def cite(*attributes):
        lines = [f"- {r['requirement']['text']}: {r['evidence']['name']}"
                 + (f", {r['evidence']['value']} {r['evidence']['unit']}" if r["evidence"]["value"] is not None else "")
                 + f" [{r['evidence']['source']}, bản {r['evidence']['version']}]"
                 for r in assessment["rows"] if r["requirement"]["attribute"] in attributes and r["status"] == rules.MET]
        return "\n".join(lines) or f"{PLACEHOLDER}: chưa có minh chứng đạt cho phần này]"
    return [{"key": k, "title": t, "text": x, "edited": False} for k, t, x in (
        ("general", "1. Thông tin chung", f"Gói thầu: {tender['name']}\nNhà thầu: {company}\nSản phẩm chào: {product}"),
        ("capacity", "2. Năng lực và kinh nghiệm", cite("business_registration", "iso_9001", "iso_27001", "financial_report", "annual_revenue", "similar_contract", "manufacturer_authorization")),
        ("technical", "3. Đáp ứng kỹ thuật", cite("ram", "ssd", "energy_label")),
        ("solution", "4. Phương án triển khai", solution or f"{PLACEHOLDER}: phương án kỹ thuật do chuyên gia soạn]"),
        ("warranty", "5. Bảo hành", cite("warranty")))]


def _money(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal(1), ROUND_HALF_UP)


def _finding(code: str, name: str, status: str, detail: str, blocking: bool = True, source: str | None = None) -> dict:
    return {"code": code, "name": name, "status": status, "detail": detail, "blocking": blocking, "source": source}


def check_quote(quote: dict | None, facts: dict, assessment: dict) -> list[dict]:
    names = {"QUANTITY": "Số lượng khớp HSMT", "LINE_TOTAL": "Số lượng nhân đơn giá", "GRAND_TOTAL": "Tổng giá gồm thuế",
             "WARRANTY": "Bảo hành đủ thời gian", "VALIDITY": "Hiệu lực hồ sơ đủ số ngày"}
    if not quote:
        return [_finding(c, n, NOT_CHECKED, "Chưa có báo giá") for c, n in names.items()]
    out = []

    def add(code, bad, ok_text, source=None):
        out.append(_finding(code, names[code], FAIL if bad else PASS, "; ".join(bad) if bad else ok_text, source=source))
    vnd = lambda v: f"{_money(v):,}".replace(",", ".")
    if items := facts.get("items"):
        have = {}
        for i in quote["items"]:  # một mặt hàng ghi hai dòng thì phải cộng lại
            have[i["name"]] = have.get(i["name"], 0) + i["quantity"]
        add("QUANTITY", [f"{i['name']}: báo giá {have.get(i['name'], 0)}, HSMT cần {i['quantity']}" for i in items["value"] if have.get(i["name"]) != i["quantity"]],
            f"Đủ {len(items['value'])} mặt hàng", f"HSMT trang {items['page']}")
    else:
        out.append(_finding("QUANTITY", names["QUANTITY"], NOT_CHECKED, "Chưa đọc được danh mục hàng trong HSMT"))
    add("LINE_TOTAL", [f"{i['name']}: ghi {vnd(i['total'])}, đúng là {vnd(i['quantity'] * _money(i['unit_price']))}" for i in quote["items"]
                       if _money(i["total"]) != i["quantity"] * _money(i["unit_price"])], "Mọi dòng tính đúng")
    subtotal = sum(_money(i["total"]) for i in quote["items"])
    grand = _money(subtotal * (100 + Decimal(str(quote["tax_percent"]))) / 100)
    add("GRAND_TOTAL", [] if grand == _money(quote["grand_total"]) else [f"Ghi {vnd(quote['grand_total'])}, đúng là {vnd(grand)}"], f"{vnd(grand)} VND")
    if row := next((r for r in assessment["rows"] if r["requirement"]["attribute"] == "warranty"), None):
        req, months = row["requirement"], quote["warranty_months"]
        if req["value"] is None and req["operator"] == "exists":
            out.append(_finding("WARRANTY", names["WARRANTY"], PASS, "HSMT không đặt số tháng bảo hành", source=f"HSMT trang {req['page']}"))
        elif req["value"] is None:
            out.append(_finding("WARRANTY", names["WARRANTY"], NOT_CHECKED, "Chưa rõ thời gian bảo hành HSMT yêu cầu", source=f"HSMT trang {req['page']}"))
        else:
            add("WARRANTY", [f"Báo giá ghi {months} tháng, HSMT cần tối thiểu {req['value']} tháng"] if months < req["value"] else [], f"{months} tháng", f"HSMT trang {req['page']}")
        if row["evidence"] and row["evidence"]["value"] not in (None, months):
            out.append(_finding("WARRANTY_DIFF", "Bảo hành khớp cam kết của công ty", FAIL, f"Báo giá {months} tháng, cam kết trong kho {row['evidence']['value']} tháng", False, row["evidence"]["source"]))
    else:
        out.append(_finding("WARRANTY", names["WARRANTY"], PASS, "HSMT không đặt thời gian bảo hành"))
    if days := facts.get("validity_days"):
        add("VALIDITY", [f"Báo giá {quote['validity_days']} ngày, HSMT cần {days['value']} ngày"] if quote["validity_days"] < days["value"] else [],
            f"{quote['validity_days']} ngày", f"HSMT trang {days['page']}")
    else:
        out.append(_finding("VALIDITY", names["VALIDITY"], NOT_CHECKED, "Chưa đọc được số ngày hiệu lực trong HSMT"))
    return out


def check(assessment: dict, sections: list[dict], quote: dict | None, facts: dict, works: dict[str, str], participation: bool, fresh: bool) -> list[dict]:
    """works: mã việc -> tên, trạng thái áp dụng ("PASS" hoặc lý do). Chưa kiểm tra cũng chặn duyệt cuối như lỗi."""
    gaps = [r for r in assessment["rows"] if r["requirement"]["mandatory"] and r["status"] != rules.MET]
    must = sum(r["requirement"]["mandatory"] for r in assessment["rows"])
    empty = [s["title"] for s in sections if PLACEHOLDER in s["text"]]
    missing = [name for name, state in works.items() if state != PASS]
    return [
        _finding("PARTICIPATION", "Đã duyệt tham gia", PASS if participation else FAIL, "Đã duyệt ở bước 6" if participation else "Chưa duyệt tham gia ở bước 6"),
        _finding("MANDATORY", "Điều kiện bắt buộc", FAIL if gaps or not must else PASS,
                 "; ".join(f"{r['requirement']['text']}: {r['reason']}" for r in gaps) or f"Đạt {must}/{must}"),
        _finding("SHARED_OUTPUT", "Mọi phần bắt buộc đã kiểm tra cho gói này", FAIL if missing else PASS, "Chưa có: " + ", ".join(missing) if missing else f"{len(works)} phần đã xác minh"),
        _finding("PLACEHOLDER", "Không còn chỗ trống", FAIL if empty else PASS, "Còn trống: " + ", ".join(empty) if empty else "Mọi mục đã có nội dung"),
        _finding("FRESH", "Nội dung theo dữ liệu mới nhất", PASS if fresh else FAIL, "Khớp dữ liệu hiện tại" if fresh else "Minh chứng hoặc yêu cầu đã đổi, cần tạo lại"),
        *check_quote(quote, facts, assessment)]
