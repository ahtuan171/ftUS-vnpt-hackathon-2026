"""Tìm gói thầu từ nguồn ngoài và lọc sơ bộ theo ngành hàng của công ty.

Nguồn tự động: API công khai của World Bank (dữ liệu CC BY 4.0). Cổng đấu thầu quốc gia yêu cầu reCAPTCHA
cho mỗi lượt tìm nên không lấy tự động; gói trong nước nhập bằng file CSV.

Lọc sơ bộ chỉ dựa vào tin mời thầu, không dùng AI. Đạt hay chưa đạt phải chờ phân tích HSMT.
"""

import csv
import html
import io
import json
import re
import unicodedata
import urllib.parse
import urllib.request
from datetime import date, datetime

WB_API = "https://search.worldbank.org/api/v2/procnotices"
WB_PAGE = "https://projects.worldbank.org/en/projects-operations/procurement-detail/"
PAGE_SIZE = 100
MAX_PAGES = 20
MIN_DAYS = 14  # ít hơn thì khó kịp chuẩn bị hồ sơ
KINDS = {"GO": "goods", "CW": "works", "CS": "consulting", "NC": "services"}
COUNTRIES = {"Viet Nam": "Việt Nam", "Vietnam": "Việt Nam", "Lao People's Democratic Republic": "Lào", "Cambodia": "Campuchia"}
SUMMARY_CHARS = 1200


class SourceError(RuntimeError):
    """Không lấy được dữ liệu từ nguồn. Nội dung hiện được cho người dùng."""


# ---------- World Bank ----------

