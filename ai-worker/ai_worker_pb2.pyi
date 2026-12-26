from google.protobuf.internal import containers as _containers
from google.protobuf.internal import enum_type_wrapper as _enum_type_wrapper
from google.protobuf import descriptor as _descriptor
from google.protobuf import message as _message
from collections.abc import Iterable as _Iterable, Mapping as _Mapping
from typing import ClassVar as _ClassVar, Optional as _Optional, Union as _Union

DESCRIPTOR: _descriptor.FileDescriptor

class RequirementCategory(int, metaclass=_enum_type_wrapper.EnumTypeWrapper):
    __slots__ = ()
    REQUIREMENT_CATEGORY_UNSPECIFIED: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_LEGAL: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_CERTIFICATE: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_FINANCIAL: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_EXPERIENCE: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_PERSONNEL: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_TECHNICAL: _ClassVar[RequirementCategory]
    REQUIREMENT_CATEGORY_OTHER: _ClassVar[RequirementCategory]

class MandatoryStatus(int, metaclass=_enum_type_wrapper.EnumTypeWrapper):
    __slots__ = ()
    MANDATORY_STATUS_UNSPECIFIED: _ClassVar[MandatoryStatus]
    MANDATORY_STATUS_MANDATORY: _ClassVar[MandatoryStatus]
    MANDATORY_STATUS_SCORED: _ClassVar[MandatoryStatus]
    MANDATORY_STATUS_INFORMATIONAL: _ClassVar[MandatoryStatus]

class ConstraintOperator(int, metaclass=_enum_type_wrapper.EnumTypeWrapper):
    __slots__ = ()
    CONSTRAINT_OPERATOR_UNSPECIFIED: _ClassVar[ConstraintOperator]
    CONSTRAINT_OPERATOR_EXISTS: _ClassVar[ConstraintOperator]
    CONSTRAINT_OPERATOR_GTE: _ClassVar[ConstraintOperator]
    CONSTRAINT_OPERATOR_LTE: _ClassVar[ConstraintOperator]
    CONSTRAINT_OPERATOR_EQ: _ClassVar[ConstraintOperator]

class SolverStatus(int, metaclass=_enum_type_wrapper.EnumTypeWrapper):
    __slots__ = ()
    SOLVER_STATUS_UNSPECIFIED: _ClassVar[SolverStatus]
    SOLVER_STATUS_OPTIMAL: _ClassVar[SolverStatus]
    SOLVER_STATUS_FEASIBLE: _ClassVar[SolverStatus]
    SOLVER_STATUS_INFEASIBLE: _ClassVar[SolverStatus]
    SOLVER_STATUS_UNKNOWN: _ClassVar[SolverStatus]
REQUIREMENT_CATEGORY_UNSPECIFIED: RequirementCategory
REQUIREMENT_CATEGORY_LEGAL: RequirementCategory
REQUIREMENT_CATEGORY_CERTIFICATE: RequirementCategory
REQUIREMENT_CATEGORY_FINANCIAL: RequirementCategory
REQUIREMENT_CATEGORY_EXPERIENCE: RequirementCategory
REQUIREMENT_CATEGORY_PERSONNEL: RequirementCategory
REQUIREMENT_CATEGORY_TECHNICAL: RequirementCategory
REQUIREMENT_CATEGORY_OTHER: RequirementCategory
MANDATORY_STATUS_UNSPECIFIED: MandatoryStatus
MANDATORY_STATUS_MANDATORY: MandatoryStatus
MANDATORY_STATUS_SCORED: MandatoryStatus
MANDATORY_STATUS_INFORMATIONAL: MandatoryStatus
CONSTRAINT_OPERATOR_UNSPECIFIED: ConstraintOperator
CONSTRAINT_OPERATOR_EXISTS: ConstraintOperator
CONSTRAINT_OPERATOR_GTE: ConstraintOperator
CONSTRAINT_OPERATOR_LTE: ConstraintOperator
CONSTRAINT_OPERATOR_EQ: ConstraintOperator
SOLVER_STATUS_UNSPECIFIED: SolverStatus
SOLVER_STATUS_OPTIMAL: SolverStatus
SOLVER_STATUS_FEASIBLE: SolverStatus
SOLVER_STATUS_INFEASIBLE: SolverStatus
SOLVER_STATUS_UNKNOWN: SolverStatus

