"""Từ giá trị thô của AI đến kết luận: ép kiểu, chuẩn hóa, ghép minh chứng."""

import json

import pytest
from fastapi.testclient import TestClient

from app.server import workflow
from app.server.main import app
from engine import rules
from engine.extract.normalize import normalize_attribute, normalize_quantity
from engine.extract.pipeline import extract
from engine.match import DATA_DIR, match
from tests.test_workflow import analyse, stage


@pytest.mark.parametrize(
    "value, unit, expected",
    [
        (16, "GB", (16, "GB")),
        ("16", "GB", (16, "GB")),
        (16.0, "gb", (16, "GB")),
        ("16GB", None, (16, "GB")),
        ("16 GB", "GB", (16, "GB")),
        (1, "TB", (1024, "GB")),
        (512, "MB", (0.5, "GB")),
        ("3", "năm", (36, "tháng")),
        ("1,5", "năm", (18, "tháng")),
        ("20.000.000.000", "VNĐ", (20, "tỷ VND")),
        ("20 000 000 000", "đồng", (20, "tỷ VND")),
        ("20,000,000,000", "VND", (20, "tỷ VND")),
        ("15.500", "triệu đồng", (15.5, "tỷ VND")),
        ("6,5 tỷ đồng", None, (6.5, "tỷ VND")),
        ("0.125", "GB", (0.125, "GB")),
        ("24", " giờ ", (24, "giờ")),  # đơn vị lạ thì giữ nguyên
        (2, None, (2, None)),
        # Không chắc thì để trống
        ("1,500", "GB", (None, "GB")),
        ("16 GB", "tháng", (None, "tháng")),
        ("20 tỷ", "VND", (None, "tỷ VND")),
        ("16 hoặc 32", "GB", (None, "GB")),
        ("mười sáu", "GB", (None, "GB")),
        ("", "GB", (None, "GB")),
        (True, "GB", (None, "GB")),
        (float("nan"), "GB", (None, "GB")),
        ([16], "GB", (None, "GB")),
        (None, None, (None, None)),
    ],
)
def test_normalize_quantity(value, unit, expected):
    result = normalize_quantity(value, unit)
    assert result == expected
    assert type(result[0]) is type(expected[0])


@pytest.mark.parametrize(
    "name, expected",
    [("ram", "ram"), ("ISO 27001", "iso_27001"), ("Bảo hành", "bao_hanh"), ("Đĩa cứng", "dia_cung"), ("", None), (None, None)],
)
def test_normalize_attribute(name, expected):
    assert normalize_attribute(name) == expected


def load(name):
    return json.loads((DATA_DIR / f"{name}.json").read_text(encoding="utf-8"))


def test_demo_data_is_normalized_and_matches_are_current():
    requirements, evidence = load("requirements"), load("company")["evidence"]
    for row in requirements + evidence:
        assert normalize_quantity(row["value"], row["unit"]) == (row["value"], row["unit"]), row["id"]
        assert normalize_attribute(row["attribute"]) == row["attribute"]
    assert match(requirements, evidence) == load("matches")


def test_match_needs_same_known_attribute():
    evidence = [{"id": "E1", "attribute": "ram"}, {"id": "E2", "attribute": "ram"}, {"id": "E3", "attribute": None}]
    requirements = [{"id": "R1", "attribute": "ram"}, {"id": "R2", "attribute": "ssd"}, {"id": "R3", "attribute": None}]
    pairs = [(m["requirement_id"], m["evidence_id"]) for m in match(requirements, evidence)]
    assert pairs == [("R1", "E1"), ("R1", "E2")]


def test_rules_do_not_crash_on_text_values():
    requirement = {"id": "R", "tender_id": "T", "text": "", "type": "technical", "attribute": "ram", "operator": "gte",
                   "value": "16", "unit": "GB", "mandatory": True}
    evidence = [{"id": "E", "attribute": "ram", "name": "RAM", "value": 32, "unit": "GB", "valid_until": None}]
    row = rules.assess({"id": "T", "deadline": "2027-01-15"}, [requirement], evidence, match([requirement], evidence))["rows"][0]
    assert (row["status"], row["reason"]) == ("UNVERIFIED", "Không so sánh được")


QUOTE = "RAM tối thiểu 16 GB"
DRAFT = {"text": QUOTE, "type": "technical", "attribute": "RAM", "operator": "gte", "value": "16 GB", "unit": None,
         "mandatory": True, "page": 1, "quote": QUOTE}


class Fake:
    label = "AI giả"

    def __init__(self, *drafts):
        self.drafts = drafts

    def extract_requirements(self, pages):
        return list(self.drafts)


@pytest.mark.parametrize(
    "change, needs_review",
    [
        ({}, False),
        ({"value": "1,500"}, True),
        ({"operator": "exists", "value": None}, False),
        ({"operator": "exists"}, True),  # có ngưỡng mà AI lại ghi "phải có"
    ],
)
def test_unclear_value_needs_review(change, needs_review):
    assert extract([QUOTE], "T1", "a.pdf", Fake(DRAFT | change))[0]["needs_review"] is needs_review


@pytest.fixture
def upload(monkeypatch):
    client = TestClient(app)
    client.post("/api/reset")
    monkeypatch.setattr(workflow, "read_pages", lambda file: [f"Hồ sơ mời thầu. {QUOTE}"])

    def run(*drafts):
        monkeypatch.setattr(workflow, "get_provider", lambda: Fake(*drafts))
        file_id = client.post("/api/files", files={"file": ("a.pdf", b"%PDF-")}).json()["id"]
        assert stage(analyse(client, "T1", [file_id]), "extract")["by"] == "ai"
        assert client.post("/api/tenders/T1/confirm-extracted").json() == {"confirmed": len(drafts)}
        return client.get("/api/assessment", params={"tender_id": "T1"}).json()

    yield run
    client.post("/api/reset")


def test_uploaded_requirements_are_matched_and_assessed(upload):
    result = upload(DRAFT, DRAFT | {"attribute": "warranty", "value": "3", "unit": "năm"})
    added = [r for r in result["rows"] if r["requirement"]["id"].startswith("T1-X")]
    assert [(r["status"], r["evidence"]["id"]) for r in added] == [("MET", "E03"), ("MET", "E05")]
    assert result["recommendation"] == "Bid"

    result = upload(DRAFT | {"value": "64", "unit": "GB"})  # tải lại thì thay cả hai dòng cũ
    added = [r for r in result["rows"] if r["requirement"]["id"].startswith("T1-X")]
    assert [(r["status"], r["reason"]) for r in added] == [("NOT_MET", "32 GB < 64 GB")]
    assert result["recommendation"] == "Conditional Bid"
