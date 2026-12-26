"""Gom việc giữa các gói: phân rã yêu cầu thành việc, tìm nhóm ứng viên, rồi kiểm từng gói có dùng chung được không.

Giống nhau về câu chữ chỉ để đề xuất. Luật ở đây mới cho biết nhóm nào được duyệt, và người dùng mới là người duyệt.
Mã việc: `S1` là việc có định mức sẵn, `N_iso_27001` là việc sinh từ yêu cầu chưa có định mức.
"""

import hashlib
import json
import math
import re
import unicodedata
from collections import Counter
from datetime import date, timedelta

from engine import planning, remedy, rules
from engine.reuse import PRODUCT_WORK, WORK_OF, work_key

REVIEW_MINUTES = 20  # định mức giả định cho việc mới, người dùng sửa được
SIMILAR = 0.6  # ngưỡng nêu cặp giống câu chữ; chỉ để hiển thị, không quyết định dùng chung
SKILL = {"certificate": "bid", "legal": "bid", "experience": "bid", "financial": "finance", "technical": "tech"}
LABEL = {"iso_27001": "Chứng chỉ ISO 27001", "manufacturer_authorization": "Giấy ủy quyền của hãng", "energy_label": "Chứng nhận tiết kiệm năng lượng"}
FULL, PARTIAL, UNIQUE, REVIEW, BLOCKED = "FULL", "PARTIAL", "UNIQUE", "REVIEW", "BLOCKED"