class JobMetadata(_message.Message):
    __slots__ = ("request_id", "tenant_id", "idempotency_key")
    REQUEST_ID_FIELD_NUMBER: _ClassVar[int]
    TENANT_ID_FIELD_NUMBER: _ClassVar[int]
    IDEMPOTENCY_KEY_FIELD_NUMBER: _ClassVar[int]
    request_id: str
    tenant_id: str
    idempotency_key: str
    def __init__(self, request_id: _Optional[str] = ..., tenant_id: _Optional[str] = ..., idempotency_key: _Optional[str] = ...) -> None: ...

class AIUsageMetrics(_message.Message):
    __slots__ = ("provider", "model_version", "prompt_version", "input_tokens", "output_tokens", "latency_ms", "estimated_cost_usd")
    PROVIDER_FIELD_NUMBER: _ClassVar[int]
    MODEL_VERSION_FIELD_NUMBER: _ClassVar[int]
    PROMPT_VERSION_FIELD_NUMBER: _ClassVar[int]
    INPUT_TOKENS_FIELD_NUMBER: _ClassVar[int]
    OUTPUT_TOKENS_FIELD_NUMBER: _ClassVar[int]
    LATENCY_MS_FIELD_NUMBER: _ClassVar[int]
    ESTIMATED_COST_USD_FIELD_NUMBER: _ClassVar[int]
    provider: str
    model_version: str
    prompt_version: str
    input_tokens: int
    output_tokens: int
    latency_ms: int
    estimated_cost_usd: float
    def __init__(self, provider: _Optional[str] = ..., model_version: _Optional[str] = ..., prompt_version: _Optional[str] = ..., input_tokens: _Optional[int] = ..., output_tokens: _Optional[int] = ..., latency_ms: _Optional[int] = ..., estimated_cost_usd: _Optional[float] = ...) -> None: ...

class Constraint(_message.Message):
    __slots__ = ("attribute", "operator", "value", "unit")
    ATTRIBUTE_FIELD_NUMBER: _ClassVar[int]
    OPERATOR_FIELD_NUMBER: _ClassVar[int]
    VALUE_FIELD_NUMBER: _ClassVar[int]
    UNIT_FIELD_NUMBER: _ClassVar[int]
    attribute: str
    operator: ConstraintOperator
    value: float
    unit: str
    def __init__(self, attribute: _Optional[str] = ..., operator: _Optional[_Union[ConstraintOperator, str]] = ..., value: _Optional[float] = ..., unit: _Optional[str] = ...) -> None: ...

class Requirement(_message.Message):
    __slots__ = ("requirement_id", "text", "category", "constraint")
    REQUIREMENT_ID_FIELD_NUMBER: _ClassVar[int]
    TEXT_FIELD_NUMBER: _ClassVar[int]
    CATEGORY_FIELD_NUMBER: _ClassVar[int]
    CONSTRAINT_FIELD_NUMBER: _ClassVar[int]
    requirement_id: str
    text: str
    category: RequirementCategory
    constraint: Constraint
    def __init__(self, requirement_id: _Optional[str] = ..., text: _Optional[str] = ..., category: _Optional[_Union[RequirementCategory, str]] = ..., constraint: _Optional[_Union[Constraint, _Mapping]] = ...) -> None: ...

class PageText(_message.Message):
    __slots__ = ("page_no", "text")
    PAGE_NO_FIELD_NUMBER: _ClassVar[int]
    TEXT_FIELD_NUMBER: _ClassVar[int]
    page_no: int
    text: str
    def __init__(self, page_no: _Optional[int] = ..., text: _Optional[str] = ...) -> None: ...

