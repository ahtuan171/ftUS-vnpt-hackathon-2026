"""Trạng thái của bản demo: nằm trong bộ nhớ, `persist.py` lưu xuống SQLite, đọc lại từ demo/data khi đặt lại."""

import hashlib
import json
from datetime import date, datetime
from pathlib import Path

from fastapi import HTTPException

from engine import patterns, remedy, reuse, rules
from engine.extract import locate

DEMO_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = DEMO_DIR / "data"


class State:
    def __init__(self):
        self._passages = {}  # nhớ vị trí đã tìm, không lưu xuống đĩa
        self.reset()

    def reset(self):
        load = lambda name: json.loads((DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))
        self.tenders = load("tenders")
        self.requirements = load("requirements")
        self.matches = load("matches")
        self.tasks = load("tasks")
        self.base_tasks = load("tasks")  # định mức gốc, để tính lại khi đổi việc dùng chung
        self.preset = {t["id"] for t in self.tenders}  # gói mẫu có danh sách việc soạn sẵn
        self.reuse = None  # đề xuất việc trùng gần nhất
        self.approved_reuse = None  # (các nhóm, mã đã duyệt) của lần duyệt gần nhất
        self.clusters = None  # lần phân tích việc giữa các gói gần nhất và quyết định của từng nhóm
        self.efforts = {}  # mã việc mới -> số phút người dùng ước tính
        self.company = load("company")
        catalog = load("catalog")  # sản phẩm, đối tác, thời gian gia hạn
        self.catalog = {k: catalog[k] for k in ("products", "partners", "renewals")}
        self.supply = catalog["supply"]  # tồn kho, hàng về mỗi tuần, sức lắp đặt: số giả lập, sửa được
        self.profits = {t["id"]: t.pop("profit_if_won") for t in self.tenders}  # lợi nhuận dự kiến nếu trúng, người dùng nhập
        self.checks = {}  # requirement_id -> người đã kiểm tra tài liệu, cho yêu cầu không có việc trong kế hoạch
        self.company["evidence"] += catalog["evidence"]
        product_of = {e: p["id"] for p in self.catalog["products"] for e in p.pop("evidence_ids")}
        for t in self.tenders:
            t["offered_product_id"] = self.default_product
        self.portfolio = None  # kế hoạch đã duyệt, kèm lịch từng việc
        self.outputs = []  # kết quả của việc chung, mỗi kết quả một bản hiện hành và lịch sử
        self.applicability = {}  # "mã kết quả|mã gói" -> xác nhận dùng cho gói đó
        self.results = {}  # job_id -> phần chuyên gia đã làm
        self.timelogs = {}  # job_id -> giờ thực tế
        self.bids = {}  # tender_id -> hồ sơ đang soạn
        self.rejected = {}  # "mã kết quả|mã gói" -> lý do không dùng lại
        self.remedies = {}  # remedy_id -> tiến độ người dùng đã ghi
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
            e |= {"file_id": self._sample_file(f"cong-ty/{e['source']}"), "confirmed": True, "origin": "sample",
                  "product_id": product_of.get(e["id"]), "version": 1, "history": []}
            e["file_hash"] = self.file_hash(e["file_id"])
        for e in catalog["evidence"]:
            self.link_evidence(e)
        self.rebuild_tasks()

    @property
    def default_product(self) -> str:
        return self.catalog["products"][0]["id"]

    def file_hash(self, file_id: str | None) -> str | None:
        return hashlib.sha256(self.files[file_id]["data"]).hexdigest() if file_id in self.files else None

    def passage(self, evidence: dict) -> dict:
        """Đoạn trong file gốc chứng minh thời hạn hoặc giá trị đã lưu. Không thấy thì page là None."""
        if evidence["file_id"] not in self.files:
            return {"page": None, "total": 0, "text": None, "boxes": []}
        needles, value, unit = [], evidence["value"], evidence["unit"]
        if evidence["valid_until"]:
            y, m, d = evidence["valid_until"].split("-")
            needles += [f"hiệu lực đến ngày {d}/{m}/{y}", f"{d}/{m}/{y}", f"ngày {d} tháng {m} năm {y}"]
        if value is not None:
            shown = [f"{value} {unit or ''}".strip(), f"{value} tỷ đồng" if unit == "tỷ VND" else None]
            label = {"ram": "RAM", "ssd": "SSD", "warranty": "bảo hành"}.get(evidence["attribute"])
            needles += [f"{label} {s}" for s in shown if s and label] + [s for s in shown if s]
        elif not needles:
            text = patterns.ATTRIBUTES.get(evidence["attribute"])
            needles += [evidence["name"]] + ([{"business_registration": "đăng ký doanh nghiệp", "manufacturer_authorization": "ủy quyền", "financial_report": "báo cáo tài chính"}.get(evidence["attribute"], evidence["name"])] if text else [])
        key = (evidence["file_id"], evidence["file_hash"] if "file_hash" in evidence else None, tuple(needles))
        if key not in self._passages:
            self._passages[key] = locate.find(self.files[evidence["file_id"]]["data"], needles)
        return self._passages[key]

    def new_version(self, evidence: dict):
        """Giữ bản cũ trước khi sửa, để biết một kết luận trước đây dựa trên bản nào."""
        old = {k: v for k, v in evidence.items() if k != "history"}
        evidence["history"].append(old | {"replaced_at": datetime.now().isoformat(timespec="seconds")})
        evidence["version"] += 1

    def _sample_file(self, path: str) -> str | None:
        """Nạp một file giả lập của công ty. Hai tài liệu cùng nguồn dùng chung một file."""
        full = DATA_DIR / "samples" / path
        if not full.is_file():
            return None
        file_id = f"S-{full.stem}"
        self.files.setdefault(file_id, {"id": file_id, "name": full.name, "data": full.read_bytes(), "pages": None, "tender_id": None, "sample": True})
        return file_id

    def reload_sample_files(self):
        """Bản chứng chỉ mới chỉ được nạp khi gia hạn, nên phải nạp lại sau khi khôi phục."""
        for e in self.company["evidence"]:
            if e["origin"] == "sample" and e["file_id"] and e["file_id"] not in self.files:
                self._sample_file(e["source"])

    def renew_file(self, evidence: dict):
        """Bản gia hạn của tài liệu mẫu phải mở ra file mới, không phải file đã hết hạn."""
        if evidence["origin"] != "sample":
            return
        renewed = evidence["attribute"] == "iso_27001" and evidence["valid_until"] == "2027-11-30"
        evidence["file_id"] = self._sample_file("iso27001-moi_gia-lap.pdf") if renewed else None
        if evidence["file_id"]:
            evidence["source"] = "iso27001-moi_gia-lap.pdf"
        evidence["file_hash"] = self.file_hash(evidence["file_id"])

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

    def planned_tenders(self) -> list[dict]:
        """Gói mới chưa có danh sách việc thì chưa đưa vào bộ tối ưu, vì sẽ thành gói tốn 0 giờ."""
        known = {t for task in self.tasks for t in task["tender_ids"]}
        return [t for t in self.tenders if t["id"] in known]

    def rebuild_tasks(self):
        """Tính lại danh sách việc từ định mức gốc và lần duyệt việc dùng chung gần nhất."""
        tasks = reuse.apply(self.base_tasks, *self.approved_reuse) if self.approved_reuse else self.base_tasks
        self.tasks = reuse.split_by_product(tasks, {t["id"]: t["offered_product_id"] for t in self.tenders})

    def usable_evidence(self, tender_id: str) -> list[dict]:
        """Thông số chỉ lấy từ sản phẩm đang chào: không ghép RAM của máy này với SSD của máy khác."""
        allowed, product = self.scope.get(tender_id), self.tender(tender_id)["offered_product_id"]
        return [e for e in self.company["evidence"] if e["confirmed"] and e["product_id"] in (None, product)
                and (allowed is None or e["id"] in allowed)]

    def today(self) -> date:
        return date.today()

    def assess(self, tender_id: str) -> dict:
        evidence = self.usable_evidence(tender_id)
        ids = {e["id"] for e in evidence}
        hold = {r["id"]: "Chờ bạn xác nhận" for r in self.requirements if r["needs_review"]}
        hold |= {i: rules.REJECTED for i, d in self.reviews.items() if d == "rejected"}
        result = rules.assess(self.tender(tender_id), self.requirements, evidence,
                              [m for m in self.matches if m["evidence_id"] in ids], hold)
        for row in result["rows"]:
            row["review"] = self.reviews.get(row["requirement"]["id"])
        result["remedies"] = remedy.suggest(result, self.tender(tender_id), self.catalog, self.company["evidence"], ids, self.remedies, self.today())
        result["qualification"] = remedy.qualification(result, result["remedies"])
        if result["qualification"] == "INELIGIBLE":
            result["recommendation"] = "No-bid"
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
                self.unapprove(r["tender_id"], "Minh chứng đang dùng đã thay đổi")

    def unapprove(self, tender_id: str, reason: str):
        """Dữ liệu đổi thì phê duyệt cũ hết hiệu lực. Giữ lý do để người dùng biết vì sao phải duyệt lại."""
        if self.package.get(tender_id, {}).get("status") in ("READY", "APPROVED"):
            self.package[tender_id] = {"status": "DRAFT", "approver": None, "stale_reason": reason}

    def approval_snapshot(self, tender_id: str) -> dict:
        """Phê duyệt gắn với đúng phiên bản minh chứng và sản phẩm tại lúc duyệt."""
        return {"at": datetime.now().isoformat(timespec="seconds"), "offered_product_id": self.tender(tender_id)["offered_product_id"],
                "requirements": [{"id": r["requirement"]["id"], "status": r["status"], "evidence_id": r["evidence"] and r["evidence"]["id"],
                                  "evidence_version": r["evidence"] and r["evidence"]["version"]} for r in self.assess(tender_id)["rows"]]}

    def log(self, kind: str, tender_id: str | None, text: str):
        self.activity.insert(0, {"kind": kind, "tender_id": tender_id, "text": text,
                                 "at": datetime.now().isoformat(timespec="seconds")})
        del self.activity[50:]


state = State()
