"""Phần còn lại của kế hoạch v3: mức sẵn sàng, giao hàng, phần riêng, giờ thực tế, gom tay, mục tiêu lợi nhuận, bài học."""

from datetime import date
from io import BytesIO

import pytest
from docx import Document
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.server import persist
from app.server.main import app
from app.server.state import State, state
from engine import bidfile, breakdown, llm, supply

NV1 = {"staff_id": "NV1"}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(State, "today", lambda self: date(2026, 12, 26))
    client = TestClient(app)
    client.post("/api/reset")
    yield client
    client.post("/api/reset")


def prepare(api, stage):
    assert api.post("/api/demo/prepare", json={"stage": stage}).status_code == 200


def stages(api, tender_id):
    return {c["requirement_id"]: c["stage"] for c in api.get(f"/api/bids/{tender_id}").json()["checklist"]}


def analyse(api):
    return api.post("/api/task-analysis", json={"tender_ids": ["T1", "T2", "T3"]}).json()


# ---------- Mức sẵn sàng ----------

def test_evidence_is_not_preparation(api):
    """T-28: có minh chứng, chưa làm thì chưa được coi là xong."""
    prepare(api, "planned")
    assert stages(api, "T1")["T1-R01"] == "EVIDENCE" and stages(api, "T2")["T2-R10"] == "MISSING"
    api.post("/api/work/S1/execute")
    assert stages(api, "T1")["T1-R01"] == "PREPARED"
    api.post("/api/work/S1/verify", json=NV1)
    assert stages(api, "T1")["T1-R01"] == "PREPARED"  # duyệt kết quả chung chưa phải là kiểm tra cho gói này
    api.post("/api/work/S1-T1-review/verify", json=NV1)
    row = next(c for c in api.get("/api/bids/T1").json()["checklist"] if c["requirement_id"] == "T1-R01")
    assert (row["stage"], row["done"], row["output"]["version"], row["work"]["tender_ids"]) == ("VERIFIED", True, 1, ["T1", "T2", "T3"])
    assert stages(api, "T2")["T2-R01"] == "PREPARED"
    api.post("/api/evidence/E06/renew", json={"valid_until": "2028-01-31"})
    assert stages(api, "T1")["T1-R02"] == "EVIDENCE"


def test_manual_check_follows_evidence_version(api):
    prepare(api, "drafted")
    codes = lambda: {f["code"]: f["status"] for f in api.get("/api/bids/T2").json()["findings"]}
    assert stages(api, "T2")["T2-R03"] == "VERIFIED" and codes()["SHARED_OUTPUT"] == "PASS"
    api.post("/api/evidence/E07/renew", json={"valid_until": "2028-05-31"})
    assert stages(api, "T2")["T2-R03"] == "EVIDENCE" and codes()["SHARED_OUTPUT"] == "FAIL"
    api.post("/api/bids/T2/generate")
    assert api.post("/api/bids/T2/checklist/T2-R03/verify", json=NV1).status_code == 200 and codes()["SHARED_OUTPUT"] == "PASS"


def test_manual_check_cannot_skip_planned_work(api):
    prepare(api, "planned")
    api.post("/api/bids/T1/generate")
    assert api.post("/api/bids/T1/checklist/T1-R01/verify", json=NV1).status_code == 409


def test_checklist_export_shows_the_trail(api):
    prepare(api, "drafted")
    rows = list(load_workbook(BytesIO(api.get("/api/bids/T2/export.xlsx").content))["Checklist"].values)
    by = {r[1]: dict(zip(rows[1], r)) for r in rows[2:]}
    legal = next(v for k, v in by.items() if "ISO 9001" in k)
    assert legal["Mức sẵn sàng"] == "Đã kiểm tra" and legal["Kết quả đã dùng"].endswith("bản 1") and isinstance(legal["Trang HSMT"], int)
    assert any(v["Kết quả đã dùng"] == "NV1 kiểm tra tay" for v in by.values())


# ---------- Giao hàng ----------

ITEM = {"id": "a", "name": "Máy", "match": "máy", "stock": 10, "weekly": 10, "install": False}


