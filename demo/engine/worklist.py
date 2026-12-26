"""Danh sách việc cho gói người dùng tự thêm: gợi ý từ định mức có sẵn và yêu cầu của gói. Không dùng AI.

Việc dùng chung giữ nguyên định mức giờ; giờ của việc riêng do người dùng quyết định.
"""

from engine.reuse import WORK_OF

TEMPLATE_TENDER = "T1"  # việc riêng của gói mẫu này là khung cho gói mới


def suggest(tender_id: str, requirements: list[dict], base_tasks: list[dict]) -> dict:
    """Đã lưu thì trả đúng danh sách đã lưu, chưa lưu thì trả gợi ý."""
    saved = any(tender_id in t["tender_ids"] for t in base_tasks)
    needs = {}
    for r in requirements:
        if work := WORK_OF.get(r["attribute"]):
            needs.setdefault(work, []).append(r["id"])
    shared = [{"id": t["id"], "name": t["name"], "skill": t["skill"], "minutes": t["minutes"],
               "on": tender_id in t["tender_ids"] if saved else t["id"] in needs,
               "requirement_ids": needs.get(t["id"], []), "with": [x for x in t["tender_ids"] if x != tender_id]}
              for t in base_tasks if t["shared"]]
    source = tender_id if saved else TEMPLATE_TENDER
    own = [{"name": t["name"], "skill": t["skill"], "minutes": t["minutes"]}
           for t in base_tasks if not t["shared"] and t["tender_ids"] == [source]]
    return {"saved": saved, "shared": shared, "own": own}


def save(tender_id: str, shared: set[str], own: list[dict], base_tasks: list[dict]) -> list[dict]:
    """Thay toàn bộ việc của gói này, không đụng tới việc của gói khác."""
    tasks = []
    for t in base_tasks:
        if t["shared"]:
            others = [x for x in t["tender_ids"] if x != tender_id]
            tasks.append(t | {"tender_ids": others + [tender_id] * (t["id"] in shared)})
        elif t["tender_ids"] != [tender_id]:
            tasks.append(t)
    return tasks + [{"id": f"{tender_id}-U{n}", "tender_ids": [tender_id], "review_minutes": 0, "shared": False} | t
                    for n, t in enumerate(own, 1)]