class PageTexts(_message.Message):
    __slots__ = ("pages",)
    PAGES_FIELD_NUMBER: _ClassVar[int]
    pages: _containers.RepeatedCompositeFieldContainer[PageText]
    def __init__(self, pages: _Optional[_Iterable[_Union[PageText, _Mapping]]] = ...) -> None: ...

class ExtractRequirementsRequest(_message.Message):
    __slots__ = ("meta", "pdf", "page_texts")
    META_FIELD_NUMBER: _ClassVar[int]
    PDF_FIELD_NUMBER: _ClassVar[int]
    PAGE_TEXTS_FIELD_NUMBER: _ClassVar[int]
    meta: JobMetadata
    pdf: bytes
    page_texts: PageTexts
    def __init__(self, meta: _Optional[_Union[JobMetadata, _Mapping]] = ..., pdf: _Optional[bytes] = ..., page_texts: _Optional[_Union[PageTexts, _Mapping]] = ...) -> None: ...

class BoundingBox(_message.Message):
    __slots__ = ("x1", "y1", "x2", "y2")
    X1_FIELD_NUMBER: _ClassVar[int]
    Y1_FIELD_NUMBER: _ClassVar[int]
    X2_FIELD_NUMBER: _ClassVar[int]
    Y2_FIELD_NUMBER: _ClassVar[int]
    x1: float
    y1: float
    x2: float
    y2: float
    def __init__(self, x1: _Optional[float] = ..., y1: _Optional[float] = ..., x2: _Optional[float] = ..., y2: _Optional[float] = ...) -> None: ...

class RequirementDraft(_message.Message):
    __slots__ = ("text", "category", "mandatory_status", "constraint", "page_no", "source_quote", "bbox", "needs_review")
    TEXT_FIELD_NUMBER: _ClassVar[int]
    CATEGORY_FIELD_NUMBER: _ClassVar[int]
    MANDATORY_STATUS_FIELD_NUMBER: _ClassVar[int]
    CONSTRAINT_FIELD_NUMBER: _ClassVar[int]
    PAGE_NO_FIELD_NUMBER: _ClassVar[int]
    SOURCE_QUOTE_FIELD_NUMBER: _ClassVar[int]
    BBOX_FIELD_NUMBER: _ClassVar[int]
    NEEDS_REVIEW_FIELD_NUMBER: _ClassVar[int]
    text: str
    category: RequirementCategory
    mandatory_status: MandatoryStatus
    constraint: Constraint
    page_no: int
    source_quote: str
    bbox: BoundingBox
    needs_review: bool
    def __init__(self, text: _Optional[str] = ..., category: _Optional[_Union[RequirementCategory, str]] = ..., mandatory_status: _Optional[_Union[MandatoryStatus, str]] = ..., constraint: _Optional[_Union[Constraint, _Mapping]] = ..., page_no: _Optional[int] = ..., source_quote: _Optional[str] = ..., bbox: _Optional[_Union[BoundingBox, _Mapping]] = ..., needs_review: _Optional[bool] = ...) -> None: ...

class ExtractRequirementsResponse(_message.Message):
    __slots__ = ("requirements", "submission_deadline", "page_count", "usage")
    REQUIREMENTS_FIELD_NUMBER: _ClassVar[int]
    SUBMISSION_DEADLINE_FIELD_NUMBER: _ClassVar[int]
    PAGE_COUNT_FIELD_NUMBER: _ClassVar[int]
    USAGE_FIELD_NUMBER: _ClassVar[int]
    requirements: _containers.RepeatedCompositeFieldContainer[RequirementDraft]
    submission_deadline: str
    page_count: int
    usage: AIUsageMetrics
    def __init__(self, requirements: _Optional[_Iterable[_Union[RequirementDraft, _Mapping]]] = ..., submission_deadline: _Optional[str] = ..., page_count: _Optional[int] = ..., usage: _Optional[_Union[AIUsageMetrics, _Mapping]] = ...) -> None: ...

