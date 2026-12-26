"""Đề xuất cách bù điều kiện còn thiếu và xếp trạng thái đủ điều kiện của gói. Không dùng AI.

Đề xuất không bao giờ đổi kết luận: chỉ khi có minh chứng mới và `rules.assess` chạy lại thì yêu cầu mới Đạt.
"""

from datetime import date, timedelta

from engine import rules

PRODUCT_ATTRIBUTES = {"ram", "ssd", "warranty"}  # phải cùng thuộc một sản phẩm, không ghép từ hai máy
REVIEW_DAYS = 3  # chừa để kiểm tra và ghép hồ sơ, nên mốc cần xong sớm hơn hạn nộp

FEASIBLE, NOT_FEASIBLE, UNKNOWN = "FEASIBLE", "NOT_FEASIBLE", "UNKNOWN"
PROPOSED, ACCEPTED, IN_PROGRESS, RECEIVED, VERIFIED, REJECTED, EXPIRED = (
    "PROPOSED", "ACCEPTED_FOR_ACTION", "IN_PROGRESS", "EVIDENCE_RECEIVED", "VERIFIED", "REJECTED", "EXPIRED")
ACTIVE = {ACCEPTED, IN_PROGRESS}


def due_date(tender: dict) -> date:
    return date.fromisoformat(tender["deadline"]) - timedelta(days=REVIEW_DAYS)


def _option(row: dict, kind: str, source: str, title: str, lead_days: int | None = None, **more) -> dict:
    requirement_id = row["requirement"]["id"]
    return {"id": f"{requirement_id}.{kind}.{source}", "requirement_id": requirement_id, "kind": kind, "source_id": source,
            "title": title, "lead_time_days": lead_days, "estimated_cost_vnd": None, "partner_confirmation": None, "notes": []} | more


def _meets(req: dict, evidence: list[dict], deadline: str) -> bool:
    return any(e["attribute"] == req["attribute"] and rules.evaluate(req, e, deadline)[0] == rules.MET for e in evidence)


def _candidates(row: dict, tender: dict, requirements: list[dict], catalog: dict, evidence: list[dict], usable: set[str]) -> list[dict]:
    """evidence: cả kho. usable: mã các tài liệu gói này đang được dùng."""
    req, deadline, out = row["requirement"], tender["deadline"], []
    if row["reason"] == rules.REJECTED:
        return [_option(row, "MANUAL_REVIEW", "review", "Kiểm tra lại câu gốc và minh chứng bạn đã bác")]
    offered = tender["offered_product_id"]
    for e in evidence:
        if e["id"] not in usable and e["confirmed"] and e.get("product_id") in (None, offered) and _meets(req, [e], deadline):
            out.append(_option(row, "USE_EXISTING", e["id"], f"Dùng {e['name']} đang có trong kho", 0))
    current = row["evidence"]
    if current and current["attribute"] == req["attribute"] and current["valid_until"] and current["valid_until"] < deadline:
        out.append(_option(row, "RENEW", current["id"], f"Gia hạn {current['name']}", catalog["renewals"].get(current["id"], {}).get("lead_days")))
    product = next((p for p in catalog["products"] if p["id"] == offered), None)
    for n in catalog["partners"]:
        # Giấy tờ của hãng chỉ xin được từ hãng của sản phẩm đang chào.
        if req["attribute"] in n["documents"] and product and product["partner_id"] == n["id"]:
            out.append(_option(row, "REQUEST_DOCUMENT", n["id"], f"Xin giấy tờ từ {n['name']}", n["lead_days"], partner_confirmation="PENDING"))
    if req["attribute"] in PRODUCT_ATTRIBUTES:
        technical = [r for r in requirements if r["attribute"] in PRODUCT_ATTRIBUTES and (r["mandatory"] or r["id"] == req["id"])]
        for p in catalog["products"]:
            specs = [e for e in evidence if e.get("product_id") == p["id"] and e["confirmed"]]
            if p["id"] != offered and all(_meets(r, specs, deadline) for r in technical):
                out.append(_option(row, "SWITCH_PRODUCT", p["id"], f"Đổi sang chào {p['name']}",
                                   notes=["Cần tự xác nhận khả năng cung ứng, số lượng và giá.",
                                          "Khảo sát cấu hình và cam kết bảo hành không dùng chung được với gói chào sản phẩm khác, nên giờ công có thể tăng."]))
    if not out and row["fixable"]:
        out.append(_option(row, "MANUAL_REVIEW", "missing", "Chưa tìm thấy cách xử lý trong kho, cần người kiểm tra"))
    return out


