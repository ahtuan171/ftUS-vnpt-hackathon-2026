"""Kiểm tra AI với 3 HSMT giả lập, so với yêu cầu soạn sẵn, và lưu kết quả để phát lại: make ai-check

HSMT giả lập có câu chữ đơn giản, nên con số ở đây không đại diện cho HSMT thật.
"""

import json
import sys
from pathlib import Path

from engine import llm, reuse
from engine.extract.pipeline import extract, read_pages
from engine.extract.provider import LLMProvider, ProviderNotReady

DATA = Path(__file__).resolve().parents[1] / "data"


def main() -> int:
    load = lambda name: json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))
    tenders, expected = load("tenders"), load("requirements")
    if not llm.status()["connected"]:
        print("Chưa có AI_API_KEY trong demo/.env. Xem .env.example.")
        return 1
    key = lambda r: (r["attribute"], r["operator"], r["value"], r["mandatory"], r["page"])
    for t in tenders:
        path, provider = DATA / "samples" / f"HSMT_{t['id']}_gia-lap.pdf", LLMProvider()
        try:
            rows = extract(read_pages(path), t["id"], path.name, provider)
        except ProviderNotReady as e:
            print(f"{t['id']}: không gọi được AI, {e}")
            return 1
        want, got = {key(r) for r in expected if r["tender_id"] == t["id"]}, {key(r) for r in rows}
        verified = sum(not r["needs_review"] for r in rows)
        print(f"{t['id']}: đúng {len(want & got)}/{len(want)}, thừa hoặc khác {len(got - want)}, câu gốc và dữ liệu hợp lệ {verified}/{len(rows)}. {provider.label}")
        for miss in sorted(want - got, key=str):
            print("   thiếu hoặc khác:", miss)
    found = reuse.find(tenders, expected, load("tasks"))
    print(f"Việc trùng ({found['by']}): " + "; ".join(f"{g['name']} [{', '.join(g['tender_ids'])}]" for g in found["groups"]))
    return 0 if found["by"] == "ai" else 1  # câu soạn trước cho demo không được tính là AI chạy được


if __name__ == "__main__":
    sys.exit(main())
