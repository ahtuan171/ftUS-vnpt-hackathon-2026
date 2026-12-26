"""Ghép yêu cầu với minh chứng có cùng thuộc tính. Chỉ đề xuất ứng viên, `rules.py` mới kết luận.

Đổi requirements.json hoặc company.json thì chạy lại để ghi data/matches.json:
    uv run python -m engine.match
"""

import json
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "data"


def match(requirements: list[dict], evidence: list[dict]) -> list[dict]:
    """Khớp đúng tên thuộc tính nên `score` luôn là 1; giữ trường này cho giao ước dữ liệu."""
    return [
        {"requirement_id": r["id"], "evidence_id": e["id"], "score": 1.0}
        for r in requirements
        for e in evidence
        if r["attribute"] and r["attribute"] == e["attribute"]
    ]


if __name__ == "__main__":
    load = lambda name: json.loads((DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))
    requirements = load("requirements")
    matches = match(requirements, load("company")["evidence"])
    text = json.dumps(matches, ensure_ascii=False, indent=2) + "\n"
    (DATA_DIR / "matches.json").write_text(text, encoding="utf-8")
    print(f"Đã ghi {len(matches)} cặp vào data/matches.json")
    matched = {m["requirement_id"] for m in matches}
    for r in requirements:
        if r["id"] not in matched:
            print(f"Chưa có minh chứng: {r['id']} ({r['attribute']}) {r['text']}")
