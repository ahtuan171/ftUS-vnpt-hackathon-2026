"""Từ danh mục tới hồ sơ và kho tri thức (kế hoạch v2, Phase 2-6)."""

from datetime import date
from io import BytesIO
from pathlib import Path

import pytest
from docx import Document
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.server import persist, workflow
from app.server.main import app
from app.server.state import State, state
from engine import planning

SAMPLES = Path(__file__).resolve().parents[1] / "data" / "samples"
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


def jobs(api):
    return {j["id"]: j for j in api.get("/api/work").json()["jobs"]}


def approve_groups(api, tenders=("T1", "T2", "T3")):
    view = api.post("/api/task-analysis", json={"tender_ids": list(tenders)}).json()
    ok = {g["id"]: g["version"] for g in view["groups"] if not g["problem"]}
    assert api.post("/api/reuse-groups/decide", json=NV1 | {"versions": ok}).status_code == 200


def findings(api, tender_id):
    return {f["code"]: f["status"] for f in api.get(f"/api/bids/{tender_id}").json()["findings"]}


def renew(api, until="2028-01-31"):
    api.post("/api/evidence/E06/renew", json={"valid_until": until})


def test_main_plan_only_takes_qualified_tenders(api):
    plan = api.post("/api/portfolio/plan", json={}).json()
    assert plan["main"]["shared"]["selected"] == ["T1"] and plan["conditional"]["selected"] == ["T1", "T2", "T3"]
    assert plan["main"]["shared"]["optimized_minutes"] == plan["main"]["separate"]["optimized_minutes"] == 1800  # một gói thì không có gì để dùng chung
    assert all(c["ok"] for c in plan["main"]["shared"]["checks"])
    prepare(api, "qualified")
    main = api.post("/api/portfolio/plan", json={}).json()["main"]
    assert main["shared"] == main["separate"] and len(main["shared"]["selected"]) == 2  # chưa duyệt nhóm thì chưa được tính tiết kiệm
    approve_groups(api)
    main = api.post("/api/portfolio/plan", json={}).json()["main"]
    assert (main["shared"]["selected"], main["shared"]["optimized_minutes"]) == (["T1", "T2", "T3"], 3990)
    assert len(main["separate"]["selected"]) == 2 and all(c["ok"] for p in main.values() for c in p["checks"])


def test_plan_with_only_some_groups_approved(api):
    """Duyệt một phần nhóm thì giờ chưa đủ cho cả ba gói: việc chung không được kéo theo gói bị loại."""
    prepare(api, "qualified")
    view = api.post("/api/task-analysis", json={"tender_ids": ["T1", "T2", "T3"]}).json()
    api.post("/api/reuse-groups/decide", json=NV1 | {"versions": {g["id"]: g["version"] for g in view["groups"] if g["id"] in ("S1", "S2")}})
    r = api.post("/api/portfolio/plan", json={})
    assert r.status_code == 200
    plan = r.json()["main"]["shared"]
    assert len(plan["selected"]) == 2 and any(j["kind"] == "shared" for j in plan["jobs"])
    assert all(set(j["tender_ids"]) <= set(plan["selected"]) for j in plan["jobs"]) and all(c["ok"] for c in plan["checks"])


def test_reuse_types(api):
    approve_groups(api)
    kinds = {t["id"]: t["reuse_type"] for t in api.post("/api/portfolio/plan", json={}).json()["tasks"]}
    assert (kinds["S1"], kinds["S4"], kinds["T1-U1"]) == ("FULL", "PARTIAL", "UNIQUE")
    state.requirement("T1-R01")["needs_review"] = True
    assert {t["id"]: t["reuse_type"] for t in api.post("/api/portfolio/plan", json={}).json()["tasks"]}.get("S1") is None  # căn cứ đổi nên nhóm hết hiệu lực


def test_checker_finds_each_problem():
    staff = [{"id": "A", "skills": ["bid"]}]
    tender = {"id": "T", "deadline": "2027-01-15"}
    job = {"id": "x", "name": "Việc", "skill": "bid", "staff_id": "A", "minutes": 60, "start": 0, "end": 60, "end_date": "2027-01-04", "depends_on": [], "tender_ids": ["T"]}
    bad = lambda jobs, required=frozenset({"x"}), cap=600: [n for n, c in enumerate(planning.check(jobs, set(required), [tender], staff, {"A": cap})) if not c["ok"]]
    assert bad([job]) == []
    assert bad([job], {"x", "y"}) == [0]
    assert bad([job | {"skill": "tech"}]) == [1]
    assert bad([job], cap=30) == [2]
    assert bad([job, job | {"id": "y", "start": 30, "end": 90}]) == [3]
    assert bad([job, job | {"id": "y", "start": 60, "end": 120, "depends_on": ["z"]}]) == [4]
    assert bad([job | {"end_date": "2027-01-13"}]) == [5]


def test_only_managers_approve(api):
    assert api.post("/api/portfolio/approve", json={"staff_id": "NV4"}).status_code == 403
    assert api.get("/api/work").json() is None
    prepare(api, "drafted")
    assert api.post("/api/bids/T2/approve", json={"staff_id": "NV2"}).status_code == 403


