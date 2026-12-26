import ai_worker_pb2 as pb
import pytest
from engine.extract.provider import ProviderNotReady
from services import match as m
from services.cluster import cluster

GTE, EXISTS = pb.CONSTRAINT_OPERATOR_GTE, pb.CONSTRAINT_OPERATOR_EXISTS


def need(id, attribute="", operator=GTE, value=None, unit="", text="yêu cầu"):
    return pb.Requirement(
        requirement_id=id, text=text, constraint=pb.Constraint(attribute=attribute, operator=operator, value=value, unit=unit)
    )


def have(id, attribute, value=None, unit="", name="năng lực"):
    return pb.Capability(
        capability_id=id, name=name, attributes=[pb.CapabilityAttribute(attribute=attribute, value=value, unit=unit)]
    )


class FakeAI:
    model = "fake"

    def __init__(self, answer=None):
        self.answer, self.prompts = answer, []

    def complete_json(self, system, user, name, schema, label, max_tokens):
        self.prompts.append(user)
        if self.answer is None:
            raise ProviderNotReady("OpenRouter lỗi 402")
        return self.answer


def run(requirements, capabilities, ai=None, limit=5):
    request = pb.MatchCapabilitiesRequest(requirements=requirements, capabilities=capabilities, max_candidates=limit)
    response = m.match(request, ai or FakeAI())
    return response, [(c.requirement_id, c.capability_id) for c in response.candidates]


def test_capability_that_meets_the_threshold_survives_the_limit():
    ram = [have("C8", "ram", 8, "GB"), have("C24", "ram", 24, "GB"), have("C32", "ram", 32, "GB"), have("X", "ssd", 512, "GB")]
    response, pairs = run([need("R", "ram", value=32, unit="GB")], ram, limit=2)
    assert pairs == [("R", "C32"), ("R", "C24")]
    assert response.candidates[0].reason == "Cùng thuộc tính ram: 32 GB"
    assert all(0 <= c.score <= 1 for c in response.candidates)


def test_different_units_are_proposed_but_rank_last():
    _, pairs = run([need("R", "ram", value=16, unit="GB")], [have("TB", "ram", 1, "TB"), have("GB", "ram", 8, "GB")])
    assert pairs == [("R", "GB"), ("R", "TB")]


def test_known_attribute_never_asks_ai():
    ai = FakeAI({"matches": []})
    _, pairs = run([need("R", "energy_label", EXISTS)], [have("C", "iso_9001")], ai)
    assert pairs == [] and ai.prompts == []


def test_ai_is_asked_once_for_requirements_without_attribute():
    ai = FakeAI({"matches": [
        {"requirement": "R1", "capability": "C2", "reason": "cùng ISO 14001"},
        {"requirement": "R1", "capability": "C2", "reason": "lặp"},
        {"requirement": "R9", "capability": "C1", "reason": "mã lạ"},
        {"requirement": "R1", "capability": "C9", "reason": "mã lạ"},
    ]})
    caps = [have("C-ram", "ram", 16, "GB"), have("C-iso", "iso_14001", name="ISO 14001")]
    response, pairs = run([need("R-ram", "ram", value=8, unit="GB"), need("R-iso", text="Có ISO 14001")], caps, ai)
    assert pairs == [("R-ram", "C-ram"), ("R-iso", "C-iso")]
    assert response.candidates[1].reason == "AI đề xuất: cùng ISO 14001"
    assert len(ai.prompts) == 1 and "R-iso" not in ai.prompts[0]
    assert response.usage.model_version == "fake"


def test_ai_failure_keeps_attribute_matches():
    response, pairs = run([need("R1", "ram", value=8, unit="GB"), need("R2")], [have("C", "ram", 16, "GB")])
    assert pairs == [("R1", "C")] and not response.HasField("usage")


def group(items, min_similarity=0.75):
    request = pb.ClusterRequirementsRequest(min_similarity=min_similarity)
    for i, (case, requirement) in enumerate(items):
        request.items.add(item_id=str(i), bid_case_id=case, requirement=requirement)
    return cluster(request).clusters


def test_cluster_needs_two_cases_and_an_attribute():
    items = [
        ("T1", need("a", "ram", value=16, unit="GB")), ("T2", need("b", "ram", value=32, unit="GB")),
        ("T1", need("c", "ssd", value=512, unit="GB")), ("T1", need("d", "ssd", value=512, unit="GB")),
        ("T1", need("e", text="Giống hệt")), ("T2", need("f", text="Giống hệt")),
    ]
    [ram] = group(items)
    assert [(x.item_id, x.similarity) for x in ram.members] == [("0", 1.0), ("1", 0.9)]
    assert (ram.label, ram.reason) == ("Dung lượng RAM", "Cùng thuộc tính ram, khác ngưỡng: 16 GB; 32 GB")


def test_cluster_respects_min_similarity():
    items = [("T1", need("a", "ram", value=16, unit="GB")), ("T2", need("b", "ram", value=1, unit="TB"))]
    assert group(items) and not group(items, 0.85)


def test_duplicate_items_are_rejected():
    request = pb.ClusterRequirementsRequest(items=[pb.ClusterItem(item_id="a"), pb.ClusterItem(item_id="a")])
    with pytest.raises(ValueError):
        cluster(request)
