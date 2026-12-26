"""PDF -> văn bản từng trang (trang scan qua OCR) -> provider -> kiểm tra trích dẫn -> requirements.json.

Chạy trước cho 1 HSMT (in ra màn hình để soát tay, không ghi đè demo/data):
    uv run python -m engine.extract.pipeline HSMT_T1.pdf --tender T1
"""

import argparse
import json
import re
import unicodedata
from io import BytesIO
from pathlib import Path
from typing import BinaryIO

from pypdf import PdfReader

from .normalize import normalize_attribute, normalize_quantity
from .ocr import OcrNotReady, OcrText, UnreadScan, fill_scanned_pages
from .provider import Provider, get_provider

FIELDS = ("text", "type", "attribute", "operator", "value", "unit", "mandatory", "page", "quote")
OPERATORS = {"gte", "lte", "eq", "exists"}


def _join_marks(text: str) -> str:
    """PDF tiếng Việt hay tách dấu khỏi chữ ("tri ̣" thay vì "trị"), làm câu gốc không khớp."""
    return unicodedata.normalize("NFC", re.sub(r"[ \t]+(?=[\u0300-\u036f])", "", text))


def read_pages(source: BinaryIO | Path) -> list[str]:
    """Trang đọc bằng OCR trả về dạng `OcrText`, để `extract` biết mà gắn "Cần xem lại"."""
    pdf = source.read_bytes() if isinstance(source, Path) else source.read()
    pages = fill_scanned_pages(pdf, [_join_marks(page.extract_text() or "") for page in PdfReader(BytesIO(pdf)).pages])
    if not any(p.strip() for p in pages):
        if any(isinstance(p, UnreadScan) for p in pages):
            raise OcrNotReady("PDF là bản scan, máy chủ chưa cài PaddleOCR (chạy `make setup-ocr`)")
        raise ValueError("không có chữ, kể cả sau khi OCR")
    return pages


def _normalize(text: str) -> str:
    return " ".join(unicodedata.normalize("NFC", text).split())


def quote_in_page(quote: str, page: int | None, pages: list[str]) -> bool:
    """Trích dẫn phải có thật trên đúng trang; chỉ bỏ qua khác biệt khoảng trắng."""
    if not quote or not isinstance(page, int) or not 1 <= page <= len(pages):
        return False
    return _normalize(quote) in _normalize(pages[page - 1])


def extract(pages: list[str], tender_id: str, document: str, provider: Provider) -> list[dict]:
    rows = []
    for n, draft in enumerate(provider.extract_requirements(pages), 1):
        row = {"id": f"{tender_id}-X{n:02}", "tender_id": tender_id, "document": document}
        row |= {f: draft.get(f) for f in FIELDS}
        row["attribute"] = normalize_attribute(row["attribute"])
        row["value"], row["unit"] = normalize_quantity(row["value"], row["unit"])
        # "exists" mà có giá trị thì AI có thể đã bỏ sót ngưỡng.
        value_unclear = draft.get("value") is not None if row["operator"] == "exists" else row["value"] is None
        row["needs_review"] = (
            value_unclear
            or row["operator"] not in OPERATORS
            or not isinstance(row["mandatory"], bool)
            or not quote_in_page(row["quote"], row["page"], pages)
            # OCR đọc sai thì trích dẫn vẫn khớp với chữ OCR, nên phải soát với ảnh gốc.
            or isinstance(pages[row["page"] - 1], OcrText)
        )
        # Không rõ có bắt buộc hay không thì coi là bắt buộc, để không bỏ sót điều kiện loại.
        row["mandatory"] = row["mandatory"] if isinstance(row["mandatory"], bool) else True
        if row["operator"] not in OPERATORS:
            row["operator"], row["value"] = "eq", None  # luật sẽ kết luận "Không so sánh được"
        rows.append(row)
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("--tender", required=True)
    args = parser.parse_args()
    result = extract(read_pages(args.pdf), args.tender, args.pdf.name, get_provider())
    print(json.dumps(result, ensure_ascii=False, indent=2))
