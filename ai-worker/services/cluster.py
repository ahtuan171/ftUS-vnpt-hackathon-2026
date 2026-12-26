"""ClusterRequirements: gom yêu cầu giống nhau giữa các gói, bằng luật.

Chỉ gom yêu cầu có cùng mã thuộc tính. Không gom yêu cầu không có mã: backend chỉ cho dùng chung việc khi so được
điều kiện, và gom nhầm sẽ thành giờ tiết kiệm không có thật.
"""

from collections import Counter

import ai_worker_pb2 as pb
from engine.extract.openrouter import ATTRIBUTES

from .match import show


def _similarity(c: pb.Constraint, usual: pb.Constraint) -> float:
    if (c.operator, c.unit) != (usual.operator, usual.unit):
        return 0.8  # backend sẽ xét có tách riêng gói này không
    return 1.0 if _threshold(c) == _threshold(usual) else 0.9


def _threshold(c: pb.Constraint) -> float | None:
    return c.value if c.HasField("value") else None


def cluster(request: pb.ClusterRequirementsRequest) -> pb.ClusterRequirementsResponse:
    ids = [i.item_id for i in request.items]
    if len(set(ids)) != len(ids):
        raise ValueError("item_id bị lặp")
    groups: dict[str, list[pb.ClusterItem]] = {}
    for item in request.items:
        if attribute := item.requirement.constraint.attribute:
            groups.setdefault(attribute, []).append(item)

    clusters = []
    for attribute, items in groups.items():
        # So với điều kiện hay gặp nhất trong nhóm.
        key = lambda i: (i.requirement.constraint.operator, i.requirement.constraint.unit, _threshold(i.requirement.constraint))
        common = Counter(map(key, items)).most_common(1)[0][0]
        usual = next(i.requirement.constraint for i in items if key(i) == common)
        members = [(i, _similarity(i.requirement.constraint, usual)) for i in items]
        members = [(i, s) for i, s in members if s >= request.min_similarity]
        if len({i.bid_case_id for i, _ in members}) < 2:
            continue
        limits = sorted({(i.requirement.constraint.value, i.requirement.constraint.unit)
                         for i, _ in members if i.requirement.constraint.HasField("value")})
        name = ATTRIBUTES.get(attribute, attribute)
        reason = f"Cùng thuộc tính {attribute}"
        if len(limits) > 1:
            reason += f", khác ngưỡng: {'; '.join(show(v, u) for v, u in limits)}"
        clusters.append(
            pb.RequirementCluster(
                label=name[0].upper() + name[1:],
                reason=reason,
                members=[pb.ClusterMember(item_id=i.item_id, similarity=s) for i, s in members],
            )
        )
    return pb.ClusterRequirementsResponse(clusters=clusters)
