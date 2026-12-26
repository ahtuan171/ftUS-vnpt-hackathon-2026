"""API gom việc giữa các gói: phân tích, sửa nhóm, duyệt nhóm. Nhóm đã duyệt mới được tính vào kế hoạch chính."""

from datetime import datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from engine import breakdown, cluster, llm, patterns, reuse, solver

from .state import state
from .workflow import lock

router = APIRouter(prefix="/api")
now = lambda: datetime.now().isoformat(timespec="seconds")


def _requirements() -> list[dict]:
    return [r for r in state.requirements if state.reviews.get(r["id"]) != "rejected"]


def _works(tenders: list[dict]) -> dict[str, dict]:
    return cluster.works(tenders, _requirements(), state.base_tasks, state.efforts)


def _inspect(group: dict, found: dict, assessed: dict) -> dict:
    """Luôn kiểm lại theo dữ liệu hiện tại. Căn cứ đổi sau khi duyệt thì nhóm hết hiệu lực."""
    work, tenders = found.get(group["work_id"]), {t["id"]: t for t in state.tenders}
    if not work:
        return {"reuse_type": cluster.UNIQUE, "members": [], "differences": {}, "core_minutes": None, "separate_minutes": None, "shared_minutes": None, "saved_minutes": None,
                "problem": "Việc này không còn trong danh sách", "signature": "", "status": "STALE" if group["status"] == "APPROVED" else group["status"]}
    seen = cluster.inspect(group, work, assessed, tenders, state.today())
    status = group["status"]
    if status == "APPROVED" and (seen["signature"] != group["signature"] or seen["problem"]):
        status = "STALE"
    return seen | {"status": status, "name": work["name"], "skill": work["skill"]}


def _context():
    tenders = state.planned_tenders()
    return tenders, _works(tenders), {t["id"]: state.assess(t["id"]) for t in tenders}


def approved_groups() -> list[dict]:
    if not state.clusters:
        return []
    _, found, assessed = _context()
    return [g for g in state.clusters["groups"] if g["status"] == "APPROVED" and _inspect(g, found, assessed)["status"] == "APPROVED"]


def main_tasks() -> list[dict]:
    """Danh sách việc của kế hoạch chính: nhóm chưa duyệt hoặc hết hiệu lực thì mỗi gói tự làm."""
    return cluster.tasks(state.base_tasks, _works(state.planned_tenders()), approved_groups())


def missing_efforts(tender_ids: list[str]) -> list[dict]:
    """Yêu cầu bắt buộc đã thành việc nhưng chưa có giờ công, nên kế hoạch đang thiếu phần này."""
    found = _works([t for t in state.planned_tenders() if t["id"] in tender_ids])
    return [{"work_id": w["id"], "name": w["name"], "tender_ids": [t for t, rows in w["needs"].items() if any(r["mandatory"] for r in rows)]}
            for w in found.values() if w["minutes"] is None and any(r["mandatory"] for rows in w["needs"].values() for r in rows)]