class CapabilityAttribute(_message.Message):
    __slots__ = ("attribute", "value", "unit")
    ATTRIBUTE_FIELD_NUMBER: _ClassVar[int]
    VALUE_FIELD_NUMBER: _ClassVar[int]
    UNIT_FIELD_NUMBER: _ClassVar[int]
    attribute: str
    value: float
    unit: str
    def __init__(self, attribute: _Optional[str] = ..., value: _Optional[float] = ..., unit: _Optional[str] = ...) -> None: ...

class Capability(_message.Message):
    __slots__ = ("capability_id", "name", "description", "attributes")
    CAPABILITY_ID_FIELD_NUMBER: _ClassVar[int]
    NAME_FIELD_NUMBER: _ClassVar[int]
    DESCRIPTION_FIELD_NUMBER: _ClassVar[int]
    ATTRIBUTES_FIELD_NUMBER: _ClassVar[int]
    capability_id: str
    name: str
    description: str
    attributes: _containers.RepeatedCompositeFieldContainer[CapabilityAttribute]
    def __init__(self, capability_id: _Optional[str] = ..., name: _Optional[str] = ..., description: _Optional[str] = ..., attributes: _Optional[_Iterable[_Union[CapabilityAttribute, _Mapping]]] = ...) -> None: ...

class MatchCapabilitiesRequest(_message.Message):
    __slots__ = ("meta", "requirements", "capabilities", "max_candidates")
    META_FIELD_NUMBER: _ClassVar[int]
    REQUIREMENTS_FIELD_NUMBER: _ClassVar[int]
    CAPABILITIES_FIELD_NUMBER: _ClassVar[int]
    MAX_CANDIDATES_FIELD_NUMBER: _ClassVar[int]
    meta: JobMetadata
    requirements: _containers.RepeatedCompositeFieldContainer[Requirement]
    capabilities: _containers.RepeatedCompositeFieldContainer[Capability]
    max_candidates: int
    def __init__(self, meta: _Optional[_Union[JobMetadata, _Mapping]] = ..., requirements: _Optional[_Iterable[_Union[Requirement, _Mapping]]] = ..., capabilities: _Optional[_Iterable[_Union[Capability, _Mapping]]] = ..., max_candidates: _Optional[int] = ...) -> None: ...

class MatchCandidate(_message.Message):
    __slots__ = ("requirement_id", "capability_id", "score", "reason")
    REQUIREMENT_ID_FIELD_NUMBER: _ClassVar[int]
    CAPABILITY_ID_FIELD_NUMBER: _ClassVar[int]
    SCORE_FIELD_NUMBER: _ClassVar[int]
    REASON_FIELD_NUMBER: _ClassVar[int]
    requirement_id: str
    capability_id: str
    score: float
    reason: str
    def __init__(self, requirement_id: _Optional[str] = ..., capability_id: _Optional[str] = ..., score: _Optional[float] = ..., reason: _Optional[str] = ...) -> None: ...

class MatchCapabilitiesResponse(_message.Message):
    __slots__ = ("candidates", "usage")
    CANDIDATES_FIELD_NUMBER: _ClassVar[int]
    USAGE_FIELD_NUMBER: _ClassVar[int]
    candidates: _containers.RepeatedCompositeFieldContainer[MatchCandidate]
    usage: AIUsageMetrics
    def __init__(self, candidates: _Optional[_Iterable[_Union[MatchCandidate, _Mapping]]] = ..., usage: _Optional[_Union[AIUsageMetrics, _Mapping]] = ...) -> None: ...

class ClusterItem(_message.Message):
    __slots__ = ("item_id", "bid_case_id", "requirement")
    ITEM_ID_FIELD_NUMBER: _ClassVar[int]
    BID_CASE_ID_FIELD_NUMBER: _ClassVar[int]
    REQUIREMENT_FIELD_NUMBER: _ClassVar[int]
    item_id: str
    bid_case_id: str
    requirement: Requirement
    def __init__(self, item_id: _Optional[str] = ..., bid_case_id: _Optional[str] = ..., requirement: _Optional[_Union[Requirement, _Mapping]] = ...) -> None: ...

