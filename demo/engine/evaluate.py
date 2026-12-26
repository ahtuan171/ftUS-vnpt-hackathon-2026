"""Đo bộ đọc theo mẫu câu, không dùng AI. Chạy: make eval

Phần 1 đối chiếu 5 HSMT giả lập với dữ liệu dùng để sinh ra chúng. Bộ đọc và các HSMT này được viết cho khớp nhau,
nên phần 1 chỉ cho biết có hỏng gì không, không phải độ chính xác trên HSMT thật.
Phần 2 dùng câu diễn đạt khác, để thấy bộ đọc bỏ sót gì.
"""

import json
from io import BytesIO
from pathlib import Path

from engine import patterns
from engine.extract.pipeline import read_pages

DATA = Path(__file__).resolve().parents[1] / "data"


def samples() -> list[tuple[str, int, int, int]]:
    """(gói, đúng, cần, thừa). Cần reportlab vì dữ liệu gốc nằm trong script sinh HSMT."""
    from engine.make_samples import OUT, TENDERS, expected_quotes
    out = []
    for key, t in TENDERS.items():
        got = {(r["attribute"], r["value"], r["mandatory"], r["page"], r["quote"]) for r in patterns.requirements(read_pages(BytesIO((OUT / t["file"]).read_bytes())))}
        want = set(expected_quotes(t))
        out.append((key, len(got & want), len(want), len(got - want)))
    return out


def paraphrases() -> dict:
    rows = json.loads((DATA / "eval" / "cau_dien_dat_khac.json").read_text(encoding="utf-8"))["rows"]
    out = {"right": 0, "wrong": [], "missed": [], "need": 0, "false": [], "none": 0}
    for r in rows:
        got = {(x["attribute"], x["value"]) for x in patterns.requirements([r["text"]])}
        if not r["attribute"]:
            out["none"] += 1
            out["false"] += [r["text"]] if got else []
            continue
        out["need"] += 1
        if got == {(r["attribute"], r["value"])}:
            out["right"] += 1
        else:
            out["wrong" if got else "missed"].append(r["text"])
    return out


def main():
    print("1. HSMT giả lập, kiểm tra hồi quy")
    for key, right, need, extra in samples():
        print(f"   {key}: đúng {right}/{need}, thừa {extra}")
    p = paraphrases()
    print(f"2. Câu diễn đạt khác: đúng {p['right']}/{p['need']}, bỏ sót {len(p['missed'])}, đọc sai {len(p['wrong'])}, nhận nhầm {len(p['false'])}/{p['none']} câu không liên quan")
    for title, key in (("Bỏ sót", "missed"), ("Đọc sai", "wrong"), ("Nhận nhầm", "false")):
        for text in p[key]:
            print(f"   {title}: {text}")


if __name__ == "__main__":
    main()
