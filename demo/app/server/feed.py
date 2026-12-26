"""Kho tin mời thầu: lưu trong SQLite nên còn nguyên khi khởi động lại hay đặt lại dữ liệu demo.

Khóa là (nguồn, mã tin): tin đã có thì cập nhật, không tạo bản trùng.
"""

import json
import logging
import os
import sqlite3
import threading
from contextlib import asynccontextmanager, closing
from datetime import date, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field, StringConstraints

from engine import discovery

from . import workflow
from .state import DATA_DIR, state

router = APIRouter(prefix="/api/discovery")
DB_FILE = DATA_DIR / "discovery.db"
SYNC_EVERY = timedelta(hours=6)
COOLDOWN = timedelta(minutes=1)  # link demo ai cũng mở được, tránh gọi dồn vào nguồn
MAX_CSV_BYTES = 1024 * 1024
FIELDS = ("source", "source_id", "code", "title", "buyer", "country", "kind", "notice_type", "language", "budget",
          "published", "deadline", "url", "summary")
WATCHED = {"title": "tên gói", "deadline": "hạn nộp", "budget": "giá gói thầu"}
_syncing = threading.Lock()
_log = logging.getLogger(__name__)

SCHEMA = f"""
CREATE TABLE IF NOT EXISTS notice (
  {", ".join(f"{f} TEXT" for f in FIELDS)},
  first_seen TEXT NOT NULL, changed_at TEXT, changes TEXT, withdrawn INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (source, source_id));
CREATE TABLE IF NOT EXISTS sync (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, ok INTEGER NOT NULL, added INTEGER, changed INTEGER, total INTEGER, error TEXT);
CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


def _open():
    db = sqlite3.connect(DB_FILE, timeout=15)
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    return closing(db)


def _now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def save(db: sqlite3.Connection, notices: list[dict], complete_source: str | None = None) -> dict:
    """complete_source: nguồn đã lấy đủ, nên tin còn hạn mà vắng mặt là tin đã bị gỡ."""
    now, added, changed = _now(), 0, 0
    with db:
        for n in notices:
            old = db.execute("SELECT * FROM notice WHERE source = ? AND source_id = ?", (n["source"], n["source_id"])).fetchone()
            values = [n[f] for f in FIELDS]
            if old is None:
                db.execute(f"INSERT INTO notice ({', '.join(FIELDS)}, first_seen) VALUES ({', '.join('?' * len(FIELDS))}, ?)", [*values, now])
                added += 1
                continue
            db.execute(f"UPDATE notice SET {', '.join(f'{f} = ?' for f in FIELDS)}, withdrawn = 0 WHERE source = ? AND source_id = ?",
                       [*values, n["source"], n["source_id"]])
            if diff := [{"field": label, "old": old[f], "new": n[f]} for f, label in WATCHED.items() if old[f] != n[f]]:
                db.execute("UPDATE notice SET changed_at = ?, changes = ? WHERE source = ? AND source_id = ?",
                           (now, json.dumps(diff, ensure_ascii=False), n["source"], n["source_id"]))
                changed += 1
        if complete_source:
            seen = {n["source_id"] for n in notices}
            rows = db.execute("SELECT source_id FROM notice WHERE source = ? AND deadline >= ?", (complete_source, date.today().isoformat()))
            gone = [(complete_source, r["source_id"]) for r in rows if r["source_id"] not in seen]
            db.executemany("UPDATE notice SET withdrawn = 1 WHERE source = ? AND source_id = ?", gone)
    return {"added": added, "changed": changed, "total": len(notices)}


def sync() -> dict:
    """Lỗi thì giữ nguyên dữ liệu cũ và ghi lại lý do."""
    with _open() as db:
        try:
            notices, complete = discovery.fetch_world_bank(date.today())
            result = save(db, notices, "world_bank" if complete else None) | {"ok": True, "error": None}
        except discovery.SourceError as e:
            result = {"ok": False, "added": None, "changed": None, "total": None, "error": str(e)}
        with db:
            db.execute("INSERT INTO sync (at, ok, added, changed, total, error) VALUES (:at, :ok, :added, :changed, :total, :error)",
                       result | {"at": _now()})
    return result


def _last(db, only_ok=False):
    row = db.execute(f"SELECT * FROM sync {'WHERE ok = 1' if only_ok else ''} ORDER BY id DESC LIMIT 1").fetchone()
    return dict(row) | {"ok": bool(row["ok"])} if row else None


def _recent(row, span: timedelta) -> bool:
    return row is not None and datetime.now() - datetime.fromisoformat(row["at"]) < span


def _auto_sync(stop: threading.Event):
    while not stop.is_set():
        try:
            with _open() as db:
                due = not _recent(_last(db, only_ok=True), SYNC_EVERY)
            if due and _syncing.acquire(blocking=False):
                try:
                    sync()
                finally:
                    _syncing.release()
        except Exception:  # vòng lặp nền không được chết vì một lần lỗi
            _log.exception("Đồng bộ tin mời thầu bị lỗi")
        stop.wait(1800)


@asynccontextmanager
async def lifespan(_app):
    stop = threading.Event()
    if os.environ.get("DISCOVERY_SYNC") != "off":
        threading.Thread(target=_auto_sync, args=(stop,), daemon=True).start()
    yield
    stop.set()


def _profile(db) -> dict:
    row = db.execute("SELECT value FROM setting WHERE key = 'profile'").fetchone()
    return json.loads(row["value"] if row else (DATA_DIR / "discovery_profile.json").read_text(encoding="utf-8"))


@router.get("")
def get_discovery():
    today = date.today()
    with _open() as db:
        profile = _profile(db)
        rows = [dict(r) for r in db.execute("SELECT * FROM notice WHERE deadline >= ? AND withdrawn = 0", (today.isoformat(),))]
        last, last_ok = _last(db), _last(db, only_ok=True)
    tracked = {t["source_key"]: t["id"] for t in state.tenders if t.get("source_key")}
    items = [r | discovery.screen(r, profile, today) | {
        "changes": json.loads(r["changes"]) if r["changes"] else [],
        "is_new": _recent({"at": r["first_seen"]}, timedelta(days=1)),
        "tracked_as": tracked.get(f"{r['source']}:{r['source_id']}")} for r in rows]
    return {"items": sorted(items, key=discovery.sort_key), "profile": profile, "last_sync": last,
            "last_success": last_ok["at"] if last_ok else None, "syncing": _syncing.locked()}


@router.post("/sync")
def post_sync():
    if not _syncing.acquire(blocking=False):
        raise HTTPException(409, "Đang cập nhật, vui lòng đợi")
    try:
        with _open() as db:
            if _recent(_last(db), COOLDOWN):
                raise HTTPException(429, "Vừa cập nhật xong, thử lại sau một phút")
        result = sync()
    finally:
        _syncing.release()
    if not result["ok"]:
        raise HTTPException(502, f"Chưa cập nhật được: {result['error']}. Danh sách cũ vẫn được giữ.")
    return result


@router.get("/template")
def get_template():
    return Response("\ufeff" + discovery.CSV_TEMPLATE, media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="mau-nhap-goi-thau.csv"'})


@router.post("/import")
def post_import(file: UploadFile):
    data = file.file.read(MAX_CSV_BYTES + 1)
    if len(data) > MAX_CSV_BYTES:
        raise HTTPException(413, "File vượt quá 1 MB")
    try:
        notices = discovery.read_csv(data)
    except ValueError as e:
        raise HTTPException(422, str(e))
    today = date.today().isoformat()
    with _open() as db:
        return save(db, notices) | {"expired": sum(n["deadline"] < today for n in notices)}


Word = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]


class Profile(BaseModel):
    products: list[Word] = Field(min_length=1, max_length=50)
    related: list[Word] = Field(max_length=50)
    markets: list[Word] = Field(min_length=1, max_length=50)


@router.put("/profile")
def put_profile(body: Profile):
    with _open() as db, db:
        db.execute("INSERT INTO setting VALUES ('profile', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                   (body.model_dump_json(),))
    return body


@router.post("/{source}/{source_id:path}/track")
def post_track(source: str, source_id: str):
    """Đưa tin vào danh sách cơ hội để tải HSMT và phân tích. Bấm lại thì trả về gói đã có."""
    with _open() as db:
        row = db.execute("SELECT * FROM notice WHERE source = ? AND source_id = ?", (source, source_id)).fetchone()
    if not row:
        raise HTTPException(404, "Không tìm thấy tin mời thầu")
    if row["deadline"] < date.today().isoformat() or row["withdrawn"]:
        raise HTTPException(409, "Tin này đã hết hạn hoặc đã bị gỡ")
    key = f"{source}:{source_id}"
    with workflow.lock:
        existing = next((t for t in state.tenders if t.get("source_key") == key), None)
        return existing or workflow.add_tender(row["title"][:200], row["deadline"], row["code"], row["buyer"],
                                               source_key=key, source_url=row["url"])
