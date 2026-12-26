"""Đọc yêu cầu và thông tin tài liệu bằng mẫu câu tiếng Việt. Không dùng AI.

Đây là đường dự phòng khi chưa có dịch vụ AI: chỉ nhận ra các mẫu câu bên dưới, nên mọi kết quả
đều phải để người dùng xác nhận trước khi dùng.
"""

import re
from datetime import date

# attribute -> (loại yêu cầu, loại tài liệu, có giá trị số không, mẫu nhận diện)
ATTRIBUTES = {
    "business_registration": ("legal", "legal", False, r"đăng ký (?:kinh )?doanh(?: nghiệp)?"),
    "manufacturer_authorization": ("legal", "legal", False, r"ủy quyền"),
    "iso_9001": ("certificate", "certificate", False, r"ISO\s*9001"),
    "iso_27001": ("certificate", "certificate", False, r"ISO(?:/IEC)?\s*27001"),
    "financial_report": ("financial", "financial", False, r"báo cáo tài chính"),
    "annual_revenue": ("financial", "financial", True, r"doanh thu"),
    "similar_contract": ("experience", "contract", True, r"hợp đồng tương tự"),
    "ram": ("technical", "product", True, r"\bRAM\b"),
    "ssd": ("technical", "product", True, r"\bSSD\b"),
    "warranty": ("technical", "product", True, r"bảo hành"),
    "energy_label": ("technical", "certificate", False, r"tiết kiệm năng lượng"),
}
_TRIGGER = re.compile(r"tối thiểu|tối đa|không quá|\bphải\b|\bcó\b|\bnộp\b|\bưu tiên\b|đã hoàn thành", re.I)
_OPTIONAL = re.compile(r"ưu tiên|khuyến khích|không bắt buộc", re.I)
_AMOUNT = re.compile(r"(\d+(?:[.,]\d+)?)\s*(tỷ VND|tỷ đồng|tỷ|GB|TB|tháng|năm)(?!\w)", re.I)
_EXPIRY = re.compile(
    r"(?:hiệu lực|giá trị)\s+(?:đến|tới)(?:\s+hết)?(?:\s+ngày)?\s*(\d{1,2})(?:/|-|\s+tháng\s+)(\d{1,2})(?:/|-|\s+năm\s+)(\d{4})", re.I)


def _amount(text: str) -> tuple[float | int | None, str | None]:
    found = _AMOUNT.search(text)
    if not found:
        return None, None
    value, unit = float(found[1].replace(",", ".")), found[2].lower()
    if unit.startswith("tỷ"):
        unit = "tỷ VND"
    elif unit == "tb":
        value, unit = value * 1024, "GB"
    elif unit == "năm":
        value, unit = value * 12, "tháng"
    elif unit == "gb":
        unit = "GB"
    return (int(value) if value == int(value) else value), unit


def _sentences(page: str) -> list[str]:
    return [s.strip(" .;:-•") for s in re.split(r"(?<=[.;:])\s+|\s[•]\s", " ".join(page.split())) if s.strip()]


def requirements(pages: list[str]) -> list[dict]:
    """Trả yêu cầu dạng mà pipeline.extract nhận. Mỗi điều kiện chỉ lấy lần xuất hiện đầu tiên."""
    rows, seen = [], set()
    for number, page in enumerate(pages, 1):
        for sentence in _sentences(page):
            if not _TRIGGER.search(sentence):
                continue
            for attribute, (kind, _, numeric, pattern) in ATTRIBUTES.items():
                if not re.search(pattern, sentence, re.I):
                    continue
                value, unit = _amount(sentence) if numeric else (None, None)
                key = (attribute, value)
                if key in seen:
                    break
                seen.add(key)
                operator = "exists" if not numeric else "lte" if re.search(r"tối đa|không quá", sentence, re.I) else "gte"
                rows.append({"text": sentence, "type": kind, "attribute": attribute, "operator": operator, "value": value,
                             "unit": unit, "mandatory": not _OPTIONAL.search(sentence), "page": number, "quote": sentence})
                break
    return rows


def is_tender_document(pages: list[str]) -> bool:
    return bool(re.search(r"hồ sơ mời thầu|E-HSMT|\bHSMT\b", " ".join(pages[:5]), re.I))


def company_document(pages: list[str], filename: str, company: str) -> dict:
    """Gợi ý thông tin cho một tài liệu doanh nghiệp, kèm các điểm người dùng cần kiểm tra."""
    text = " ".join(" ".join(pages).split())
    hits = [(m.start(), a) for a, (*_, pattern) in ATTRIBUTES.items() if (m := re.search(pattern, text, re.I))]
    attribute = min(hits)[1] if hits else None
    kind, numeric = (ATTRIBUTES[attribute][1], ATTRIBUTES[attribute][2]) if attribute else ("other", False)
    value, unit = _amount(text) if numeric else (None, None)
    valid_until, notes = None, []
    if found := _EXPIRY.search(text):
        try:
            valid_until = date(int(found[3]), int(found[2]), int(found[1])).isoformat()
        except ValueError:
            notes.append("Ngày hết hạn trong tài liệu không hợp lệ")
    if not attribute:
        notes.append("Chưa nhận ra loại tài liệu")
    if kind == "certificate" and not valid_until:
        notes.append("Chưa tìm thấy ngày hết hạn")
    if valid_until and valid_until < date.today().isoformat():
        notes.append("Tài liệu đã hết hạn")
    if company.lower() not in text.lower():
        notes.append(f"Không thấy tên {company} trong tài liệu")
    if numeric and value is None:
        notes.append("Chưa tìm thấy giá trị")
    return {"name": re.sub(r"\.pdf$", "", filename, flags=re.I), "type": kind, "attribute": attribute, "value": value,
            "unit": unit, "valid_until": valid_until, "notes": notes}
