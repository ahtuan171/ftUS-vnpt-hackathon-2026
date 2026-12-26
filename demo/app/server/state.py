"""Trạng thái của bản demo: nằm trong bộ nhớ, đọc lại từ demo/data khi đặt lại."""

import json
from datetime import datetime
from pathlib import Path

from fastapi import HTTPException

from engine import reuse, rules

DEMO_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = DEMO_DIR / "data"


class State:
    def __init__(self):
        self.reset()

    def reset(self):
        load = lambda name: json.loads((DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))
        self.tenders = load("tenders")
        self.requirements = load("requirements")
        self.matches = load("matches")
        self.norm = load("tasks")  # định mức giờ của các gói mẫu, gói mới dùng theo
        self.shared_by = {t["id"]: t["tender_ids"] for t in self.norm if t["shared"]}  # việc nào các gói nào làm chung
        self.triage = {}  # tender_id -> {"gaps", "tasks", "by", "note"} của lần chia việc gần nhất
        self.reuse = None  # đề xuất việc trùng gần nhất
        self.company = load("company")
        self.package = {}  # tender_id -> {"status": READY | APPROVED, "approver": str | None}
        self.scope = {}  # tender_id -> tập evidence_id được dùng; không có thì dùng cả kho
        self.reviews = {}  # requirement_id -> "confirmed" | "rejected"
        self.runs = []
        self.activity = []
        self.files = {}  # file_id -> {id, name, data, pages, tender_id, sample}
        for t in self.tenders:
            path = DATA_DIR / "samples" / f"HSMT_{t['id']}_gia-lap.pdf"
            if path.is_file():
                self.files[f"S-{t['id']}"] = {"id": f"S-{t['id']}", "name": path.name, "data": path.read_bytes(),
                                              "pages": None, "tender_id": t["id"], "sample": True}
        for r in self.requirements:
            r["file_id"] = f"S-{r['tender_id']}" if f"S-{r['tender_id']}" in self.files else None
            r["origin"] = "sample"
        for e in self.company["evidence"]:
            e |= {"file_id": self._sample_file(f"cong-ty/{e['source']}"), "confirmed": True, "origin": "sample"}

    def _sample_file(self, path: str) -> str | None:
        """Nạp một file giả lập của công ty. Hai tài liệu cùng nguồn dùng chung một file."""
        full = DATA_DIR / "samples" / path
        if not full.is_file():
            return None
        file_id = f"S-{full.stem}"
        self.files.setdefault(file_id, {"id": file_id, "name": full.name, "data": full.read_bytes(), "pages": None, "tender_id": None, "sample": True})
        return file_id

    def renew_file(self, evidence: dict):
        """Bản gia hạn của tài liệu mẫu phải mở ra file mới, không phải file đã hết hạn."""
        if evidence["origin"] != "sample":
            return
        renewed = evidence["attribute"] == "iso_27001" and evidence["valid_until"] == "2027-11-30"
        evidence["file_id"] = self._sample_file("iso27001-moi_gia-lap.pdf") if renewed else None
        if evidence["file_id"]:
            evidence["source"] = "iso27001-moi_gia-lap.pdf"

    def tender(self, tender_id: str) -> dict:
        found = next((t for t in self.tenders if t["id"] == tender_id), None)
        if not found:
            raise HTTPException(404, f"Không có gói thầu {tender_id}")
        return found

    def requirement(self, requirement_id: str) -> dict:
        found = next((r for r in self.requirements if r["id"] == requirement_id), None)
        if not found:
            raise HTTPException(404, f"Không có yêu cầu {requirement_id}")
        return found

    def why_unplanned(self, tender_id: str) -> str | None:
        """Lý do chưa đưa gói vào bộ tối ưu. Gói mẫu luôn được xét."""
        if any(tender_id in t["tender_ids"] for t in self.norm):
            return None
        rows = self.assess(tender_id)
        if not rows["rows"]:
            return "Gói này chưa có yêu cầu nào"
        if any(r["requirement"]["needs_review"] for r in rows["rows"]):
            return "Cần bạn xác nhận hết yêu cầu trước, rồi mới xếp giờ cho gói này"
        return "Công ty không đạt điều kiện bắt buộc nên không xếp giờ cho gói này" if rows["recommendation"] == "No-bid" else None

    def planned_tenders(self) -> list[dict]:
        return [t for t in self.tenders if self.why_unplanned(t["id"]) is None]

    @property
    def base_tasks(self) -> list[dict]:
        """Việc của mọi gói đang xét, trước khi chia việc nào làm chung."""
        sample = {x for t in self.norm for x in t["tender_ids"]}
        return reuse.with_tenders(self.norm, [t["id"] for t in self.planned_tenders() if t["id"] not in sample])

    @property
    def tasks(self) -> list[dict]:
        """Gói mới tự làm riêng mọi việc cho tới khi người dùng duyệt việc làm chung."""
        return reuse.split(self.base_tasks, self.shared_by)

    def usable_evidence(self, tender_id: str) -> list[dict]:
        allowed = self.scope.get(tender_id)
        return [e for e in self.company["evidence"] if e["confirmed"] and (allowed is None or e["id"] in allowed)]

    def assess(self, tender_id: str) -> dict:
        evidence = self.usable_evidence(tender_id)
        ids = {e["id"] for e in evidence}
        hold = {r["id"]: "Chờ bạn xác nhận" for r in self.requirements if r["needs_review"]}
        hold |= {i: rules.REJECTED for i, d in self.reviews.items() if d == "rejected"}
        result = rules.assess(self.tender(tender_id), self.requirements, evidence,
                              [m for m in self.matches if m["evidence_id"] in ids], hold)
        for row in result["rows"]:
            row["review"] = self.reviews.get(row["requirement"]["id"])
        return result

    def link_evidence(self, evidence: dict):
        """Nối tài liệu đã xác nhận với mọi yêu cầu cùng thuộc tính. So khớp chính xác, không dùng AI."""
        for r in self.requirements:
            if r["attribute"] == evidence["attribute"] and not any(
                    m["requirement_id"] == r["id"] and m["evidence_id"] == evidence["id"] for m in self.matches):
                self.matches.append({"requirement_id": r["id"], "evidence_id": evidence["id"], "score": 1.0})

    def invalidate_users_of(self, evidence_id: str):
        """BR-12, BR-17: đổi minh chứng thì hồ sơ đang dùng nó phải duyệt lại."""
        used_by = {m["requirement_id"] for m in self.matches if m["evidence_id"] == evidence_id}
        for r in self.requirements:
            if r["id"] in used_by:
                self.package.pop(r["tender_id"], None)

    def log(self, kind: str, tender_id: str | None, text: str):
        self.activity.insert(0, {"kind": kind, "tender_id": tender_id, "text": text,
                                 "at": datetime.now().isoformat(timespec="seconds")})
        del self.activity[50:]


state = State()