class ClusterRequirementsRequest(_message.Message):
    __slots__ = ("meta", "items", "min_similarity")
    META_FIELD_NUMBER: _ClassVar[int]
    ITEMS_FIELD_NUMBER: _ClassVar[int]
    MIN_SIMILARITY_FIELD_NUMBER: _ClassVar[int]
    meta: JobMetadata
    items: _containers.RepeatedCompositeFieldContainer[ClusterItem]
    min_similarity: float
    def __init__(self, meta: _Optional[_Union[JobMetadata, _Mapping]] = ..., items: _Optional[_Iterable[_Union[ClusterItem, _Mapping]]] = ..., min_similarity: _Optional[float] = ...) -> None: ...

class ClusterMember(_message.Message):
    __slots__ = ("item_id", "similarity")
    ITEM_ID_FIELD_NUMBER: _ClassVar[int]
    SIMILARITY_FIELD_NUMBER: _ClassVar[int]
    item_id: str
    similarity: float
    def __init__(self, item_id: _Optional[str] = ..., similarity: _Optional[float] = ...) -> None: ...

class RequirementCluster(_message.Message):
    __slots__ = ("label", "reason", "members")
    LABEL_FIELD_NUMBER: _ClassVar[int]
    REASON_FIELD_NUMBER: _ClassVar[int]
    MEMBERS_FIELD_NUMBER: _ClassVar[int]
    label: str
    reason: str
    members: _containers.RepeatedCompositeFieldContainer[ClusterMember]
    def __init__(self, label: _Optional[str] = ..., reason: _Optional[str] = ..., members: _Optional[_Iterable[_Union[ClusterMember, _Mapping]]] = ...) -> None: ...

class ClusterRequirementsResponse(_message.Message):
    __slots__ = ("clusters", "usage")
    CLUSTERS_FIELD_NUMBER: _ClassVar[int]
    USAGE_FIELD_NUMBER: _ClassVar[int]
    clusters: _containers.RepeatedCompositeFieldContainer[RequirementCluster]
    usage: AIUsageMetrics
    def __init__(self, clusters: _Optional[_Iterable[_Union[RequirementCluster, _Mapping]]] = ..., usage: _Optional[_Union[AIUsageMetrics, _Mapping]] = ...) -> None: ...

class BidCase(_message.Message):
    __slots__ = ("bid_case_id", "deadline", "priority", "mandatory")
    BID_CASE_ID_FIELD_NUMBER: _ClassVar[int]
    DEADLINE_FIELD_NUMBER: _ClassVar[int]
    PRIORITY_FIELD_NUMBER: _ClassVar[int]
    MANDATORY_FIELD_NUMBER: _ClassVar[int]
    bid_case_id: str
    deadline: str
    priority: int
    mandatory: bool
    def __init__(self, bid_case_id: _Optional[str] = ..., deadline: _Optional[str] = ..., priority: _Optional[int] = ..., mandatory: _Optional[bool] = ...) -> None: ...

class SkillRequirement(_message.Message):
    __slots__ = ("skill_code", "min_proficiency")
    SKILL_CODE_FIELD_NUMBER: _ClassVar[int]
    MIN_PROFICIENCY_FIELD_NUMBER: _ClassVar[int]
    skill_code: str
    min_proficiency: int
    def __init__(self, skill_code: _Optional[str] = ..., min_proficiency: _Optional[int] = ...) -> None: ...

class TaskUse(_message.Message):
    __slots__ = ("bid_case_id", "review_minutes")
    BID_CASE_ID_FIELD_NUMBER: _ClassVar[int]
    REVIEW_MINUTES_FIELD_NUMBER: _ClassVar[int]
    bid_case_id: str
    review_minutes: int
    def __init__(self, bid_case_id: _Optional[str] = ..., review_minutes: _Optional[int] = ...) -> None: ...

