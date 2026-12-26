"""Lưu trạng thái làm việc vào SQLite để khởi động lại server không mất gói, tài liệu và phê duyệt.

Dữ liệu mẫu vẫn nằm trong demo/data; ở đây chỉ giữ trạng thái hiện tại và file người dùng tải lên.
"""

import json
import logging
import sqlite3
import threading
from contextlib import closing
from datetime import datetime

from engine.extract.ocr import OcrText, UnreadScan

from . import workflow
from .state import DATA_DIR, state

DB_FILE = DATA_DIR / "workspace.db"
FORMAT = 1  # đổi cấu trúc trạng thái thì tăng số này
FIELDS = ("tenders", "requirements", "matches", "base_tasks", "reuse", "company", "catalog", "package", "reviews", "runs", "activity", "remedies",
          "portfolio", "outputs", "applicability", "results", "timelogs", "bids", "rejected", "clusters", "efforts", "supply", "profits", "checks")
# Trang OCR phải giữ nguyên loại, nếu không trích dẫn từ bản scan sẽ được tin như chữ gốc.
PAGE_KINDS = {"text": str, "ocr": OcrText, "unread": UnreadScan}
SCHEMA = """
CREATE TABLE IF NOT EXISTS workspace (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS upload (id TEXT PRIMARY KEY, name TEXT NOT NULL, tender_id TEXT, pages TEXT, data BLOB NOT NULL);
"""
_saving = threading.Lock()
_log = logging.getLogger(__name__)


def _open():
    db = sqlite3.connect(DB_FILE, timeout=15)
    db.executescript(SCHEMA)
    return closing(db)


def _dump_pages(pages) -> str | None:
    kind = lambda p: next((k for k, cls in PAGE_KINDS.items() if type(p) is cls), "text")
    return None if pages is None else json.dumps([[kind(p), str(p)] for p in pages], ensure_ascii=False)


def _load_pages(text: str | None) -> list[str] | None:
    return None if text is None else [PAGE_KINDS[kind](p) for kind, p in json.loads(text)]


def save():
    with _saving:  # lần lưu sau luôn ghi sau, không đè bằng trạng thái cũ hơn
        with workflow.lock:
            values = {k: getattr(state, k) for k in FIELDS} | {
                "format": FORMAT, "scope": {k: sorted(v) for k, v in state.scope.items()},
                "approved_reuse": state.approved_reuse and [state.approved_reuse[0], sorted(state.approved_reuse[1])]}
            rows = [(k, json.dumps(v, ensure_ascii=False)) for k, v in values.items()]
            uploads = {f["id"]: f for f in state.files.values() if not f["sample"]}
        with _open() as db, db:
            db.executemany("INSERT INTO workspace VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", rows)
            stored = dict(db.execute("SELECT id, data FROM upload"))
            # So cả nội dung: đặt lại dữ liệu rồi tải file khác thì mã F1 được dùng lại.
            stale = [i for i, data in stored.items() if i not in uploads or uploads[i]["data"] != data]
            db.executemany("DELETE FROM upload WHERE id = ?", [(i,) for i in stale])
            db.executemany("INSERT INTO upload (id, name, tender_id, pages, data) VALUES (?, ?, ?, ?, ?)",
                           [(i, f["name"], f["tender_id"], _dump_pages(f["pages"]), f["data"]) for i, f in uploads.items()
                            if i not in stored or i in stale])


def load():
    """Chưa từng lưu thì giữ dữ liệu mẫu. Bản lưu không đọc được thì cất sang file khác, không xóa."""
    if not DB_FILE.is_file():
        return
    try:
        with _open() as db:
            values = {k: json.loads(v) for k, v in db.execute("SELECT key, value FROM workspace")}
            uploads = db.execute("SELECT id, name, tender_id, pages, data FROM upload").fetchall()
        if not values:
            return
        if values["format"] != FORMAT:
            raise ValueError(f"bản lưu dùng định dạng {values['format']}")
        files = {i: {"id": i, "name": name, "tender_id": tender, "pages": _load_pages(pages), "data": data, "sample": False}
                 for i, name, tender, pages, data in uploads}
        found = {k: values[k] for k in FIELDS if k in values}  # trường mới thêm thì giữ giá trị ban đầu
        scope = {k: set(v) for k, v in values["scope"].items()}
        approved = values["approved_reuse"] and (values["approved_reuse"][0], set(values["approved_reuse"][1]))
    except (ValueError, KeyError, sqlite3.DatabaseError) as e:
        backup = DB_FILE.with_name(f"{DB_FILE.name}.{datetime.now():%Y%m%d-%H%M%S}.bak")
        DB_FILE.rename(backup)
        _log.warning("Không dùng được dữ liệu đã lưu (%s), đã cất vào %s", e, backup.name)
        return
    with workflow.lock:
        state.reset()
        for key, value in found.items():
            setattr(state, key, value)
        state.scope, state.approved_reuse = scope, approved
        state.files |= files
        state.reload_sample_files()
        state.rebuild_tasks()
