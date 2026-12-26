"""Khả năng giao hàng nếu trúng: cộng số lượng của các gói được chọn rồi so với tồn kho, nhập hàng và lắp đặt.

Tách khỏi giờ chuẩn bị hồ sơ. Thiếu dữ liệu thì ok là None (chưa rõ), không coi là giao được.
Giả định mọi gói ký hợp đồng cùng ngày, đây là trường hợp căng nhất.
"""

INSTALL = "INSTALL"


def _entry(name: str, supply: list[dict]) -> dict | None:
    """Khớp theo đầu tên hàng; nhiều mục khớp thì lấy mục cụ thể nhất."""
    found = [s for s in supply if name.lower().startswith(s["match"])]
    return max(found, key=lambda s: len(s["match"])) if found else None


def _short(due: list[tuple[int, int]], stock: int, weekly: int) -> tuple[int, int, int] | None:
    """Mốc giao đầu tiên không đủ hàng: (số ngày, cần, có)."""
    need = 0
    for days, quantity in sorted(due):
        need += quantity
        if need > (have := stock + weekly * (days // 7)):
            # Các gói cùng hạn phải cộng hết trước khi báo.
            return days, sum(q for d, q in due if d <= days), have
    return None


def check(bids: list[dict], supply: list[dict]) -> list[dict]:
    """bids: tender_id, items (hoặc None), days (hoặc None). Mỗi mặt hàng một dòng."""
    out, groups = [], {}
    for b in bids:
        if not b["items"] or not b["days"]:
            what = "danh mục hàng" if not b["items"] else "thời hạn giao"
            out.append({"id": None, "name": f"Gói {b['tender_id']}", "demand": {}, "stock": None, "weekly": None, "ok": None, "detail": f"Chưa đọc được {what} trong HSMT"})
            continue
        for i in b["items"]:
            entry = _entry(i["name"], supply)
            g = groups.setdefault(entry["id"] if entry else i["name"], {"entry": entry, "name": entry["name"] if entry else i["name"], "due": [], "demand": {}})
            g["due"].append((b["days"], i["quantity"]))
            g["demand"][b["tender_id"]] = g["demand"].get(b["tender_id"], 0) + i["quantity"]
    team = next((s for s in supply if s["id"] == INSTALL), None)
    install = [g for g in groups.values() if g["entry"] and g["entry"].get("install")]
    if team and install:
        demand = {}
        for g in install:
            for t, q in g["demand"].items():
                demand[t] = demand.get(t, 0) + q
        groups[INSTALL] = {"entry": team, "name": team["name"], "due": [d for g in install for d in g["due"]], "demand": demand}
    for g in groups.values():
        e = g["entry"]
        short = e and _short(g["due"], e["stock"], e["weekly"])
        out.append({"id": e and e["id"], "name": g["name"], "demand": g["demand"], "stock": e and e["stock"], "weekly": e and e["weekly"], "ok": None if not e else not short,
                    "detail": "Chưa có số liệu tồn kho và nhập hàng" if not e else f"Tới ngày {short[0]} cần {short[1]}, chỉ có {short[2]}" if short else "Đủ cho mọi mốc giao"})
    return sorted(out, key=lambda r: (r["ok"] is True, r["ok"] is None))