@pytest.mark.parametrize("bids,expected", [
    ([("T1", 20, 14)], True), ([("T1", 31, 14)], False), ([("T1", 20, 14), ("T2", 20, 14)], False),
    ([("T1", 20, 14), ("T2", 20, 28)], True), ([("T1", 20, 14), ("T2", 31, 28)], False)])
def test_supply_counts_all_bids_by_deadline(bids, expected):
    rows = supply.check([{"tender_id": t, "items": [{"name": "Máy A", "quantity": q}], "days": d} for t, q, d in bids], [ITEM])
    assert [r["ok"] for r in rows] == [expected]


def test_missing_supply_data_is_unknown():
    rows = supply.check([{"tender_id": "T1", "items": [{"name": "Xe", "quantity": 1}], "days": 9}, {"tender_id": "T2", "items": None, "days": 9}, {"tender_id": "T3", "items": [{"name": "Máy", "quantity": 1}], "days": None}], [ITEM])
    assert [r["ok"] for r in rows] == [None] * 3


def test_delivery_gate_is_separate_from_hours(api):
    """T-20: đủ giờ làm hồ sơ nhưng không đủ hàng thì không duyệt lặng lẽ."""
    prepare(api, "qualified")
    view = analyse(api)
    api.post("/api/reuse-groups/decide", json=NV1 | {"versions": {g["id"]: g["version"] for g in view["groups"]}})
    plan = lambda: api.post("/api/portfolio/plan", json={}).json()
    rows = {d["id"]: d for d in plan()["delivery"]}
    assert rows["laptop"]["ok"] is True and rows["laptop"]["demand"] == {"T1": 420, "T3": 320}
    assert [d["name"] for d in plan()["delivery"] if d["ok"] is None] == ["Bộ quản trị bảo mật tập trung"]
    assert api.put("/api/supply/laptop", json={"stock": 0, "weekly": 10}).status_code == 200
    now = plan()
    assert next(d for d in now["delivery"] if d["id"] == "laptop")["ok"] is False and all(c["ok"] for c in now["main"]["shared"]["checks"])
    refused = api.post("/api/portfolio/approve", json=NV1)
    assert refused.status_code == 409 and "Không đủ khả năng giao" in refused.json()["detail"]
    work = api.post("/api/portfolio/approve", json=NV1 | {"reason": "Hãng cam kết giao thêm"}).json()
    assert work["reason"] == "Hãng cam kết giao thêm" and work["warnings"]
    api.put("/api/supply/laptop", json={"stock": 900, "weekly": 10})
    assert api.get("/api/work").json()["stale"]


# ---------- Thực hiện ----------

def test_partial_reuse_keeps_a_part_per_tender(api):
    prepare(api, "executed")
    jobs = {j["id"]: j for j in api.get("/api/work").json()["jobs"]}
    assert jobs["S1-T1-review"]["adapt"] is None  # các gói cần như nhau
    adapt = jobs["S4-T2-review"]["adapt"]
    assert adapt["saved"] and any(x["need"] == "tối thiểu 32 GB" and x["others"]["T1"] == "tối thiểu 16 GB" for x in adapt["lines"])
    api.post("/api/bids/T2/generate")
    text = "\n".join(p.text for p in Document(BytesIO(api.get("/api/bids/T2/export.docx").content)).paragraphs)
    assert "Phần điều chỉnh riêng cho gói này" in text and "T1" not in text


def test_adaptation_can_be_edited_when_confirming(api):
    prepare(api, "planned")
    api.post("/api/work/S4/execute")
    api.post("/api/work/S4/verify", json=NV1)
    done = api.post("/api/work/S4-T2-review/verify", json=NV1 | {"note": "Đo lại RAM theo mẫu của gói"}).json()["jobs"]
    assert next(j for j in done if j["id"] == "S4-T2-review")["adapt"]["text"] == "Đo lại RAM theo mẫu của gói"


def test_time_is_counted_once_per_kind(api):
    """T-23: giờ làm phần chung chỉ ghi ở việc chung."""
    prepare(api, "planned")
    put = lambda job, **body: api.put(f"/api/work/{job}/time", json=body).status_code
    assert [put("S1", execution=60, rework=30), put("S1-T1-review", execution=60), put("S1-T1-review", review=20), put("S1")] == [200, 422, 200, 422]
    m = api.get("/api/metrics").json()
    assert m["measured"] == {"jobs": 2, "estimate": 200, "minutes": 110, "execution": 60, "review": 20, "rework": 30} and m["simulated"]["jobs"] == 0