def test_shared_output_is_made_once_and_checked_per_tender(api):
    prepare(api, "planned")
    review = "S4-T1-review"
    assert jobs(api)[review]["status"] == "PLANNED"
    for _ in range(2):  # chạy lại không tạo bản trùng
        assert api.post("/api/work/S4/execute").status_code == 200
    assert len(state.outputs) == 1 and jobs(api)["S4"]["status"] == "NEEDS_REVIEW"
    assert api.post(f"/api/work/{review}/verify", json=NV1).status_code == 409  # kết quả chung chưa duyệt
    api.post("/api/work/S4/verify", json=NV1)
    for t in ("T1", "T2"):
        assert api.post(f"/api/work/S4-{t}-review/verify", json=NV1).status_code == 200
    now = jobs(api)
    assert [now[f"S4-{t}-review"]["status"] for t in ("T1", "T2", "T3")] == ["VERIFIED", "VERIFIED", "READY"]


def test_expert_work_is_never_done_by_the_system(api):
    prepare(api, "planned")
    assert api.post("/api/work/T1-U1/execute").status_code == 409
    assert api.post("/api/work/T1-U1/verify", json=NV1).status_code == 409
    assert api.post("/api/work/T1-U1/result", json={"text": "Phương án", "staff_id": "NV2"}).status_code == 403
    assert api.post("/api/work/T1-U3/result", json={"text": "Ghép hồ sơ", "staff_id": "NV2"}).status_code == 409  # còn việc trước
    api.post("/api/work/T1-U1/result", json={"text": "Phương án", "staff_id": "NV4"})
    assert jobs(api)["T1-U1"]["status"] == "NEEDS_REVIEW"


def test_one_tender_can_fail_without_blocking_the_others(api):
    prepare(api, "executed")
    api.patch("/api/requirements/T2-R07", json={"text": "RAM tối thiểu 64 GB", "value": 64, "mandatory": True})
    now = jobs(api)
    assert [now[f"S4-{t}-review"]["status"] for t in ("T1", "T2", "T3")] == ["VERIFIED", "BLOCKED", "VERIFIED"]
    assert api.post("/api/work/S4-T2-review/verify", json=NV1).status_code == 409


def test_changed_evidence_makes_downstream_stale(api):
    prepare(api, "drafted")
    assert api.post("/api/bids/T2/approve", json=NV1).json()["status"] == "READY_FOR_SUBMISSION"
    renew(api)
    now = jobs(api)
    assert now["S1"]["status"] == now["S1-T2-review"]["status"] == "STALE" and now["S4"]["status"] == "VERIFIED"
    bid = api.get("/api/bids/T2").json()
    assert bid["status"] == "STALE" and findings(api, "T2")["FRESH"] == findings(api, "T2")["SHARED_OUTPUT"] == "FAIL"
    assert api.post("/api/bids/T2/submission", json=NV1 | {"receipt": "ABC"}).status_code == 409
    api.post("/api/work/S1/execute")
    assert jobs(api)["S1"]["output"]["version"] == 2


def test_broken_quote_blocks_until_fixed(api):
    prepare(api, "drafted")
    f = findings(api, "T1")
    assert (f["WARRANTY"], f["LINE_TOTAL"], f["QUANTITY"], f["VALIDITY"]) == ("FAIL", "FAIL", "PASS", "PASS")
    assert api.post("/api/bids/T1/approve", json=NV1).status_code == 409
    assert api.get("/api/bids/T1/export.docx").status_code == 200  # bản nháp vẫn xuất được
    quote = api.get("/api/bids/T1/sample-quote").json()
    quote["items"][0]["quantity"] -= 1
    assert api.put("/api/bids/T1/quote", json=quote).status_code == 200
    assert findings(api, "T1")["QUANTITY"] == "FAIL"
    api.put("/api/bids/T1/quote", json=api.get("/api/bids/T1/sample-quote").json())
    assert api.post("/api/bids/T1/approve", json=NV1).json()["status"] == "READY_FOR_SUBMISSION"
    api.patch("/api/bids/T1/sections/solution", json={"text": "Nội dung mới"})
    assert api.get("/api/bids/T1").json()["status"] == "STALE"  # sửa sau khi duyệt thì duyệt lại


def test_missing_quote_and_placeholder_block(api):
    api.post("/api/tenders/T1/approve", json={"approver": "A"})
    bid = api.post("/api/bids/T1/generate").json()
    f = {x["code"]: x["status"] for x in bid["findings"]}
    assert f["QUANTITY"] == "NOT_CHECKED" and f["PLACEHOLDER"] == f["SHARED_OUTPUT"] == "FAIL" and f["PARTICIPATION"] == "PASS"
    assert bid["status"] == "IN_PREPARATION" and api.post("/api/bids/T1/approve", json=NV1).status_code == 409
    api.patch("/api/bids/T1/sections/solution", json={"text": "Tự viết"})
    assert next(s for s in api.post("/api/bids/T1/generate").json()["sections"] if s["key"] == "solution")["text"] == "Tự viết"