def _view() -> dict | None:
    if not state.clusters:
        return None
    run, (tenders, found, assessed) = state.clusters["run"], _context()
    scope = [t for t in tenders if t["id"] in run["tender_ids"]]
    ids = [t["id"] for t in scope]
    mine = [r for r in _requirements() if r["tender_id"] in ids]
    groups = [g | _inspect(g, found, assessed) for g in state.clusters["groups"]]
    approved = [g for g in groups if g["status"] == "APPROVED"]
    # Hai con số trên cùng một tập gói: làm riêng hết, và theo các nhóm đã duyệt hoặc đủ điều kiện duyệt.
    could = [g for g in groups if g["status"] != "REJECTED" and not g["problem"]]
    total = lambda chosen, sharing: solver.total_minutes(cluster.tasks(state.base_tasks, found, chosen), ids, sharing)
    grouped = {(g["work_id"], t) for g in groups if g["status"] != "REJECTED" and len(g["tender_ids"]) > 1 for t in g["tender_ids"]}
    single = [{"id": f"{w['id']}|{t}", "work_id": w["id"], "name": w["name"], "tender_id": t, "minutes": w["minutes"], "source": w["source"],
               "mandatory": any(r["mandatory"] for r in rows), "requirements": [{"id": r["id"], "text": r["quote"] or r["text"], "page": r["page"]} for r in rows]}
              for w in found.values() for t, rows in w["needs"].items() if t in ids and (w["id"], t) not in grouped]
    own = [{"id": t["id"], "name": t["name"], "tender_id": t["tender_ids"][0], "minutes": t["minutes"]} for t in state.base_tasks if not t["shared"] and t["tender_ids"][0] in ids]
    text = {r["id"]: {"id": r["id"], "tender_id": r["tender_id"], "text": r["quote"] or r["text"], "page": r["page"]} for r in mine}
    near = [n | {"a": text[n["a"]], "b": text[n["b"]]} for n in state.clusters["near"] if n["a"] in text and n["b"] in text]
    return {"run": run | {"stale": run["requirements"] != _fingerprint(mine)}, "coverage": cluster.coverage(scope, mine, found), "groups": groups, "single": single, "own": own, "near": near,
            "unqualified": [i for i in ids if assessed[i]["qualification"] != "QUALIFIED"],
            "totals": {"separate": total([], False), "approved": total(approved, True), "possible": total(could, True)}}


def _fingerprint(requirements: list[dict]) -> str:
    return cluster._sign([[r["id"], r["attribute"], r["text"], r["quote"]] for r in requirements])


@router.get("/task-analysis")
def get_analysis():
    return _view()


class Analyse(BaseModel):
    tender_ids: list[str] = Field(min_length=1, max_length=20)


@router.post("/task-analysis")
def post_analysis(body: Analyse):
    """Chạy lại trên cùng dữ liệu thì giữ nguyên nhóm và quyết định cũ, không tạo bản trùng."""
    with lock:
        ids = sorted(set(body.tender_ids))
        for i in ids:
            state.tender(i)
        planned = state.planned_tenders()
        if out := [i for i in ids if i not in {t["id"] for t in planned}]:
            raise HTTPException(409, f"Gói {', '.join(out)} chưa có danh sách việc. Lập ở bước 5 trước")
        scope = [t for t in planned if t["id"] in ids]
        mine = [r for r in _requirements() if r["tender_id"] in ids]
        if empty := [i for i in ids if not any(r["tender_id"] == i for r in mine)]:
            raise HTTPException(409, f"Gói {', '.join(empty)} chưa có yêu cầu nào từ HSMT")
        try:
            vectors, model = llm.embed([r["quote"] or r["text"] for r in mine])
            vectors = dict(zip((r["id"] for r in mine), vectors))
        except llm.AIUnavailable:
            vectors, model = None, None
        advice = reuse.find(scope, mine, state.base_tasks)
        say = {g["id"]: g for g in advice["groups"]}
        old = {g["id"]: g for g in state.clusters["groups"]} if state.clusters else {}
        groups = []
        for p in cluster.propose(_works(scope), {t["id"]: t["offered_product_id"] for t in scope}):
            kept = old.get(p["id"])
            if kept and kept["proposed"] == p["tender_ids"]:
                groups.append(kept)
                continue
            hint = say.get(p["id"], {})
            groups.append(p | {"proposed": p["tender_ids"], "version": kept["version"] + 1 if kept else 1, "status": "READY", "approver": None, "at": None, "signature": None,
                               "note": "", "reasons": hint.get("reasons", []), "checks": hint.get("differences", [])})
        taken = {(g["work_id"], t) for g in groups for t in g["tender_ids"]}
        # Nhóm người dùng tự gom thì giữ lại, miễn là không trùng gói với nhóm vừa đề xuất.
        groups += [g for g in old.values() if g.get("manual") and set(g["tender_ids"]) <= set(ids) and not any((g["work_id"], t) in taken for t in g["tender_ids"])]
        state.clusters = {"run": {"tender_ids": ids, "at": now(), "method": "embedding" if vectors else "text", "model": model, "by": advice["by"], "requirements": _fingerprint(mine)},
                          "groups": groups, "near": cluster.near_misses(mine, vectors)}
        state.log("reuse", None, f"Phân tích việc của {len(ids)} gói, có {len(groups)} nhóm dùng chung")
        return _view()