class Task(_message.Message):
    __slots__ = ("task_id", "work_minutes", "skills", "uses")
    TASK_ID_FIELD_NUMBER: _ClassVar[int]
    WORK_MINUTES_FIELD_NUMBER: _ClassVar[int]
    SKILLS_FIELD_NUMBER: _ClassVar[int]
    USES_FIELD_NUMBER: _ClassVar[int]
    task_id: str
    work_minutes: int
    skills: _containers.RepeatedCompositeFieldContainer[SkillRequirement]
    uses: _containers.RepeatedCompositeFieldContainer[TaskUse]
    def __init__(self, task_id: _Optional[str] = ..., work_minutes: _Optional[int] = ..., skills: _Optional[_Iterable[_Union[SkillRequirement, _Mapping]]] = ..., uses: _Optional[_Iterable[_Union[TaskUse, _Mapping]]] = ...) -> None: ...

class AvailabilityWindow(_message.Message):
    __slots__ = ("window_id", "start", "end", "available_minutes")
    WINDOW_ID_FIELD_NUMBER: _ClassVar[int]
    START_FIELD_NUMBER: _ClassVar[int]
    END_FIELD_NUMBER: _ClassVar[int]
    AVAILABLE_MINUTES_FIELD_NUMBER: _ClassVar[int]
    window_id: str
    start: str
    end: str
    available_minutes: int
    def __init__(self, window_id: _Optional[str] = ..., start: _Optional[str] = ..., end: _Optional[str] = ..., available_minutes: _Optional[int] = ...) -> None: ...

class EmployeeSkill(_message.Message):
    __slots__ = ("skill_code", "proficiency")
    SKILL_CODE_FIELD_NUMBER: _ClassVar[int]
    PROFICIENCY_FIELD_NUMBER: _ClassVar[int]
    skill_code: str
    proficiency: int
    def __init__(self, skill_code: _Optional[str] = ..., proficiency: _Optional[int] = ...) -> None: ...

class Employee(_message.Message):
    __slots__ = ("employee_id", "skills", "windows")
    EMPLOYEE_ID_FIELD_NUMBER: _ClassVar[int]
    SKILLS_FIELD_NUMBER: _ClassVar[int]
    WINDOWS_FIELD_NUMBER: _ClassVar[int]
    employee_id: str
    skills: _containers.RepeatedCompositeFieldContainer[EmployeeSkill]
    windows: _containers.RepeatedCompositeFieldContainer[AvailabilityWindow]
    def __init__(self, employee_id: _Optional[str] = ..., skills: _Optional[_Iterable[_Union[EmployeeSkill, _Mapping]]] = ..., windows: _Optional[_Iterable[_Union[AvailabilityWindow, _Mapping]]] = ...) -> None: ...

class OptimizePortfolioRequest(_message.Message):
    __slots__ = ("meta", "bid_cases", "tasks", "employees", "time_limit_seconds")
    META_FIELD_NUMBER: _ClassVar[int]
    BID_CASES_FIELD_NUMBER: _ClassVar[int]
    TASKS_FIELD_NUMBER: _ClassVar[int]
    EMPLOYEES_FIELD_NUMBER: _ClassVar[int]
    TIME_LIMIT_SECONDS_FIELD_NUMBER: _ClassVar[int]
    meta: JobMetadata
    bid_cases: _containers.RepeatedCompositeFieldContainer[BidCase]
    tasks: _containers.RepeatedCompositeFieldContainer[Task]
    employees: _containers.RepeatedCompositeFieldContainer[Employee]
    time_limit_seconds: int
    def __init__(self, meta: _Optional[_Union[JobMetadata, _Mapping]] = ..., bid_cases: _Optional[_Iterable[_Union[BidCase, _Mapping]]] = ..., tasks: _Optional[_Iterable[_Union[Task, _Mapping]]] = ..., employees: _Optional[_Iterable[_Union[Employee, _Mapping]]] = ..., time_limit_seconds: _Optional[int] = ...) -> None: ...