def test_submitted_bid_is_frozen(api):
    prepare(api, "drafted")
    assert api.post("/api/bids/T3/outcome", json={"outcome": "WON"}).status_code == 409
    api.post("/api/bids/T3/approve", json=NV1)
    assert api.post("/api/bids/T3/submission", json=NV1 | {"receipt": "GIA-LAP-01"}).json()["status"] == "SUBMITTED"
    before = [list(s.values) for s in load_workbook(BytesIO(api.get("/api/bids/T3/export.xlsx").content))]
    renew(api)
    assert [list(s.values) for s in load_workbook(BytesIO(api.get("/api/bids/T3/export.xlsx").content))] == before
    assert api.post("/api/bids/T3/generate").status_code == 409
    assert api.post("/api/bids/T3/outcome", json={"outcome": "LOST"}).json()["outcome"] == "LOST"


def test_exports_say_draft_until_approved(api):
    prepare(api, "drafted")
    text = lambda t: "\n".join(p.text for p in Document(BytesIO(api.get(f"/api/bids/{t}/export.docx").content)).paragraphs)
    assert "BẢN NHÁP" in text("T2") and "Demo Book 14" in text("T2") and "T1" not in text("T2")
    api.post("/api/bids/T2/approve", json=NV1)
    assert "BẢN NHÁP" not in text("T2") and "Đã duyệt bởi" in text("T2")


def new_tender(api, name="HSMT_GL-2026-001_gia-lap.pdf"):
    tid = api.post("/api/tenders", json={"name": "Gói mới", "deadline": "2027-01-29"}).json()["id"]
    file = api.post("/api/files", files={"file": (name, (SAMPLES / name).read_bytes())}).json()
    run = api.post("/api/analyses", json={"tender_id": tid, "file_ids": [file["id"]]}).json()
    for _ in workflow.STAGES:
        api.post(f"/api/analyses/{run['id']}/step")
    return tid


def test_verified_output_is_reused_after_restart(api):
    prepare(api, "executed")
    state.reset()
    persist.load()
    tid = new_tender(api)
    get = lambda: {s["id"]: s for s in api.get(f"/api/tenders/{tid}/suggestions").json()}
    assert all(s["use"]["status"] == "FAIL" for s in get().values())  # yêu cầu chưa được người xác nhận
    api.post(f"/api/tenders/{tid}/confirm-extracted")
    assert {s["use"]["status"] for s in get().values()} == {"READY"}
    first = next(iter(get()))
    assert api.post(f"/api/tenders/{tid}/reuse", json=NV1 | {"output_id": first, "accept": True}).status_code == 200
    assert get()[first]["use"]["status"] == "PASS" and api.get("/api/metrics").json()["reused"] == 1
    assert api.post(f"/api/tenders/{tid}/reuse", json=NV1 | {"output_id": first, "accept": False}).status_code == 422


def test_unsuitable_or_revoked_knowledge_is_not_reused(api):
    prepare(api, "executed")
    tid = new_tender(api, "HSMT_GL-2026-002_gia-lap.pdf")  # cần doanh thu, hợp đồng, RAM cao hơn năng lực
    api.post(f"/api/tenders/{tid}/confirm-extracted")
    status = {s["name"]: (s["id"], s["use"]["status"]) for s in api.get(f"/api/tenders/{tid}/suggestions").json()}
    config, legal = status["Khảo sát cấu hình laptop"], status["Hồ sơ pháp lý, ISO 9001"]
    assert (config[1], legal[1]) == ("FAIL", "READY")
    assert api.post(f"/api/tenders/{tid}/reuse", json=NV1 | {"output_id": config[0], "accept": True}).status_code == 409
    assert api.post(f"/api/knowledge/{legal[0]}/revoke", json={"staff_id": "NV2"}).status_code == 403
    api.post(f"/api/knowledge/{legal[0]}/revoke", json=NV1)
    assert api.post(f"/api/tenders/{tid}/reuse", json=NV1 | {"output_id": legal[0], "accept": True}).status_code == 409
    assert jobs(api)["S1"]["status"] == "READY" and jobs(api)["S1-T1-review"]["status"] != "VERIFIED"


def test_metrics_follow_the_demo(api):
    m = api.get("/api/metrics").json()
    assert (m["qualified"], m["recovered"], m["selected"]) == (["T1"], [], [])
    prepare(api, "drafted")
    m = api.get("/api/metrics").json()
    assert (m["recovered"], m["baseline_minutes"], m["optimized_minutes"]) == (["T2", "T3"], 5400, 3990)
    assert m["measured"]["jobs"] == 0 and m["simulated"]["minutes"] == 3990 and m["ready"] == m["submitted"] == [] and m["failed"] == 2
    api.put("/api/work/S1/time", json={"execution": 80, "rework": 20})
    assert jobs(api)["S1"]["actual"] == {"execution": 80, "review": 0, "rework": 20, "minutes": 100, "simulated": False}
