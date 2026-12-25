"""Đưa giá trị AI trả về cùng dạng số, đơn vị và tên thuộc tính với `data/company.json`.

Không chắc thì trả None để người soát, không đoán.
"""

import math
import re
import unicodedata
from decimal import Decimal

_MONEY = {"": Decimal("1e-9"), "triệu": Decimal("0.001"), "tỷ": Decimal(1), "tỉ": Decimal(1)}
# tên viết thường -> (đơn vị chuẩn, hệ số nhân)
_UNITS = {
    "mb": ("GB", Decimal(1) / 1024),
    "gb": ("GB", Decimal(1)),
    # 1024 chứ không phải 1000: yêu cầu tối thiểu được hiểu chặt hơn, không báo Đạt nhầm.
    "tb": ("GB", Decimal(1024)),
    "tháng": ("tháng", Decimal(1)),
    "năm": ("tháng", Decimal(12)),
    **{
        f"{scale} {currency}".strip(): ("tỷ VND", factor)
        for scale, factor in _MONEY.items()
        for currency in ("", "đồng", "đ", "vnd", "vnđ")
        if scale or currency
    },
}


def _lookup(unit: str) -> tuple[str, Decimal] | None:
    key = " ".join(unicodedata.normalize("NFC", unit).casefold().split()).strip(" .")
    return _UNITS.get(key)


def _parse(text: str) -> Decimal | None:
    """Đọc số viết kiểu Việt Nam: dấu chấm ngăn nghìn, dấu phẩy thập phân."""
    if re.fullmatch(r"[1-9]\d{0,2}([. ]\d{3})+(,\d+)?", text):
        return Decimal(re.sub(r"[. ]", "", text).replace(",", "."))
    if re.fullmatch(r"[1-9]\d{0,2}(,\d{3}){2,}(\.\d+)?|[1-9]\d{0,2},\d{3}\.\d+", text):
        return Decimal(text.replace(",", ""))
    if re.fullmatch(r"[1-9]\d{0,2},\d{3}", text):
        return None  # "1,500" có thể là 1,5 hoặc 1500
    if re.fullmatch(r"\d+([.,]\d+)?", text):
        return Decimal(text.replace(",", "."))
    return None


def normalize_quantity(value, unit: str | None) -> tuple[int | float | None, str | None]:
    """`("3", "năm")` -> `(36, "tháng")`. Đơn vị lạ thì giữ nguyên, luật sẽ báo "Không so sánh được"."""
    unit = unit.strip() or None if isinstance(unit, str) else None
    known = _lookup(unit) if unit else None
    number = None
    if isinstance(value, str):
        # Tách "16 GB" thành số và đơn vị.
        digits, suffix = re.fullmatch(r"([\d., ]*)(.*)", " ".join(value.split()), re.S).groups()
        number = _parse(digits.strip())
        if suffix:
            found = _lookup(suffix)
            if found is None or (unit and found != known):
                number = None
            elif unit is None:
                known = found
    elif isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value):
        number = Decimal(str(value))
    if known:
        unit = known[0]
        number = None if number is None else number * known[1]
    if number is None:
        return None, unit
    return int(number) if number == number.to_integral_value() else float(number), unit


def normalize_attribute(name) -> str | None:
    """`"ISO 27001"` -> `"iso_27001"`."""
    if not isinstance(name, str):
        return None
    plain = unicodedata.normalize("NFKD", name.casefold().replace("đ", "d"))
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "_", plain).strip("_") or None
