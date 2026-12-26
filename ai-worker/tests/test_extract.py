import ai_worker_pb2 as pb
import pytest
from engine.extract.ocr import OcrText
from engine.extract.provider import ProviderBusy
from services import extract as m

PAGES = [
    "Thời điểm đóng thầu: 9 giờ 00 phút, ngày 15 tháng 01 năm 2027.",
    "RAM tối thiểu 16 GB. Khuyến khích có ISO 14001. Doanh thu tối thiểu 20.000.000.000 đồng.",
]
RAM = dict(text="RAM tối thiểu 16 GB", type="technical", attribute="ram", operator="gte", value="16", unit="GB",
           mandatory=True, page=2, quote="RAM tối thiểu 16 GB")
DEADLINE = {"deadline": "2027-01-15T09:00", "page": 1, "quote": "9 giờ 00 phút, ngày 15 tháng 01 năm 2027"}


class Fake:
    model = "fake"

    def __init__(self, drafts=(RAM,), deadline=DEADLINE):
        self.drafts, self.deadline, self.usage = drafts, deadline, {"input_tokens": 5, "output_tokens": 2, "cost_usd": 0.5}

    def extract_requirements(self, pages):
        return [dict(d) for d in self.drafts]

    def complete_json(self, *args):
        if isinstance(self.deadline, Exception):
            raise self.deadline
        return self.deadline


def request(pages=PAGES):
    return pb.ExtractRequirementsRequest(page_texts=pb.PageTexts(pages=[pb.PageText(page_no=i, text=t) for i, t in enumerate(pages, 1)]))


def test_full_response():
    r = m.extract(request(), Fake())
    [ram] = r.requirements
    assert (ram.constraint.attribute, ram.constraint.operator) == ("ram", pb.CONSTRAINT_OPERATOR_GTE)
    assert (ram.constraint.value, ram.constraint.unit, ram.page_no, ram.needs_review) == (16, "GB", 2, False)
    assert (ram.category, ram.mandatory_status) == (pb.REQUIREMENT_CATEGORY_TECHNICAL, pb.MANDATORY_STATUS_MANDATORY)
    assert (r.submission_deadline, r.page_count) == ("2027-01-15T09:00:00+07:00", 2)
    assert (r.usage.input_tokens, r.usage.output_tokens, r.usage.estimated_cost_usd) == (5, 2, 0.5)
    assert r.usage.model_version == "fake" and r.usage.prompt_version


def draft(**changes):
    return m.to_message(RAM | changes, PAGES)


def test_units_are_converted_to_the_contract():
    money = draft(attribute="annual_revenue", value="20.000.000.000", unit="đồng", quote="Doanh thu tối thiểu 20.000.000.000 đồng")
    assert (money.constraint.value, money.constraint.unit, money.needs_review) == (20, "tỷ VND", False)


def test_unknown_values_are_left_empty_not_zero():
    unread = draft(value=None)
    assert not unread.constraint.HasField("value") and unread.needs_review
    exists = draft(attribute=None, operator="exists", value=None, unit=None, mandatory=False, quote="Khuyến khích có ISO 14001")
    assert not exists.constraint.HasField("value") and not exists.needs_review
    assert (exists.constraint.attribute, exists.mandatory_status) == ("", pb.MANDATORY_STATUS_SCORED)


def test_uncertain_drafts_need_review():
    assert draft(quote="RAM tối thiểu 32 GB").needs_review
    assert draft(unit=None).needs_review
    unclear = draft(mandatory=None)
    assert unclear.needs_review and unclear.mandatory_status == pb.MANDATORY_STATUS_UNSPECIFIED
    wrong_page = draft(page=9)
    assert wrong_page.needs_review and wrong_page.page_no == 0
    assert m.to_message(RAM | {"page": 1}, [OcrText("RAM tối thiểu 16 GB")]).needs_review


@pytest.mark.parametrize(
    "change",
    [{"deadline": None}, {"deadline": "2027-01-15"}, {"deadline": "2027-01-16T09:00"}, {"deadline": "2027-01-15T10:00"},
     {"deadline": "2027-01-15T09:30"}, {"page": 2}, {"quote": ""}, {"quote": None}, {"page": None}],
)
def test_deadline_without_proof_is_dropped(change):
    assert m.check_deadline(DEADLINE | change, PAGES) is None


def test_deadline_failure_does_not_lose_requirements():
    r = m.extract(request(), Fake(deadline=ProviderBusy("mạng")))
    assert len(r.requirements) == 1 and not r.HasField("submission_deadline")


def test_no_ai_call_when_backend_stopped_waiting():
    with pytest.raises(TimeoutError):
        m.extract(request(), Fake(), still_wanted=lambda: False)


@pytest.mark.parametrize(
    "bad",
    [pb.ExtractRequirementsRequest(), pb.ExtractRequirementsRequest(pdf=b"%PDF-"), request([]), request(["  "]),
     pb.ExtractRequirementsRequest(page_texts=pb.PageTexts(pages=[pb.PageText(page_no=2**31 - 1, text="a")])),
     pb.ExtractRequirementsRequest(page_texts=pb.PageTexts(pages=[pb.PageText(page_no=1, text="a")] * 2))],
)
def test_bad_input_is_rejected(bad):
    with pytest.raises(ValueError):
        m.extract(bad, Fake())