# ---------- Gom tay ----------

def test_manual_group_goes_through_the_same_gates(api):
    view = analyse(api)
    s4 = next(g for g in view["groups"] if g["id"] == "S4")
    assert api.post("/api/reuse-groups", json={"work_id": "S4", "tender_ids": ["T1", "T2"]}).status_code == 422  # đang ở nhóm khác
    api.patch("/api/reuse-groups/S4", json={"version": s4["version"], "tender_ids": ["T1"]})
    view = api.post("/api/reuse-groups", json={"work_id": "S4", "tender_ids": ["T2", "T3"]}).json()
    new = next(g for g in view["groups"] if g["id"] == "S4-M1")
    assert new["reuse_type"] == "PARTIAL" and not new["problem"]
    done = api.post("/api/reuse-groups/decide", json=NV1 | {"versions": {"S4-M1": 1}}).json()
    assert done["totals"]["approved"] == done["totals"]["separate"] - 160
    assert any(g["id"] == "S4-M1" and g["status"] == "APPROVED" for g in analyse(api)["groups"])  # chạy lại vẫn giữ


def test_merge_is_refused_for_different_documents(api):
    analyse(api)
    refused = api.post("/api/reuse-groups/merge", json={"requirement_ids": ["T1-R02", "T2-R03"]})
    assert refused.status_code == 409 and "hai loại tài liệu khác nhau" in refused.json()["detail"]


def test_merge_unknown_requirements_still_needs_evidence(api):
    """T-12: gộp hai yêu cầu chưa rõ loại thành một việc, nhưng chưa có minh chứng và giờ thì chưa duyệt được."""
    for t in ("T1", "T2"):
        state.requirements.append(state.requirement(f"{t}-R01") | {"id": f"{t}-X1", "attribute": "other", "text": "Có cam kết môi trường", "quote": None})
    analyse(api)
    view = api.post("/api/reuse-groups/merge", json={"requirement_ids": ["T1-X1", "T2-X1"]}).json()
    group = next(g for g in view["groups"] if g["work_id"] == "N_T1_X1")
    assert group["tender_ids"] == ["T1", "T2"] and group["problem"] == "Chưa có giờ công cho việc này"
    view = api.put("/api/task-analysis/works/N_T1_X1", json={"minutes": 60}).json()
    assert next(g for g in view["groups"] if g["work_id"] == "N_T1_X1")["reuse_type"] == "REVIEW"


def test_merge_never_puts_a_tender_in_two_groups_of_one_work(api):
    """Gói đã nằm trong nhóm của việc đó thì gộp vào chính nhóm ấy, nếu không giờ sẽ tính hai lần."""
    for t in ("T1", "T2", "T3"):
        state.requirements.append(state.requirement(f"{t}-R01") | {"id": f"{t}-X1", "attribute": "other", "text": "Có cam kết môi trường", "quote": None, "work": "N_env"})
    state.requirements.append(state.requirement("T2-R01") | {"id": "T2-X2", "attribute": "other", "text": "Có cam kết xử lý rác thải", "quote": None})
    group = next(g for g in analyse(api)["groups"] if g["work_id"] == "N_env")
    api.patch(f"/api/reuse-groups/{group['id']}", json={"version": group["version"], "tender_ids": ["T2", "T3"]})
    view = api.post("/api/reuse-groups/merge", json={"requirement_ids": ["T1-X1", "T2-X2"]}).json()
    assert [g["tender_ids"] for g in view["groups"] if g["work_id"] == "N_env"] == [["T1", "T2", "T3"]]


# ---------- Gợi ý, mục tiêu, bài học ----------

def test_step_hints_have_no_hours(api, monkeypatch):
    monkeypatch.setattr(llm, "DEMO_FILE", llm.DEMO_DIR / "data" / "ai_demo.json")
    analyse(api)
    for work in ("N_iso_27001", "N_manufacturer_authorization", "N_energy_label"):
        hint = api.post(f"/api/task-analysis/works/{work}/steps").json()
        assert hint["by"] == "preset" and not breakdown._HOURS.search(" ".join(hint["steps"]) + hint["output"])
    monkeypatch.setattr(llm, "ask_json", lambda *_: llm.Reply({"steps": ["Làm trong 3 giờ", "Nộp"], "output": "Xong"}, "m", None))
    assert api.post("/api/task-analysis/works/N_iso_27001/steps").json()["by"] == "rules"


