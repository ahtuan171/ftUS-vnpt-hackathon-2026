"""Trang scan đi qua OCR và luôn phải soát tay. Dùng OCR giả, không cần cài PaddleOCR."""

import sys
from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.server.main import app
from engine.extract import ocr
from engine.extract.ocr import OcrText
from engine.extract.pipeline import extract, read_pages
from tests.test_workflow import analyse, stage

LONG = "RAM toi thieu 16 GB. " * 5
OCR_TEXT = "Bảo hành tối thiểu 36 tháng"


def text_page(text):
    page = PdfWriter().add_blank_page(595, 842)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                             NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
    stream = DecodedStreamObject()
    stream.set_data(f"BT /F1 9 Tf 40 780 Td ({text}) Tj ET".encode())
    page[NameObject("/Contents")] = stream
    return page


def scan_page(overlay=None):
    image = Image.new("RGB", (595, 842), "white")
    image.paste("black", (100, 100, 400, 120))
    buffer = BytesIO()
    image.save(buffer, "PDF")
    page = PdfWriter(clone_from=buffer).pages[0]
    if overlay:
        page.merge_page(text_page(overlay))
    return page


def blank_page():
    return PdfWriter().add_blank_page(595, 842)


def pdf(*pages):
    writer = PdfWriter()
    for page in pages:
        writer.add_page(page)
    buffer = BytesIO()
    writer.write(buffer)
    buffer.seek(0)
    return buffer


@pytest.fixture
def calls(monkeypatch):
    seen = []
    monkeypatch.setattr(ocr, "recognize", lambda image: seen.append(image) or OCR_TEXT)
    return seen


@pytest.mark.parametrize(
    "page, uses_ocr",
    [
        (lambda: text_page(LONG), False),
        (lambda: text_page("CHUONG III"), False),  # trang ngắn nhưng là chữ thật
        (blank_page, False),
        (scan_page, True),
        (lambda: scan_page("Trang 5"), True),  # bản scan chỉ có số trang là chữ thật
        (lambda: scan_page(LONG), False),  # bản scan đã có sẵn lớp chữ
    ],
)
def test_only_scanned_pages_use_ocr(calls, page, uses_ocr):
    second = read_pages(pdf(text_page(LONG), page()))[1]
    assert (len(calls), isinstance(second, OcrText)) == (int(uses_ocr), uses_ocr)
    assert not uses_ocr or second == OCR_TEXT


def test_ocr_rows_always_need_review(calls):
    pages = read_pages(pdf(text_page(LONG), scan_page()))
    draft = {"text": "x", "type": "technical", "attribute": "ram", "operator": "gte", "value": 16, "unit": "GB",
             "mandatory": True, "page": 1, "quote": "RAM toi thieu 16 GB"}

    class Fake:
        def extract_requirements(self, pages):
            return [draft, draft | {"page": 2, "quote": OCR_TEXT}]

    assert [r["needs_review"] for r in extract(pages, "T1", "a.pdf", Fake())] == [False, True]


def test_scan_with_nothing_readable_is_rejected(monkeypatch):
    monkeypatch.setattr(ocr, "recognize", lambda image: " \n")
    with pytest.raises(ValueError, match="không có chữ"):
        read_pages(pdf(scan_page()))


def test_missing_paddleocr_names_the_page(monkeypatch):
    monkeypatch.setitem(sys.modules, "paddleocr", None)
    ocr._engine.cache_clear()
    api = TestClient(app)
    api.post("/api/reset")
    up = lambda *pages: api.post("/api/files", files={"file": ("a.pdf", pdf(*pages))})
    run = analyse(api, "T1", [up(text_page(LONG), scan_page()).json()["id"]])
    assert stage(run, "text")["status"] == "attention" and "a.pdf trang 2" in stage(run, "text")["detail"]
    alone = up(scan_page())
    assert alone.status_code == 422 and "bản scan" in alone.json()["detail"]
    api.post("/api/reset")


def test_ocr_tables_become_quotable_lines():
    markdown = (
        "## Yêu cầu kỹ thuật\n\nĐộ trễ < 5 ms, R&amp;D\n\n<table border=1><tr><td style='a'>STT</td><td>Yêu cầu</td></tr>"
        "<tr><td>1</td><td>≥ 16 GB</td></tr></table>"
    )
    assert ocr.plain_text(markdown) == "Yêu cầu kỹ thuật\n\nĐộ trễ < 5 ms, R&D\n\nSTT | Yêu cầu\n1 | ≥ 16 GB"