class WindowMinutes(_message.Message):
    __slots__ = ("window_id", "minutes")
    WINDOW_ID_FIELD_NUMBER: _ClassVar[int]
    MINUTES_FIELD_NUMBER: _ClassVar[int]
    window_id: str
    minutes: int
    def __init__(self, window_id: _Optional[str] = ..., minutes: _Optional[int] = ...) -> None: ...

class Assignment(_message.Message):
    __slots__ = ("task_id", "review_bid_case_id", "employee_id", "windows")
    TASK_ID_FIELD_NUMBER: _ClassVar[int]
    REVIEW_BID_CASE_ID_FIELD_NUMBER: _ClassVar[int]
    EMPLOYEE_ID_FIELD_NUMBER: _ClassVar[int]
    WINDOWS_FIELD_NUMBER: _ClassVar[int]
    task_id: str
    review_bid_case_id: str
    employee_id: str
    windows: _containers.RepeatedCompositeFieldContainer[WindowMinutes]
    def __init__(self, task_id: _Optional[str] = ..., review_bid_case_id: _Optional[str] = ..., employee_id: _Optional[str] = ..., windows: _Optional[_Iterable[_Union[WindowMinutes, _Mapping]]] = ...) -> None: ...

class SkillShortage(_message.Message):
    __slots__ = ("skill_code", "need_minutes", "have_minutes")
    SKILL_CODE_FIELD_NUMBER: _ClassVar[int]
    NEED_MINUTES_FIELD_NUMBER: _ClassVar[int]
    HAVE_MINUTES_FIELD_NUMBER: _ClassVar[int]
    skill_code: str
    need_minutes: int
    have_minutes: int
    def __init__(self, skill_code: _Optional[str] = ..., need_minutes: _Optional[int] = ..., have_minutes: _Optional[int] = ...) -> None: ...

class ExcludedBidCase(_message.Message):
    __slots__ = ("bid_case_id", "shortages", "reason")
    BID_CASE_ID_FIELD_NUMBER: _ClassVar[int]
    SHORTAGES_FIELD_NUMBER: _ClassVar[int]
    REASON_FIELD_NUMBER: _ClassVar[int]
    bid_case_id: str
    shortages: _containers.RepeatedCompositeFieldContainer[SkillShortage]
    reason: str
    def __init__(self, bid_case_id: _Optional[str] = ..., shortages: _Optional[_Iterable[_Union[SkillShortage, _Mapping]]] = ..., reason: _Optional[str] = ...) -> None: ...

class OptimizePortfolioResponse(_message.Message):
    __slots__ = ("status", "selected_bid_case_ids", "excluded", "assignments", "total_minutes", "solve_ms")
    STATUS_FIELD_NUMBER: _ClassVar[int]
    SELECTED_BID_CASE_IDS_FIELD_NUMBER: _ClassVar[int]
    EXCLUDED_FIELD_NUMBER: _ClassVar[int]
    ASSIGNMENTS_FIELD_NUMBER: _ClassVar[int]
    TOTAL_MINUTES_FIELD_NUMBER: _ClassVar[int]
    SOLVE_MS_FIELD_NUMBER: _ClassVar[int]
    status: SolverStatus
    selected_bid_case_ids: _containers.RepeatedScalarFieldContainer[str]
    excluded: _containers.RepeatedCompositeFieldContainer[ExcludedBidCase]
    assignments: _containers.RepeatedCompositeFieldContainer[Assignment]
    total_minutes: int
    solve_ms: int
    def __init__(self, status: _Optional[_Union[SolverStatus, str]] = ..., selected_bid_case_ids: _Optional[_Iterable[str]] = ..., excluded: _Optional[_Iterable[_Union[ExcludedBidCase, _Mapping]]] = ..., assignments: _Optional[_Iterable[_Union[Assignment, _Mapping]]] = ..., total_minutes: _Optional[int] = ..., solve_ms: _Optional[int] = ...) -> None: ...