def test_profit_objective_changes_the_choice(api):
    """OPT-02: khi đội chỉ kịp hai gói, chọn theo lợi nhuận có thể khác chọn theo số gói."""
    prepare(api, "qualified")
    pick = lambda objective: api.post("/api/portfolio/plan", json={"objective": objective}).json()["main"]["shared"]["selected"]
    assert (pick("count"), pick("profit")) == (["T1", "T2"], ["T2", "T3"])
    api.put("/api/tenders/T1/profit", json={"amount": 5_000_000_000})
    assert "T1" in pick("profit")


def test_lessons_and_next_steps(api):
    prepare(api, "planned")
    assert any(n["tender_ids"] == ["T1", "T2", "T3"] and n["kind"] == "shared" for n in api.get("/api/next").json())
    prepare(api, "drafted")
    assert [n["title"] for n in api.get("/api/next").json()] == ["Hồ sơ T1 còn 2 mục chặn", "Duyệt hồ sơ T2", "Duyệt hồ sơ T3"]
    api.post("/api/bids/T3/approve", json=NV1)
    api.post("/api/bids/T3/submission", json=NV1 | {"receipt": "GIA-LAP-01"})
    assert api.get("/api/lessons").json() == []
    api.post("/api/bids/T3/outcome", json={"outcome": "LOST", "lesson": "Giá cao hơn đối thủ"})
    before = api.get("/api/lessons").json()
    assert before[0]["lesson"] == "Giá cao hơn đối thủ"
    state.reset()
    persist.load()
    assert api.get("/api/lessons").json() == before


def test_stage_names_cover_every_level():
    from app.server.delivery import STAGE
    assert set(STAGE) == {bidfile.MISSING, bidfile.EVIDENCE, bidfile.PREPARED, bidfile.VERIFIED}


# ---------- Các ca của bảng T-01…T-36 chưa có test riêng ----------

def test_better_specs_do_not_hide_a_failed_warranty(api):
    """T-16: máy Plus có RAM, SSD cao hơn nhưng bảo hành 24 tháng, T1 cần 36."""
    api.post("/api/tenders/T1/product", json={"product_id": "P02"})
    rows = {r["requirement"]["attribute"]: r["status"] for r in api.get("/api/assessment?tender_id=T1").json()["rows"]}
    assert (rows["ram"], rows["warranty"]) == ("MET", "NOT_MET")
    assert api.post("/api/tenders/T1/approve", json={"approver": "A"}).status_code == 409


def test_two_bids_shared_and_separate_hours():
    """T-18: đúng bộ số minh họa ở mục CL-05 của kế hoạch v3 (khác định mức T1–T3 của bản demo)."""
    from engine import solver
    ids = ["A", "B", "C"]
    shared = [{"id": i, "name": i, "skill": "bid", "minutes": alone * 60, "core_minutes": core * 60, "review_minutes": review, "shared": True, "tender_ids": ids}
              for i, alone, core, review in (("legal", 4, 4, 60), ("finance", 5, 5, 60), ("config", 8, 5, 150))]
    own = [{"id": f"{i}-{t}", "name": i, "skill": "bid", "minutes": h * 60, "review_minutes": 0, "shared": False, "tender_ids": [t]} for i, h in (("contract", 3), ("final", 10)) for t in ids]
    hours = lambda n, sharing: solver.total_minutes(shared + own, ids[:n], sharing) / 60
    assert [(hours(n, False), hours(n, True)) for n in (1, 2, 3)] == [(30, 30), (60, 49), (90, 66.5)]


def test_overdue_bid_takes_no_capacity(api):
    """T-21."""
    state.tender("T1")["deadline"] = "2026-12-20"
    plan = api.post("/api/portfolio/plan", json={}).json()
    assert plan["main"]["shared"]["jobs"] == [] and {"tender_id": "T1", "reason": "Đã quá hạn nộp"} in plan["outside"]