def _get(params: dict) -> dict:
    request = urllib.request.Request(f"{WB_API}?{urllib.parse.urlencode(params)}", headers={"User-Agent": "tender-demo/0.1"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            data = json.load(response)
    except (OSError, ValueError):
        raise SourceError("không kết nối được World Bank") from None
    if not isinstance(data, dict) or not isinstance(data.get("procnotices"), list):
        raise SourceError("World Bank trả về sai định dạng")
    return data


def _plain(markup: str) -> str:
    text = html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?is)<(script|style)\b.*?</\1>", " ", markup)))
    return " ".join(text.split())


def _from_world_bank(raw: dict) -> dict | None:
    """Không giữ tên, email, điện thoại người liên hệ: xem ở trang gốc."""
    text = lambda key: " ".join(str(raw.get(key) or "").split())
    try:
        deadline = date.fromisoformat(text("submission_deadline_date")[:10]).isoformat()
        published = datetime.strptime(text("noticedate"), "%d-%b-%Y").date().isoformat()
    except ValueError:
        return None
    title = text("bid_description") or text("project_name")
    if not re.fullmatch(r"\w+", text("id")) or not title:
        return None
    country = text("project_ctry_name") or text("contact_ctry_name")
    return {
        "source": "world_bank", "source_id": text("id"), "code": text("bid_reference_no") or None, "title": title,
        "buyer": text("contact_organization") or None, "country": COUNTRIES.get(country, country) or None,
        "kind": KINDS.get(text("procurement_group")), "notice_type": text("notice_type") or None, "language": text("notice_lang_name") or None,
        "budget": None, "published": published, "deadline": deadline, "url": WB_PAGE + text("id"),
        "summary": _plain(str(raw.get("notice_text") or ""))[:SUMMARY_CHARS] or None,
    }


def fetch_world_bank(today: date) -> tuple[list[dict], bool]:
    """Mọi tin còn hạn, và cho biết đã lấy đủ chưa (chưa đủ thì không được coi tin vắng mặt là đã gỡ)."""
    found, received, total = {}, 0, 0
    for page in range(MAX_PAGES):
        data = _get({"format": "json", "rows": PAGE_SIZE, "os": page * PAGE_SIZE, "deadline_strdate": today.isoformat()})
        try:
            total = int(data.get("total") or 0)
        except (TypeError, ValueError):
            raise SourceError("World Bank trả về sai định dạng") from None
        received += len(data["procnotices"])
        for raw in data["procnotices"]:
            notice = _from_world_bank(raw) if isinstance(raw, dict) else None
            if notice and notice["deadline"] >= today.isoformat():
                found[notice["source_id"]] = notice
        if received >= total or not data["procnotices"]:
            break
    return list(found.values()), received >= total


# ---------- File CSV ----------

CSV_COLUMNS = {
    "code": ("ma tbmt", "ma thong bao", "ma goi", "code"), "title": ("ten goi thau", "ten goi", "title", "name"),
    "buyer": ("ben moi thau", "chu dau tu", "buyer"), "country": ("quoc gia", "country"),
    "budget": ("gia goi thau", "gia tri", "budget"), "published": ("ngay dang", "published"),
    "deadline": ("han nop", "thoi diem dong thau", "deadline"), "url": ("link", "duong dan", "url"),
}
CSV_TEMPLATE = "Mã TBMT,Tên gói thầu,Bên mời thầu,Giá gói thầu,Ngày đăng,Hạn nộp,Link\n"
MAX_ROWS = 500


def _ascii(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text.casefold().replace("đ", "d"))
    return " ".join("".join(c for c in plain if not unicodedata.combining(c)).split())


def _date(text: str) -> str | None:
    found = re.match(r"(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)", text)
    parts = found.groups() if found else None
    if not parts and (found := re.search(r"(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?!\d)", text)):
        parts = found.groups()[::-1]
    try:
        return date(*map(int, parts)).isoformat() if parts else None
    except ValueError:
        return None


def read_csv(data: bytes) -> list[dict]:
    """Sai một dòng thì không nhận cả file, để người dùng sửa một lần."""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ValueError("File phải lưu dạng CSV UTF-8") from None
    first = text.partition("\n")[0]
    try:
        lines = list(csv.reader(io.StringIO(text), delimiter=max(",;\t", key=first.count)))
    except csv.Error:
        raise ValueError("Không đọc được file CSV") from None
    header = [_ascii(h) for h in lines[0]] if lines else []
    index = {field: next((i for i, h in enumerate(header) if h in names), None) for field, names in CSV_COLUMNS.items()}
    if missing := [name for field, name in (("code", "Mã TBMT"), ("title", "Tên gói thầu"), ("deadline", "Hạn nộp")) if index[field] is None]:
        raise ValueError("Thiếu cột: " + ", ".join(missing))
    rows, problems = {}, []
    for number, line in enumerate(lines[1:], 2):
        if not any(cell.strip() for cell in line):
            continue
        cell = lambda field: " ".join(line[index[field]].split()) if index[field] is not None and index[field] < len(line) else ""
        deadline, published, url = _date(cell("deadline")), _date(cell("published")), cell("url")
        if not cell("code") or len(cell("title")) < 3:
            problems.append(f"dòng {number} thiếu mã hoặc tên gói")
        elif not deadline:
            problems.append(f"dòng {number} có hạn nộp không hợp lệ")
        elif url and not re.match(r"https?://", url, re.I):
            problems.append(f"dòng {number} có link không hợp lệ")
        elif cell("code") in rows:
            problems.append(f"dòng {number} trùng mã {cell('code')}")
        else:
            rows[cell("code")] = {
                "source": "csv", "source_id": cell("code")[:100], "code": cell("code")[:50], "title": cell("title")[:500],
                "buyer": cell("buyer")[:300] or None, "country": COUNTRIES.get(cell("country"), cell("country")) or "Việt Nam",
                "kind": None, "notice_type": None, "language": None, "budget": cell("budget")[:100] or None,
                "published": published, "deadline": deadline, "url": url or None, "summary": None,
            }
    if problems:
        raise ValueError("; ".join(problems[:5]) + (f"; và {len(problems) - 5} dòng khác" if len(problems) > 5 else ""))
    if not rows:
        raise ValueError("File không có gói thầu nào")
    if len(rows) > MAX_ROWS:
        raise ValueError(f"Tối đa {MAX_ROWS} gói mỗi file")
    return list(rows.values())


# ---------- Lọc sơ bộ ----------

def _hits(title: str, words: list[str]) -> list[str]:
    title = unicodedata.normalize("NFC", title)
    return [w for w in words if re.search(rf"(?<!\w){re.escape(unicodedata.normalize('NFC', w))}s?(?!\w)", title, re.I)]


def screen(notice: dict, profile: dict, today: date) -> dict:
    """Mức gợi ý kèm lý do. `ok`: False là điểm cần kiểm tra, không phải kết luận bị loại."""
    products, related = _hits(notice["title"], profile["products"]), _hits(notice["title"], profile["related"])
    days = (date.fromisoformat(notice["deadline"]) - today).days
    reasons = []
    if products:
        reasons.append({"ok": True, "text": "Đúng mặt hàng công ty bán: " + ", ".join(products)})
    elif related:
        reasons.append({"ok": False, "text": "Lĩnh vực gần với công ty: " + ", ".join(related)})
    else:
        return {"level": "low", "reasons": [{"ok": False, "text": "Tên gói không có mặt hàng nào của công ty"}]}
    if notice["kind"] and notice["kind"] != "goods":
        reasons.append({"ok": False, "text": {"works": "Là gói xây lắp", "consulting": "Là gói tư vấn", "services": "Là gói dịch vụ"}[notice["kind"]]})
    if notice["country"] in profile["markets"]:
        reasons.append({"ok": True, "text": f"Trong thị trường của công ty: {notice['country']}"})
    else:
        reasons.append({"ok": False, "text": f"Ngoài thị trường của công ty: {notice['country'] or 'chưa rõ quốc gia'}"})
    reasons.append({"ok": True, "text": f"Còn {days} ngày để chuẩn bị"} if days >= MIN_DAYS
                   else {"ok": False, "text": f"Chỉ còn {days} ngày, khó kịp chuẩn bị hồ sơ"})
    return {"level": "high" if all(r["ok"] for r in reasons) else "medium", "reasons": reasons}


def sort_key(item: dict) -> tuple:
    """Mức gợi ý, rồi gói đúng mặt hàng, ít điểm cần kiểm tra, hạn gần hơn."""
    return ({"high": 0, "medium": 1, "low": 2}[item["level"]], not item["reasons"][0]["ok"],
            sum(not r["ok"] for r in item["reasons"]), item["deadline"], item["source_id"])