def _group(group_id: str) -> dict:
    found = next((g for g in (state.clusters or {"groups": []})["groups"] if g["id"] == group_id), None)
    if not found:
        raise HTTPException(404, "Không có nhóm việc này. Hãy phân tích lại")
    return found


def _add_group(work_id: str, tender_ids: list[str]):
    """Nhóm do người dùng tự gom, vẫn phải qua đủ các kiểm tra trước khi duyệt."""
    state.clusters["made"] = made = state.clusters.get("made", 0) + 1
    tender_ids = sorted(set(tender_ids))
    state.clusters["groups"].append({"id": f"{work_id}-M{made}", "work_id": work_id, "tender_ids": tender_ids, "proposed": tender_ids, "version": 1, "status": "READY", "approver": None,
                                     "at": None, "signature": None, "note": "", "reasons": ["Người dùng tự gom"], "checks": [], "manual": True})
    state.log("reuse", None, f"Tự gom việc {work_id} cho {', '.join(tender_ids)}")


class NewGroup(BaseModel):
    work_id: str
    tender_ids: list[str] = Field(min_length=2, max_length=20)


@router.post("/reuse-groups")
def post_group(body: NewGroup):
    with lock:
        if not state.clusters:
            raise HTTPException(409, "Hãy tách việc và tìm nhóm trước")
        needs = _works(state.planned_tenders()).get(body.work_id, {"needs": {}})["needs"]
        taken = {t for g in state.clusters["groups"] if g["work_id"] == body.work_id and len(g["tender_ids"]) > 1 for t in g["tender_ids"]}
        if len(set(body.tender_ids)) < 2 or not set(body.tender_ids) <= set(needs) - taken:
            raise HTTPException(422, "Có gói không cần việc này hoặc đã nằm trong nhóm khác")
        _add_group(body.work_id, body.tender_ids)
        return _view()


class Merge(BaseModel):
    requirement_ids: list[str] = Field(min_length=2, max_length=2)


@router.post("/reuse-groups/merge")
def post_merge(body: Merge):
    """Người dùng khẳng định hai yêu cầu của hai gói là cùng một việc. Loại tài liệu đã biết và khác nhau thì luật không cho gộp."""
    with lock:
        if not state.clusters:
            raise HTTPException(409, "Hãy tách việc và tìm nhóm trước")
        a, b = (state.requirement(i) for i in body.requirement_ids)
        if a["tender_id"] == b["tender_id"]:
            raise HTTPException(422, "Chọn hai yêu cầu ở hai gói khác nhau")
        if reuse.work_key(a) == reuse.work_key(b):
            raise HTTPException(409, "Hai yêu cầu này đã thuộc cùng một việc")
        if a["attribute"] != b["attribute"]:
            both = a["attribute"] in patterns.ATTRIBUTES and b["attribute"] in patterns.ATTRIBUTES
            raise HTTPException(409, "Không gộp được: hai loại tài liệu khác nhau, tài liệu này không thay được tài liệu kia" if both
                                else "Không gộp được: một yêu cầu chưa rõ loại tài liệu. Sửa loại của yêu cầu đó ở bước 3 trước")
        b["work"] = work_id = reuse.work_key(a)
        group = next((g for g in state.clusters["groups"] if g["work_id"] == work_id and {a["tender_id"], b["tender_id"]} & set(g["tender_ids"])), None)
        if group:  # thêm gói vào nhóm sẵn có thì phải duyệt lại
            joined = sorted({*group["tender_ids"], a["tender_id"], b["tender_id"]})
            group |= {"tender_ids": joined, "proposed": joined, "version": group["version"] + 1, "status": "READY", "approver": None, "at": None, "signature": None, "note": ""}
        else:
            _add_group(work_id, [a["tender_id"], b["tender_id"]])
        return _view()


