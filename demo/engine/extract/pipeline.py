"""PDF -> văn bản từng trang (trang scan qua OCR) -> provider -> kiểm tra trích dẫn -> requirements.json.

Chạy trước cho 1 HSMT (in ra màn hình để soát tay, không ghi đè demo/data):
    uv run --env-file .env python -m engine.extract.pipeline HSMT_T1.pdf --tender T1
"""

import argparse
import json
import logging
from io import BytesIO
from pathlib import Path
from typing import BinaryIO

from pypdf import PdfReader

from .normalize import normalize_attribute, normalize_quantity
from .ocr import OcrText, fill_scanned_pages
from .provider import Provider, get_provider

FIELDS = ("text", "type", "attribute", "operator", "value", "unit", "mandatory", "page", "quote")
OPERATORS = {"gte", "lte", "eq", "exists"}


def read_pages(source: BinaryIO | Path) -> list[str]:
    """Trang đọc bằng OCR trả về dạng `OcrText`, để `extract` biết mà gắn "Cần xem lại"."""
    pdf = source.read_bytes() if isinstance(source, Path) else source.read()
    pages = fill_scanned_pages(pdf, [page.extract_text() or "" for page in PdfReader(BytesIO(pdf)).pages])
    if not any(p.strip() for p in pages):
        raise ValueError("không có chữ, kể cả sau khi OCR")
    return pages


def _normalize(text: str) -> str:
    return " ".join(text.split())


def quote_in_page(quote: str, page: int | None, pages: list[str]) -> bool:
    """Trích dẫn phải có thật trên đúng trang; chỉ bỏ qua khác biệt khoảng trắng."""
    if not quote or not isinstance(page, int) or not 1 <= page <= len(pages):
        return False
    return _normalize(quote) in _normalize(pages[page - 1])


def check_draft(draft: dict, pages: list[str]) -> dict:
    """Chuẩn hóa một yêu cầu AI trả về và đánh dấu "Cần xem lại". `mandatory` là None nếu không rõ."""
    row = {f: draft.get(f) for f in FIELDS}
    row["attribute"] = normalize_attribute(row["attribute"])
    row["value"], row["unit"] = normalize_quantity(row["value"], row["unit"])
    row["mandatory"] = row["mandatory"] if isinstance(row["mandatory"], bool) else None
    # "exists" mà có giá trị thì AI có thể đã bỏ sót ngưỡng.
    value_unclear = draft.get("value") is not None if row["operator"] == "exists" else row["value"] is None
    row["needs_review"] = (
        value_unclear
        or row["operator"] not in OPERATORS
        or row["mandatory"] is None
        or not quote_in_page(row["quote"], row["page"], pages)
        # OCR đọc sai thì trích dẫn vẫn khớp với chữ OCR, nên phải soát với ảnh gốc.
        or isinstance(pages[row["page"] - 1], OcrText)
    )
    return row


def extract(pages: list[str], tender_id: str, document: str, provider: Provider) -> list[dict]:
    rows = []
    for n, draft in enumerate(provider.extract_requirements(pages), 1):
        row = {"id": f"{tender_id}-X{n:02}", "tender_id": tender_id, "document": document} | check_draft(draft, pages)
        # Không rõ có bắt buộc hay không thì coi là bắt buộc, để không bỏ sót điều kiện loại.
        row["mandatory"] = True if row["mandatory"] is None else row["mandatory"]
        if row["operator"] not in OPERATORS:
            row["operator"], row["value"] = "eq", None  # luật sẽ kết luận "Không so sánh được"
        rows.append(row)
    return rows


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")  # ra stderr: thời gian, token, chi phí
    logging.getLogger("httpx").setLevel(logging.WARNING)
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--tender", required=True)
    args = parser.parse_args()
    result = extract(read_pages(args.pdf), args.tender, args.pdf.name, get_provider())
    print(json.dumps(result, ensure_ascii=False, indent=2))
