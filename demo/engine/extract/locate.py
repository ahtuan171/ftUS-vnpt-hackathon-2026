"""Tìm vị trí một đoạn chữ trên trang PDF và vẽ trang thành ảnh, để giao diện tô sáng đúng chỗ trong tài liệu gốc.

Chỉ tìm đoạn có thật trên trang. Không thấy thì trả danh sách ô rỗng, không đoán vị trí.
"""

import unicodedata
from io import BytesIO

import pypdfium2 as pdfium

from .ocr import _lock

RENDER_SCALE = 2  # 144 DPI, đủ nét trên màn hình


def _squash(chars: list[str]) -> tuple[str, list[int]]:
    """Bỏ khoảng trắng và ghép dấu rời, kèm vị trí của từng ký tự trong chuỗi gốc."""
    text, at = [], []
    for i, c in enumerate(chars):
        if not c.strip() or c in "\x00\ufffe":
            continue
        if text and unicodedata.combining(c):
            text[-1] = unicodedata.normalize("NFC", text[-1] + c)
        else:
            text.append(unicodedata.normalize("NFC", c))
            at.append(i)
    # Cụm không ghép được thành một ký tự thì chỉ giữ ký tự đầu, để chuỗi và vị trí luôn dài bằng nhau.
    return "".join(c[0].lower()[0] for c in text), at


def _boxes(page: pdfium.PdfPage, needle: str) -> list[list[float]]:
    """Mỗi dòng một ô [trái, trên, rộng, cao], tính theo tỉ lệ của trang."""
    wanted, _ = _squash(list(needle))
    if not wanted or page.get_rotation():
        return []
    text = page.get_textpage()
    raw = [chr(pdfium.raw.FPDFText_GetUnicode(text, i)) for i in range(text.count_chars())]
    have, at = _squash(raw)
    start = have.find(wanted)
    if start < 0:
        return []
    width, height = page.get_size()
    lines: list[list[float]] = []
    for i in at[start:start + len(wanted)]:
        left, bottom, right, top = text.get_charbox(i, loose=True)
        if right <= left or top <= bottom:
            continue
        line = lines[-1] if lines else None
        if line and min(top, line[3]) - max(bottom, line[1]) > 0.5 * min(top - bottom, line[3] - line[1]):
            lines[-1] = [min(left, line[0]), min(bottom, line[1]), max(right, line[2]), max(top, line[3])]
        else:
            lines.append([left, bottom, right, top])
    return [[round(l / width, 4), round(1 - t / height, 4), round((r - l) / width, 4), round((t - b) / height, 4)] for l, b, r, t in lines]


def find(pdf: bytes, needles: list[str], page: int | None = None) -> dict:
    """Thử lần lượt từng đoạn. `page` None: tìm trên cả tài liệu. Trả trang, tổng số trang, đoạn đã khớp và các ô."""
    with _lock:
        document = pdfium.PdfDocument(BytesIO(pdf))
        try:
            total = len(document)
            numbers = range(1, total + 1) if page is None else [page] if 1 <= page <= total else []
            for needle in needles:
                for n in numbers:
                    if boxes := _boxes(document[n - 1], needle):
                        return {"page": n, "total": total, "text": needle, "boxes": boxes}
            return {"page": page if numbers and page else None, "total": total, "text": None, "boxes": []}
        finally:
            document.close()


def render(pdf: bytes, page: int) -> bytes | None:
    with _lock:
        document = pdfium.PdfDocument(BytesIO(pdf))
        try:
            if not 1 <= page <= len(document):
                return None
            out = BytesIO()
            document[page - 1].render(scale=RENDER_SCALE).to_pil().convert("RGB").save(out, "PNG", optimize=True)
            return out.getvalue()
        finally:
            document.close()