@router.post("/task-analysis/works/{work_id}/steps")
def post_steps(work_id: str):
    """Gợi ý cách làm cho việc chưa có định mức. Giờ công vẫn do người dùng nhập."""
    work = _works(state.planned_tenders()).get(work_id)
    if not work or not work_id.startswith("N_"):
        raise HTTPException(404, "Không có việc mới này")
    return breakdown.suggest(work["name"], [r for rows in work["needs"].values() for r in rows])


class EditGroup(BaseModel):
    version: int
    tender_ids: list[str] | None = None
    core_minutes: int | None = Field(default=None, ge=15, le=200 * 60)
    reviews: dict[str, int] | None = None


@router.patch("/reuse-groups/{group_id}")
def patch_group(group_id: str, body: EditGroup):
    """Bỏ hoặc thêm lại gói, sửa giờ. Sửa xong thì phải duyệt lại."""
    with lock:
        group = _group(group_id)
        if body.version != group["version"]:
            raise HTTPException(409, "Nhóm này vừa được người khác sửa. Hãy tải lại")
        if body.tender_ids is not None:
            allowed = _works(state.planned_tenders()).get(group["work_id"], {"needs": {}})["needs"]
            other = {t for g in state.clusters["groups"] if g is not group and g["work_id"] == group["work_id"] for t in g["tender_ids"]}
            if not body.tender_ids or not set(body.tender_ids) <= set(allowed) - other:
                raise HTTPException(422, "Có gói không cần việc này hoặc đã nằm trong nhóm khác")
            group["tender_ids"] = sorted(set(body.tender_ids))
        if body.core_minutes is not None:
            group["core_minutes"] = body.core_minutes
        if body.reviews is not None:
            if not set(body.reviews) <= set(group["tender_ids"]) or not all(0 <= m <= 200 * 60 for m in body.reviews.values()):
                raise HTTPException(422, "Giờ kiểm tra riêng không hợp lệ")
            group["reviews"] = group.get("reviews", {}) | body.reviews
        group |= {"version": group["version"] + 1, "status": "READY", "approver": None, "at": None, "signature": None, "note": ""}
        state.log("reuse", None, f"Sửa nhóm việc {group_id}, bản {group['version']}")
        return _view()


class Decide(BaseModel):
    staff_id: str
    versions: dict[str, int] = Field(min_length=1)  # mã nhóm -> bản mà người duyệt đang xem
    approve: bool = True
    reason: str = Field(default="", max_length=500)


@router.post("/reuse-groups/decide")
def post_decide(body: Decide):
    from .delivery import _person
    with lock:
        who, groups = _person(body.staff_id, "manage"), [_group(i) for i in body.versions]
        if any(g["version"] != body.versions[g["id"]] for g in groups):
            raise HTTPException(409, "Có nhóm vừa được sửa. Hãy tải lại rồi duyệt")
        if not body.approve and not body.reason.strip():
            raise HTTPException(422, "Cần lý do khi giữ làm riêng")
        _, found, assessed = _context()
        seen = {g["id"]: _inspect(g, found, assessed) for g in groups}
        if body.approve and (bad := [f"{seen[g['id']].get('name', g['id'])}: {seen[g['id']]['problem']}" for g in groups if seen[g["id"]]["problem"]]):
            raise HTTPException(409, "; ".join(bad))
        for g in groups:
            g |= {"status": "APPROVED" if body.approve else "REJECTED", "approver": who["id"], "at": now(), "signature": seen[g["id"]]["signature"], "note": body.reason.strip()}
        state.log("reuse", None, f"{who['id']} {'duyệt' if body.approve else 'giữ làm riêng'} {len(groups)} nhóm việc")
        return _view()


class Effort(BaseModel):
    minutes: int = Field(ge=15, le=200 * 60)


@router.put("/task-analysis/works/{work_id}")
def put_effort(work_id: str, body: Effort):
    """Người dùng ước tính giờ cho việc chưa có định mức. Chưa nhập thì hệ thống báo thiếu, không coi là 0 giờ."""
    with lock:
        if not work_id.startswith("N_") or work_id not in _works(state.planned_tenders()):
            raise HTTPException(404, "Không có việc mới này")
        state.efforts[work_id] = body.minutes
        state.log("reuse", None, f"Nhập giờ công cho việc {work_id}")
        return _view()
