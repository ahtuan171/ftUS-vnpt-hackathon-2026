"""Đọc các trang không có lớp chữ (bản scan) bằng PaddleOCR-VL.

Không dùng model nhận dạng nhỏ của PaddleOCR (PP-OCRv5/v6): bộ ký tự thiếu phần lớn chữ có dấu
tiếng Việt, "tối thiểu" thành "ti thiu" mà độ tin cậy vẫn cao.
"""

import html
import re
from functools import lru_cache
from io import BytesIO
from threading import Lock

import pypdfium2 as pdfium
from PIL import Image

MIN_CHARS = 50  # ít chữ hơn mức này thì xem có phải trang scan chỉ còn số trang, đầu trang không
MIN_IMAGE_COVERAGE = 0.5
RENDER_DPI = 200

_lock = Lock()  # pypdfium2 và model đều không chạy đa luồng được


class OcrNotReady(ValueError):
    """Có trang scan nhưng chưa cài PaddleOCR. Báo lỗi, không lặng lẽ bỏ qua trang."""


class OcrText(str):
    """Chữ do OCR đọc ra. Trích dẫn khớp với nó chưa chứng minh là khớp với bản gốc."""


def _image_coverage(page: pdfium.PdfPage) -> float:
    images = page.get_objects(filter=[pdfium.raw.FPDF_PAGEOBJ_IMAGE])
    area = sum((right - left) * (top - bottom) for left, bottom, right, top in (o.get_bounds() for o in images))
    return area / (page.get_width() * page.get_height())


def _scanned_image(page: pdfium.PdfPage, text: str) -> Image.Image | None:
    """Ảnh của trang nếu trang cần OCR, ngược lại None."""
    chars = sum(c.isalnum() for c in text)
    # Trang ngắn nhưng là chữ thật (trang bìa, tên chương) thì giữ nguyên.
    if chars >= MIN_CHARS or (chars and _image_coverage(page) < MIN_IMAGE_COVERAGE):
        return None
    image = page.render(scale=RENDER_DPI / 72).to_pil().convert("RGB")
    is_blank = all(low == high for low, high in image.getextrema())
    return None if is_blank else image


@lru_cache(maxsize=1)
def _engine():
    try:
        import torch
        from paddleocr import PaddleOCRVL
    except ImportError as e:
        raise OcrNotReady("chưa cài PaddleOCR, chạy `make setup-ocr`") from e
    return PaddleOCRVL(
        engine="transformers",
        device="gpu:0" if torch.cuda.is_available() else "cpu",
        use_doc_orientation_classify=False,
        use_doc_unwarping=False,
    )


def plain_text(markdown: str) -> str:
    """Bỏ thẻ HTML và dấu tiêu đề; mỗi hàng của bảng thành một dòng "a | b | c" để trích dẫn được."""
    text = re.sub(r"</t[dh]>\s*<t[dh]\b[^>]*>", " | ", markdown)
    text = re.sub(r"</tr>", "\n", text)
    text = re.sub(r"</?[a-zA-Z][^>]*>", "", text)
    return html.unescape(re.sub(r"^#+ +", "", text, flags=re.M)).strip()


def recognize(image: Image.Image) -> str:
    import numpy as np

    result = next(iter(_engine().predict(np.asarray(image)[:, :, ::-1])))  # PaddleOCR nhận BGR
    return plain_text(result.markdown["markdown_texts"])


class UnreadScan(str):
    """Trang scan chưa đọc được vì máy chưa cài PaddleOCR."""


def fill_scanned_pages(pdf: bytes, texts: list[str]) -> list[str]:
    """Thay văn bản của các trang scan bằng `OcrText`, giữ nguyên các trang còn lại.

    Chưa cài PaddleOCR thì trang scan thành `UnreadScan`, để nơi gọi báo rõ trang nào bị bỏ qua.
    """
    pages = list(texts)
    with _lock, pdfium.PdfDocument(BytesIO(pdf)) as document:
        for i, text in enumerate(texts):
            image = _scanned_image(document[i], text)
            if image is None:
                continue
            try:
                recognized = recognize(image)
            except OcrNotReady:
                pages[i] = UnreadScan(text)
                continue
            if recognized.strip():
                pages[i] = OcrText(recognized)
    return pages