def _sign(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


# ---------- Phân rã ----------

def works(tenders: list[dict], requirements: list[dict], base_tasks: list[dict], efforts: dict) -> dict[str, dict]:
    """Mỗi loại việc: tên, định mức, và yêu cầu của từng gói mà việc đó phục vụ. Chưa có định mức thì minutes là None, không phải 0."""
    ids = [t["id"] for t in tenders]
    out = {t["id"]: {"id": t["id"], "name": t["name"], "skill": t["skill"], "minutes": t["minutes"], "review_minutes": t["review_minutes"],
                     "source": "template", "needs": {x: [] for x in t["tender_ids"] if x in ids}} for t in base_tasks if t["shared"]}
    for r in requirements:
        if r["tender_id"] not in ids:
            continue
        key = work_key(r)
        if key not in out:
            if key in set(WORK_OF.values()):
                continue
            effort = efforts.get(key)
            out[key] = {"id": key, "name": LABEL.get(r["attribute"]) or r["text"][:80], "skill": SKILL.get(r["type"], "bid"), "minutes": effort,
                        "review_minutes": REVIEW_MINUTES, "source": "user" if effort else "new", "needs": {}}
        # Việc có định mức mà người dùng đã bỏ khỏi danh sách của gói thì không tự thêm lại.
        if key.startswith("N_") or r["tender_id"] in out[key]["needs"]:
            out[key]["needs"].setdefault(r["tender_id"], []).append(r)
    return out


def coverage(tenders: list[dict], requirements: list[dict], found: dict[str, dict]) -> dict:
    ids = {t["id"] for t in tenders}
    mine = [r for r in requirements if r["tender_id"] in ids]
    ready = {r["id"] for w in found.values() if w["minutes"] for rows in w["needs"].values() for r in rows}
    return {"total": len(mine), "ready": len(ready), "missing": [r["id"] for r in mine if r["id"] not in ready and r["mandatory"]]}


# ---------- Tìm ứng viên ----------

def _grams(text: str) -> Counter:
    text = f" {' '.join(re.findall(r'\w+', unicodedata.normalize('NFC', text).casefold()))} "
    return Counter(text[i:i + 3] for i in range(len(text) - 2))


def lexical(a: str, b: str) -> float:
    x, y = _grams(a), _grams(b)
    size = math.sqrt(sum(v * v for v in x.values()) * sum(v * v for v in y.values()))
    return sum(v * y[k] for k, v in x.items()) / size if size else 0.0


def cosine(a: list[float], b: list[float]) -> float:
    size = math.sqrt(sum(x * x for x in a) * sum(y * y for y in b))
    return sum(x * y for x, y in zip(a, b)) / size if size else 0.0


def near_misses(requirements: list[dict], vectors: dict[str, list[float]] | None = None, limit: int = 5) -> list[dict]:
    """Các cặp giống câu chữ giữa hai gói nhưng thuộc hai việc khác nhau: nêu ra để người dùng thấy vì sao không gom."""
    text = lambda r: r["quote"] or r["text"]
    best = {}
    for n, a in enumerate(requirements):
        for b in requirements[n + 1:]:
            if a["tender_id"] == b["tender_id"] or work_key(a) == work_key(b):
                continue
            score = cosine(vectors[a["id"]], vectors[b["id"]]) if vectors else lexical(text(a), text(b))
            pair = tuple(sorted((work_key(a), work_key(b))))
            if score >= SIMILAR and score > best.get(pair, {"score": 0})["score"]:
                known = a["attribute"] in LABEL or a["attribute"] in WORK_OF, b["attribute"] in LABEL or b["attribute"] in WORK_OF
                best[pair] = {"a": a["id"], "b": b["id"], "score": round(score, 2),
                              "reason": "Hai loại tài liệu khác nhau, tài liệu này không thay được tài liệu kia" if all(known)
                              else "Chưa xác định được có cùng tài liệu hay không, cần người kiểm tra"}
    return sorted(best.values(), key=lambda p: -p["score"])[:limit]


def propose(found: dict[str, dict], product_of: dict[str, str]) -> list[dict]:
    """Nhóm ứng viên: cùng việc, và cùng sản phẩm chào nếu việc đó gắn với sản phẩm."""
    out = []
    for w in found.values():
        split = {}
        for t in w["needs"]:
            split.setdefault(product_of[t] if w["id"] in PRODUCT_WORK else None, []).append(t)
        first = True
        for product, tenders in sorted(split.items(), key=lambda g: -len(g[1])):
            if len(tenders) > 1:
                out.append({"id": w["id"] if first else f"{w['id']}-{product}", "work_id": w["id"], "tender_ids": sorted(tenders)})
                first = False
    return out


# ---------- Kiểm tra dùng chung ----------

def _need(r: dict) -> str:
    return f"{r['value']} {r['unit']}" if r["value"] is not None else "phải có"


def inspect(group: dict, work: dict, assessments: dict[str, dict], tenders: dict[str, dict], today: date) -> dict:
    """Kiểm từng gói với kết quả chung dự kiến. ok: True đạt, False không đạt, None chưa đủ căn cứ."""
    core, reviews = group.get("core_minutes") or work["minutes"], group.get("reviews", {})
    rows_of = {t: [r for r in assessments[t]["rows"] if work_key(r["requirement"]) == work["id"]] for t in group["tender_ids"]}
    products = Counter(tenders[t]["offered_product_id"] for t in group["tender_ids"])
    product = products.most_common(1)[0][0] if products else None
    # Kết quả chung chỉ có một bản cho mỗi loại tài liệu: lấy bản mà nhiều gói đang dùng nhất.
    versions = {}
    for rows in rows_of.values():
        for r in rows:
            if r["evidence"]:
                versions.setdefault(r["requirement"]["attribute"], Counter())[r["evidence"]["id"], r["evidence"]["version"]] += 1
    shared = {a: c.most_common(1)[0][0] for a, c in versions.items()}
    members = []
    for t in group["tender_ids"]:
        rows = rows_of[t]
        must = [r for r in rows if r["requirement"]["mandatory"]] or rows
        waiting = [r for r in rows if r["requirement"]["needs_review"]]
        unmet = [r for r in must if r["status"] == rules.NOT_MET]
        unknown = [r for r in must if r["status"] == rules.UNVERIFIED]
        other = [r for r in must if r["evidence"] and shared[r["requirement"]["attribute"]] != (r["evidence"]["id"], r["evidence"]["version"])]
        review = reviews.get(t, work["review_minutes"])
        days = len(planning.working_days(today + timedelta(days=1), remedy.due_date(tenders[t])))
        same = work["id"] not in PRODUCT_WORK or tenders[t]["offered_product_id"] == product
        gates = [
            ("Cùng kết quả đầu ra", True if rows else None, work["name"] if rows else "Gói này không có yêu cầu nào cần việc này"),
            ("Cùng chủ thể và sản phẩm", same, "Cùng công ty, cùng sản phẩm chào" if same and work["id"] in PRODUCT_WORK else "Cùng công ty" if same else "Gói này chào sản phẩm khác"),
            ("Điều kiện riêng của gói", False if unmet else None if waiting or unknown or not rows else True,
             (unmet or unknown)[0]["reason"] if unmet or unknown else "Còn yêu cầu chờ xác nhận" if waiting else "Mọi điều kiện bắt buộc đã đạt" if rows else "Chưa có yêu cầu để kiểm tra"),
            ("Cùng bản minh chứng", False if other else True if rows and any(r["evidence"] for r in must) else None,
             "Gói này dùng tài liệu hoặc phiên bản khác" if other else "Cùng tài liệu, cùng phiên bản" if rows else "Chưa có minh chứng"),
            ("Kịp mốc nội bộ", None if core is None else days * planning.DAY_MINUTES >= core + review, f"Còn {days} ngày làm việc tới mốc nội bộ"),
        ]
        members.append({"tender_id": t, "review_minutes": review, "gates": [{"name": n, "ok": ok, "detail": d} for n, ok, d in gates],
                        "rows": [{"requirement_id": r["requirement"]["id"], "text": r["requirement"]["quote"] or r["requirement"]["text"], "page": r["requirement"]["page"],
                                  "need": _need(r["requirement"]), "mandatory": r["requirement"]["mandatory"], "status": r["status"],
                                  "evidence": r["evidence"] and {k: r["evidence"][k] for k in ("id", "name", "source", "version", "file_id")}} for r in rows]})
    needs = {}
    for t, rows in rows_of.items():
        for r in rows:
            needs.setdefault(r["requirement"]["attribute"], {})[t] = _need(r["requirement"])
    differences = {a: by for a, by in needs.items() if len(set(by.values())) > 1}
    results = [g["ok"] for m in members for g in m["gates"]]
    kind = UNIQUE if len(members) < 2 else BLOCKED if False in results else REVIEW if None in results else PARTIAL if differences else FULL
    separate = work["minutes"] * len(members) if work["minutes"] else None
    together = core + sum(m["review_minutes"] for m in members) if core else None
    saved = separate - together if separate and together else None
    problem = {UNIQUE: "Chỉ còn một gói nên làm riêng", BLOCKED: "Có gói không dùng chung được. Bỏ gói đó khỏi nhóm",
               REVIEW: "Chưa đủ căn cứ. Xác nhận yêu cầu hoặc bổ sung minh chứng trước"}.get(kind)
    if work["minutes"] is None:
        problem = "Chưa có giờ công cho việc này"
    elif not problem and saved <= 0:
        problem = "Làm chung không ít giờ hơn làm riêng, nên giữ làm riêng"
    signature = _sign([core, work["minutes"], [[m["tender_id"], m["review_minutes"], tenders[m["tender_id"]]["deadline"], work["id"] in PRODUCT_WORK and tenders[m["tender_id"]]["offered_product_id"],
                       [[r["requirement_id"], r["need"], r["mandatory"], r["status"], r["evidence"] and [r["evidence"]["id"], r["evidence"]["version"]]] for r in m["rows"]]] for m in members]])
    return {"reuse_type": kind, "members": members, "differences": differences, "core_minutes": core, "separate_minutes": separate, "shared_minutes": together,
            "saved_minutes": saved, "problem": problem, "signature": signature}


# ---------- Danh sách việc cho kế hoạch chính ----------

def tasks(base_tasks: list[dict], found: dict[str, dict], approved: list[dict]) -> list[dict]:
    """Chỉ nhóm đã duyệt và còn hiệu lực mới làm chung; phần còn lại mỗi gói tự làm. Việc chưa có giờ công thì không đưa vào."""
    out = [t for t in base_tasks if not t["shared"]]
    for w in found.values():
        if w["minutes"] is None:
            continue
        base = {"name": w["name"], "skill": w["skill"], "minutes": w["minutes"], "review_minutes": w["review_minutes"]}
        left = set(w["needs"])
        for g in approved:
            together = [t for t in g["tender_ids"] if t in left]
            if g["work_id"] == w["id"] and len(together) > 1:
                out.append(base | {"id": g["id"], "tender_ids": together, "shared": True, "core_minutes": g.get("core_minutes") or w["minutes"], "reviews": g.get("reviews", {})})
                left -= set(together)
        out += [base | {"id": f"{w['id']}-{t}-own", "tender_ids": [t], "review_minutes": 0, "shared": False} for t in sorted(left)]
    return out
