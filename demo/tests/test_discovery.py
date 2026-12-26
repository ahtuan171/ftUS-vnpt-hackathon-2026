"""Tin mời thầu: đọc nguồn, lưu không trùng, lọc sơ bộ, đưa vào danh sách cơ hội. Không gọi mạng."""

import sqlite3
from datetime import date, timedelta

import pytest

from app.server import feed
from engine import discovery
from tests.test_workflow import analyse, api, stage, upload  # noqa: F401

SOON = (date.today() + timedelta(days=30)).isoformat()
PROFILE = {"products": ["laptop", "máy tính"], "related": ["server"], "markets": ["Việt Nam"]}


def raw(number=1, **change):
    return {"id": f"OP{number}", "bid_description": "Supply of\nLaptops", "submission_deadline_date": f"{SOON}T00:00:00Z", "noticedate": "16-Dec-2026",
            "project_ctry_name": "Viet Nam", "procurement_group": "GO", "contact_organization": "Ministry", "contact_email": "a@b.c",
            "bid_reference_no": f"REF{number}", "notice_text": "<style>x{}</style><p>R&amp;D <b>16 GB</b></p>"} | change


@pytest.fixture
def bank(monkeypatch):
    box = {"rows": [raw()], "calls": 0, "error": None, "total": None}

    def get(params):
        box["calls"] += 1
        if box["error"]:
            raise discovery.SourceError(box["error"])
        part = box["rows"][params["os"]:params["os"] + params["rows"]]
        return {"total": str(box["total"] or len(box["rows"])), "procnotices": part}

    monkeypatch.setattr(discovery, "_get", get)
    monkeypatch.setattr(feed, "COOLDOWN", timedelta(0))
    return box


def items(api):
    return api.get("/api/discovery").json()["items"]


def send(api, text, encoding="utf-8"):
    return api.post("/api/discovery/import", files={"file": ("a.csv", text.encode(encoding))})


def test_sync_reads_all_pages_and_drops_contact_details(api, bank):
    bank["rows"] = [raw(n) for n in range(250)] + [raw(900, submission_deadline_date=None), raw(901, submission_deadline_date="2020-01-01T00:00:00Z")]
    assert api.post("/api/discovery/sync").json()["added"] == 250 and bank["calls"] == 3
    first = items(api)[0]
    assert (first["title"], first["country"], first["kind"], first["summary"]) == ("Supply of Laptops", "Việt Nam", "goods", "R&D 16 GB")
    assert first["level"] == "high" and first["url"].endswith("/OP0") and "a@b.c" not in str(first)


def test_second_sync_updates_instead_of_duplicating(api, bank):
    bank["rows"] = [raw(1), raw(2)]
    api.post("/api/discovery/sync")
    later = (date.today() + timedelta(days=45)).isoformat()
    bank["rows"] = [raw(1, submission_deadline_date=f"{later}T00:00:00Z")]
    assert api.post("/api/discovery/sync").json() | {"ok": 1} == {"added": 0, "changed": 1, "total": 1, "ok": 1, "error": None}
    [only] = items(api)  # tin 2 đã bị gỡ ở nguồn
    assert only["changes"] == [{"field": "hạn nộp", "old": SOON, "new": later}]
    bank["rows"], bank["total"] = [raw(3)], 99  # nguồn trả thiếu thì không được coi là đã gỡ
    api.post("/api/discovery/sync")
    assert {n["source_id"] for n in items(api)} == {"OP1", "OP3"}


def test_failed_sync_keeps_old_data_and_says_why(api, bank):
    api.post("/api/discovery/sync")
    bank["error"] = "không kết nối được World Bank"
    response = api.post("/api/discovery/sync")
    assert response.status_code == 502 and "không kết nối" in response.json()["detail"]
    body = api.get("/api/discovery").json()
    assert len(body["items"]) == 1 and not body["last_sync"]["ok"] and body["last_success"]


def test_sync_has_cooldown(api, bank, monkeypatch):
    monkeypatch.setattr(feed, "COOLDOWN", timedelta(minutes=1))
    assert [api.post("/api/discovery/sync").status_code for _ in range(2)] == [200, 429] and bank["calls"] == 1


@pytest.mark.parametrize(
    "change, level",
    [
        ({}, "high"),
        ({"title": "Mua sắm MÁY TÍNH xách tay"}, "high"),
        ({"country": "Kenya"}, "medium"),
        ({"kind": "works"}, "medium"),
        ({"deadline": date.today().isoformat()}, "medium"),
        ({"title": "Server upgrade"}, "medium"),
        ({"title": "Laptopping observers"}, "low"),
    ],
)
def test_screening_levels(change, level):
    notice = {"title": "Laptops", "kind": "goods", "country": "Việt Nam", "deadline": SOON} | change
    assert discovery.screen(notice, PROFILE, date.today())["level"] == level


def test_track_then_analyse_and_survive_reset(api, bank):
    api.post("/api/discovery/sync")
    tender = api.post("/api/discovery/world_bank/OP1/track").json()
    assert api.post("/api/discovery/world_bank/OP1/track").json()["id"] == tender["id"] == "T4"
    assert items(api)[0]["tracked_as"] == "T4" and tender["source_url"].startswith("https://")
    run = analyse(api, "T4", [upload(api, "HSMT_T2_gia-lap.pdf").json()["id"]])
    assert stage(run, "extract")["status"] == "attention"
    api.post("/api/reset")
    assert items(api)[0]["tracked_as"] is None
    assert api.post("/api/discovery/world_bank/nope/track").status_code == 404


def test_csv_import(api):
    header = "Mã TBMT;Tên gói thầu;Bên mời thầu;Giá gói thầu;Hạn nộp;Link\n"
    vn = date.fromisoformat(SOON).strftime("%d/%m/%Y")
    good = f'IB1;Mua sắm máy tính;Sở A;1.200.000.000;{vn} 09:00;https://a.vn/1\nIB2;Gói cũ;Sở B;;01/01/2020;\n'
    assert send(api, "\ufeff" + header + good).json() == {"added": 2, "changed": 0, "total": 2, "expired": 1}
    assert send(api, header + good).json()["added"] == 0
    [row] = items(api)
    assert (row["code"], row["deadline"], row["country"], row["level"]) == ("IB1", SOON, "Việt Nam", "high")


@pytest.mark.parametrize(
    "text, message",
    [
        ("a,b\n1,2\n", "Thiếu cột"),
        ("Mã TBMT,Tên gói thầu,Hạn nộp\nIB1,Gói một,32/13/2027\n", "dòng 2"),
        ("Mã TBMT,Tên gói thầu,Hạn nộp,Link\nIB1,Gói một,2027-01-30,javascript:alert(1)\n", "link không hợp lệ"),
        ("", "Thiếu cột"),
    ],
)
def test_bad_csv_is_rejected_whole(api, text, message):
    response = send(api, text)
    assert response.status_code == 422 and message in response.json()["detail"] and items(api) == []


def test_profile_is_saved_and_changes_result(api, bank):
    api.post("/api/discovery/sync")
    body = {"products": ["xe tải"], "related": [], "markets": ["Lào"]}
    assert api.put("/api/discovery/profile", json=body).json() == body
    assert items(api)[0]["level"] == "low"
    assert api.put("/api/discovery/profile", json=body | {"products": []}).status_code == 422
    with sqlite3.connect(feed.DB_FILE) as db:
        assert db.execute("SELECT count(*) FROM setting").fetchone() == (1,)