def feasibility(option: dict, progress: dict, tender: dict, today: date) -> str:
    if option["partner_confirmation"] == "DECLINED":
        return NOT_FEASIBLE
    due = due_date(tender)
    if today > due:
        return NOT_FEASIBLE
    if option["lead_time_days"] is None:
        return UNKNOWN
    # Đã bắt đầu thì đếm từ ngày bắt đầu; quá ngày dự kiến mà chưa có thì coi như sớm nhất là hôm nay.
    start = date.fromisoformat(progress["accepted_on"]) if progress.get("accepted_on") else today
    return FEASIBLE if max(today, start + timedelta(days=option["lead_time_days"])) <= due else NOT_FEASIBLE


def _version(evidence: dict | None) -> list | None:
    return [evidence["id"], evidence["version"]] if evidence else None


def suggest(assessment: dict, tender: dict, catalog: dict, evidence: list[dict], usable: set[str], progress: dict, today: date) -> list[dict]:
    """Phương án cho từng yêu cầu chưa đạt, phương án kịp hạn đứng trước. Yêu cầu chờ xác nhận thì chưa đề xuất."""
    requirements = [r["requirement"] for r in assessment["rows"]]
    order = {FEASIBLE: 0, UNKNOWN: 1, NOT_FEASIBLE: 2}
    out = []
    for row in assessment["rows"]:
        if row["status"] == rules.MET or row["requirement"]["needs_review"]:
            continue
        options = []
        for option in _candidates(row, tender, requirements, catalog, evidence, usable):
            saved = progress.get(option["id"], {})
            option |= {k: saved[k] for k in ("lead_time_days", "estimated_cost_vnd", "partner_confirmation") if saved.get(k) is not None}
            option |= {"status": saved.get("status", PROPOSED), "owner": saved.get("owner"), "reason": saved.get("reason")}
            option["feasibility"] = feasibility(option, saved, tender, today)
            if option["status"] in ACTIVE:
                if today > due_date(tender):
                    option["status"] = EXPIRED
                elif row["evidence"] and _version(row["evidence"]) != saved.get("evidence_before"):
                    option["status"] = RECEIVED  # đã có bản mới nhưng luật vẫn chưa cho đạt
            options.append(option)
        options.sort(key=lambda o: (o["status"] == REJECTED, order[o["feasibility"]]))
        out.append({"requirement_id": row["requirement"]["id"], "mandatory": row["requirement"]["mandatory"], "options": options})
    return out


def verified(assessment: dict, tender: dict, progress: dict) -> list[dict]:
    """Phương án đã nhận làm và nay yêu cầu đã Đạt đúng bằng cách đó."""
    rows = {r["requirement"]["id"]: r for r in assessment["rows"]}
    out = []
    for remedy_id, saved in progress.items():
        row = rows.get(saved["requirement_id"])
        if not row or row["status"] != rules.MET or saved["status"] not in ACTIVE:
            continue
        evidence, kind, source = row["evidence"], saved["kind"], saved["source_id"]
        by_this = {"RENEW": evidence["id"] == source and _version(evidence) != saved["evidence_before"],
                   "USE_EXISTING": evidence["id"] == source, "SWITCH_PRODUCT": tender["offered_product_id"] == source,
                   }.get(kind, _version(evidence) != saved["evidence_before"])
        if by_this:
            out.append({"id": remedy_id, "requirement_id": saved["requirement_id"], "kind": kind, "title": saved["title"], "status": VERIFIED,
                        "owner": saved.get("owner"), "evidence_id": evidence["id"], "evidence_version": evidence["version"]})
    return out


def qualification(assessment: dict, remedies: list[dict]) -> str:
    """Chỉ QUALIFIED khi mọi điều kiện bắt buộc đã Đạt. Thiếu dữ liệu thì UNKNOWN, không tự kết luận là loại."""
    rows = assessment["rows"]
    if not rows:
        return "UNASSESSED"
    if any(r["requirement"]["needs_review"] for r in rows):
        return "UNKNOWN"
    gaps = [r for r in rows if r["requirement"]["mandatory"] and r["status"] != rules.MET]
    if not gaps:
        return "QUALIFIED"
    options = {r["requirement_id"]: [o for o in r["options"] if o["status"] != REJECTED] for r in remedies}
    results = set()
    for row in gaps:
        found = {o["feasibility"] for o in options[row["requirement"]["id"]]}
        if FEASIBLE in found:
            results.add("CONDITIONAL")
        elif UNKNOWN in found or row["status"] != rules.NOT_MET:
            results.add("UNKNOWN")
        else:
            results.add("INELIGIBLE")
    return next(q for q in ("INELIGIBLE", "UNKNOWN", "CONDITIONAL") if q in results)
