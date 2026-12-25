# BidScale AI — Enhanced Entity–Relationship Model (EER)

**Version:** 0.1 — Proposed logical model | **Scope:** Target product + Round 2 MVP

**Inputs:** BidScale_AI_SRS.md (FR-01–64, BR-01–25); BidScale_AI_Data_Acquisition_Requirements.md (sections 4–8); 12 stakeholder-approved decisions. This is a design proposal, not a verified e-GP API schema or production DDL.

## 1. Modeling conventions

- PK = primary key; FK = foreign key; UK = unique key. UUID identifiers unless otherwise specified. `||` = exactly one; `o|` = zero or one; `|{` = one or more; `o{` = zero or more. M:N relationships use associative entities.
- Mermaid ER syntax does not natively express EER inheritance constraints; the separate specialization diagram and rules in section 3 are authoritative.
- Tenant-private entities carry `tenant_id` (omitted from some diagram boxes for readability); foreign keys involving private records must enforce the same tenant. Public reference data can be shared only when authorized. Tenant-uploaded nonpublic tenders are private, not promoted to public data.
- A tender is an external opportunity. A bid case is one company's pursuit of that opportunity. Never store company-specific qualification, tasks, pricing or outcomes on the shared tender record.
- Source facts, AI suggestions, verified decisions and submitted historical versions are distinct. Null means unknown/not available when appropriate, not zero or false.
- Tables are logical entities; field-level crawling requirements remain in the Data Acquisition Requirements file. MVP may use simplified implementations without discarding provenance or tenant isolation.

## 2. Overview EER

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : joins
    ORGANIZATION ||--o{ CAPABILITY : owns
    ORGANIZATION ||--o{ EMPLOYEE_RESOURCE : manages
    ORGANIZATION ||--o{ BID_CASE : pursues
    ORGANIZATION ||--o{ BID_PORTFOLIO : plans
    ORGANIZATION ||--o{ KNOWLEDGE_ITEM : owns
    TENDER ||--o{ NOTICE_VERSION : publishes
    NOTICE_VERSION ||--o{ REQUIREMENT : defines
    TENDER ||--o{ BID_CASE : pursued_as
    DOCUMENT ||--o{ DOCUMENT_VERSION : versions
    DOCUMENT_VERSION ||--o{ EVIDENCE : provides
    BID_CASE ||--o{ CAPABILITY_MATCH : evaluates
    REQUIREMENT ||--o{ CAPABILITY_MATCH : assessed_by
    CAPABILITY ||--o{ CAPABILITY_MATCH : supports
    BID_CASE ||--o{ CAPABILITY_GAP : detects
    CAPABILITY_GAP ||--o{ GAP_RESOLUTION : has
    REQUIREMENT ||--o{ CLUSTER_MEMBER : grouped_as
    REQUIREMENT_CLUSTER ||--|{ CLUSTER_MEMBER : contains
    TASK ||--o{ TASK_REQUIREMENT : addresses
    REQUIREMENT ||--o{ TASK_REQUIREMENT : linked_to
    TASK ||--o| SHARED_TASK : specializes
    TASK ||--o| UNIQUE_TASK : specializes
    BID_PORTFOLIO ||--o{ PORTFOLIO_TENDER : contains
    BID_CASE ||--o{ PORTFOLIO_TENDER : considered_in
    EMPLOYEE_RESOURCE ||--o{ RESOURCE_AVAILABILITY : has
    TASK ||--o{ TASK_EXECUTION : executed_as
    TASK_EXECUTION ||--o{ TASK_ASSIGNMENT : allocated_via
    EMPLOYEE_RESOURCE ||--o{ TASK_ASSIGNMENT : performs
    BID_CASE ||--o{ BID_PACKAGE : produces
    BID_PACKAGE ||--o{ PACKAGE_VERSION : versions
    PACKAGE_VERSION ||--o{ COMPLIANCE_FINDING : checked_by
    PACKAGE_VERSION ||--o{ APPROVAL : reviewed_by
    BID_CASE ||--o{ BID_OUTCOME : records
    KNOWLEDGE_ITEM ||--o{ KNOWLEDGE_VERSION : versions
    KNOWLEDGE_VERSION ||--o{ KNOWLEDGE_USAGE : reused_via
    TASK_EXECUTION ||--o{ KNOWLEDGE_USAGE : uses
```

## 3. EER specialization and generalization

```mermaid
flowchart TD
    C[CAPABILITY] --- CD((d / total))
    CD --- CP[PRODUCT_CAPABILITY]
    CD --- CC[CERTIFICATE_CAPABILITY]
    CD --- CE[EXPERIENCE_CAPABILITY]
    CD --- CH[PERSONNEL_CAPABILITY]
    CD --- CF[FINANCIAL_CAPABILITY]
    T[TASK] --- TD((d / total))
    TD --- S[SHARED_TASK]
    TD --- U[UNIQUE_TASK]
    D[DOCUMENT] --- DD((d / total))
    DD --- PUB[PUBLIC_DOCUMENT]
    DD --- PRIV[TENANT_DOCUMENT]
```

| Supertype | Constraint | Implementation |
|---|---|---|
| CAPABILITY | Total, disjoint by record type | Each capability assertion belongs to exactly one type; one employee or company can have multiple assertions. Subtype PK = supertype FK. Legal/other evidence can be represented by certificate/credential subtype or an explicitly added subtype if needed. |
| TASK | Total, disjoint | Each work candidate is shared or unique. A partially reusable task is represented as one common shared task plus tender-specific adaptation/review tasks, not a third overlapping subtype. |
| DOCUMENT | Total, disjoint | Each logical document record is public reference or tenant-private. A private copy of public evidence is a separate tenant-scoped record if needed. |
| USER and ROLE | M:N, not ISA | A membership may have multiple roles, and the same person may be in different organizations. |

A shared task has at least two distinct bid cases before it is approved as shared; a unique task has exactly one. Enforce with transaction-level validation (not just a subtype discriminator). Draft candidates may be incomplete but cannot be executed until validated. For cross-cycle reuse of already approved output, use KNOWLEDGE_USAGE rather than forcing a shared task with two active bids.

## 4. Detailed view A — External data and provenance

```mermaid
erDiagram
    SOURCE_SYSTEM ||--o{ CRAWL_RUN : runs
    CRAWL_RUN ||--o{ RAW_RECORD : retrieves
    SOURCE_SYSTEM ||--o{ TENDER : identifies
    ORGANIZATION_PUBLIC ||--o{ TENDER_PARTY : acts_as
    TENDER ||--o{ TENDER_PARTY : involves
    PROCUREMENT_PLAN ||--o{ PLAN_ITEM : contains
    PLAN_ITEM ||--o{ PLAN_TENDER_LINK : maps
    TENDER ||--o{ PLAN_TENDER_LINK : linked_by
    TENDER ||--o{ NOTICE_VERSION : versions
    RAW_RECORD ||--o{ NOTICE_VERSION : supports
    NOTICE_VERSION ||--o{ TENDER_LINE_ITEM : defines
    TENDER ||--o{ TENDER_EVENT : changes
    NOTICE_VERSION ||--o{ NOTICE_ATTACHMENT : includes
    DOCUMENT_VERSION ||--o{ NOTICE_ATTACHMENT : referenced_by
    DOCUMENT ||--o{ DOCUMENT_VERSION : versions
    DOCUMENT_VERSION ||--o{ EVIDENCE : locates
    NOTICE_VERSION ||--o{ REQUIREMENT : defines
    TENDER_LINE_ITEM |o--o{ REQUIREMENT : scopes
    REQUIREMENT ||--|{ REQUIREMENT_SOURCE : traced_to
    EVIDENCE ||--o{ REQUIREMENT_SOURCE : supports
    TENDER ||--o{ OPENING_RECORD : opens
    OPENING_RECORD ||--o{ OPENING_PARTICIPANT : lists
    TENDER ||--o{ AWARD : results_in
    AWARD ||--o{ AWARD_ITEM : contains
    AWARD ||--o{ CONTRACT_PUBLIC : may_lead_to
    PUBLIC_PRODUCT ||--o{ PRODUCT_SPEC : describes
    PUBLIC_PRODUCT ||--o{ PRODUCT_DOCUMENT : documented_by
    DOCUMENT_VERSION ||--o{ PRODUCT_DOCUMENT : references

    TENDER {
        uuid tender_id PK
        uuid source_id FK
        string source_package_id
        string visibility_scope
        uuid owner_tenant_id FK
        string normalized_status
    }
    NOTICE_VERSION {
        uuid notice_version_id PK
        uuid tender_id FK
        uuid raw_record_id FK
        string notice_number_raw
        datetime submission_deadline_at
        decimal package_budget_amount
        string record_hash
    }
    REQUIREMENT {
        uuid requirement_id PK
        uuid notice_version_id FK
        uuid line_item_id FK
        string category
        string mandatory_status
        string applies_at_stage
        json typed_constraint
        uuid logical_group_id FK
        string verification_status
    }
    DOCUMENT_VERSION {
        uuid version_id PK
        uuid document_id FK
        uuid supersedes_version_id FK
        string sha256
        string storage_object_key
        string parse_status
    }
    EVIDENCE {
        uuid evidence_id PK
        uuid version_id FK
        json source_locator
        string source_quote
        string verification_status
    }
```

Other source attachments (plans, opening records, awards, contracts, events) use typed link tables analogous to NOTICE_ATTACHMENT, with real FKs, not unchecked polymorphic IDs. Manual import uses an authorized source namespace and raw import record. Requirement compound logic uses `REQUIREMENT_GROUP(group_id, notice_version_id, parent_group_id, operator, applicability_condition)` plus group membership; preserve original AND/OR/NOT, scope and source. Requirement changes generate new records/supersedes links; do not overwrite submitted evidence. Public extracted requirements can be reviewed privately via tenant-specific `REQUIREMENT_REVIEW`, rather than overwriting public data.

## 5. Detailed view B — Enterprise capabilities and qualification

```mermaid
erDiagram
    ORGANIZATION ||--o{ MEMBERSHIP : has
    USER ||--o{ MEMBERSHIP : joins
    MEMBERSHIP ||--o{ MEMBERSHIP_ROLE : assigned
    ROLE ||--o{ MEMBERSHIP_ROLE : grants
    ORGANIZATION ||--o{ EMPLOYEE_RESOURCE : employs
    MEMBERSHIP |o--o| EMPLOYEE_RESOURCE : linked_to
    EMPLOYEE_RESOURCE ||--o{ RESOURCE_SKILL : has
    SKILL ||--o{ RESOURCE_SKILL : defines
    EMPLOYEE_RESOURCE ||--o{ RESOURCE_AVAILABILITY : available_in
    ORGANIZATION ||--o{ DELIVERY_CAPACITY : declares
    ORGANIZATION ||--o{ CAPABILITY : owns
    CAPABILITY ||--o| PRODUCT_CAPABILITY : isa
    CAPABILITY ||--o| CERTIFICATE_CAPABILITY : isa
    CAPABILITY ||--o| EXPERIENCE_CAPABILITY : isa
    CAPABILITY ||--o| PERSONNEL_CAPABILITY : isa
    CAPABILITY ||--o| FINANCIAL_CAPABILITY : isa
    EMPLOYEE_RESOURCE ||--o{ PERSONNEL_CAPABILITY : supports
    PUBLIC_PRODUCT |o--o{ PRODUCT_CAPABILITY : references
    PRODUCT_CAPABILITY ||--o{ SUPPLIER_COMMITMENT : backed_by
    CAPABILITY ||--o{ CAPABILITY_EVIDENCE : substantiated_by
    EVIDENCE ||--o{ CAPABILITY_EVIDENCE : links
    ORGANIZATION ||--o{ BID_CASE : pursues
    TENDER ||--o{ BID_CASE : evaluated_as
    BID_CASE ||--o{ ASSESSMENT_RUN : analyzes
    NOTICE_VERSION ||--o{ ASSESSMENT_RUN : uses
    ASSESSMENT_RUN ||--o{ REQUIREMENT_ASSESSMENT : produces
    REQUIREMENT ||--o{ REQUIREMENT_ASSESSMENT : assessed_by
    REQUIREMENT_ASSESSMENT ||--o{ CAPABILITY_MATCH : considers
    CAPABILITY ||--o{ CAPABILITY_MATCH : candidate
    CAPABILITY_MATCH ||--o{ MATCH_EVIDENCE : relies_on
    EVIDENCE ||--o{ MATCH_EVIDENCE : supports
    REQUIREMENT_ASSESSMENT ||--o{ CAPABILITY_GAP : identifies
    CAPABILITY_GAP ||--o{ GAP_RESOLUTION : has

    BID_CASE {
        uuid bid_case_id PK
        uuid tenant_id FK
        uuid tender_id FK
        string lifecycle_status
        string bid_decision
        uuid current_assessment_id FK
    }
    CAPABILITY {
        uuid capability_id PK
        uuid tenant_id FK
        string capability_type
        string verification_status
        date valid_from
        date valid_until
    }
    REQUIREMENT_ASSESSMENT {
        uuid assessment_item_id PK
        uuid assessment_run_id FK
        uuid requirement_id FK
        string status
        string rationale
        uuid reviewer_id FK
    }
    CAPABILITY_MATCH {
        uuid match_id PK
        uuid assessment_item_id FK
        uuid capability_id FK
        json proposed_value
        string comparison_result
        string review_status
    }
```

A requirement assessment may have zero matching capabilities (Unverified/Not Met), several alternatives, or multiple capabilities satisfying a compound condition. A proposed resolution is not a verified capability; acceptance requires evidence and re-assessment. Public manufacturer specs do not prove supplier commitments or delivery availability. In production, version mutable capabilities and link assessments to the exact version/snapshot.

## 6. Detailed view C — Cross-tender intelligence and optimization

```mermaid
erDiagram
    ORGANIZATION ||--o{ REQUIREMENT_CLUSTER : owns
    REQUIREMENT_CLUSTER ||--|{ CLUSTER_MEMBER : contains
    REQUIREMENT_ASSESSMENT ||--o{ CLUSTER_MEMBER : included_in
    ORGANIZATION ||--o{ TASK : owns
    TASK ||--o| SHARED_TASK : isa
    TASK ||--o| UNIQUE_TASK : isa
    REQUIREMENT_CLUSTER ||--o{ SHARED_TASK : suggests
    TASK ||--o{ TASK_REQUIREMENT : addresses
    REQUIREMENT_ASSESSMENT ||--o{ TASK_REQUIREMENT : requires
    TASK ||--|{ TASK_BID_CASE : applies_to
    BID_CASE ||--o{ TASK_BID_CASE : requires
    TASK ||--o{ TASK_DEPENDENCY : predecessor
    TASK ||--o{ TASK_DEPENDENCY : successor
    TASK ||--o{ TASK_SKILL : requires
    SKILL ||--o{ TASK_SKILL : qualifies
    ORGANIZATION ||--o{ BID_PORTFOLIO : plans
    BID_PORTFOLIO ||--o{ PORTFOLIO_VERSION : versions
    PORTFOLIO_VERSION ||--o{ PORTFOLIO_TENDER : evaluates
    BID_CASE ||--o{ PORTFOLIO_TENDER : considered_in
    PORTFOLIO_VERSION ||--o{ PORTFOLIO_TASK : plans
    TASK ||--o{ PORTFOLIO_TASK : included_in
    PORTFOLIO_VERSION ||--o{ RESOURCE_SNAPSHOT : captures
    PORTFOLIO_TASK ||--o{ PLANNED_ALLOCATION : allocates
    RESOURCE_SNAPSHOT ||--o{ PLANNED_ALLOCATION : constrains
    TASK ||--o{ TASK_EXECUTION : executed_as
    PORTFOLIO_TASK ||--o{ TASK_EXECUTION : authorizes
    TASK_EXECUTION ||--o{ TASK_ASSIGNMENT : assigned_via
    EMPLOYEE_RESOURCE ||--o{ TASK_ASSIGNMENT : performs
    TASK_ASSIGNMENT ||--o{ TIME_ENTRY : records
    TASK_EXECUTION ||--o{ TASK_OUTPUT : produces

    TASK {
        uuid task_id PK
        uuid tenant_id FK
        string task_kind
        string task_type
        string routing_mode
        decimal estimated_prep_hours
        decimal estimated_review_hours
        datetime due_at
    }
    TASK_BID_CASE {
        uuid task_id PK,FK
        uuid bid_case_id PK,FK
        string applicability_status
        decimal adaptation_hours
        decimal review_hours
    }
    PORTFOLIO_TENDER {
        uuid portfolio_version_id PK,FK
        uuid bid_case_id PK,FK
        bool selected
        decimal priority_score
        string reason
    }
    PORTFOLIO_TASK {
        uuid portfolio_task_id PK
        uuid portfolio_version_id FK
        uuid task_id FK
        decimal planned_hours
    }
    TASK_ASSIGNMENT {
        uuid assignment_id PK
        uuid execution_id FK
        uuid employee_id FK
        string assignment_status
    }
    TIME_ENTRY {
        uuid time_entry_id PK
        uuid assignment_id FK
        decimal hours
        string effort_type
        datetime recorded_at
    }
```

Important: `TASK_BID_CASE` adaptation/review fields are estimates for planning. If represented as separate UNIQUE_TASKs, do not count those estimates again in portfolio effort. `PORTFOLIO_TASK` is unique on `(portfolio_version_id, task_id)` so shared work is counted once. Draft solver runs never reserve real capacity; activation of an approved portfolio version commits allocations transactionally. Reoptimization preserves completed task executions and prevents duplicated allocations; already verified output can be reused through knowledge/output links. Task dependencies must be acyclic. The optimizer checks person/skill/time bucket, deadline, budget, confirmed qualification and separate delivery constraints.

## 7. Detailed view D — Bid preparation, approval and learning

```mermaid
erDiagram
    BID_CASE ||--o{ BID_PACKAGE : creates
    BID_PACKAGE ||--o{ PACKAGE_VERSION : versions
    PACKAGE_VERSION ||--o{ BID_CHECKLIST_ITEM : contains
    PACKAGE_VERSION ||--o{ COMPLIANCE_ROW : contains
    REQUIREMENT ||--o{ COMPLIANCE_ROW : checked_against
    COMPLIANCE_ROW ||--o{ ROW_EVIDENCE : supported_by
    EVIDENCE ||--o{ ROW_EVIDENCE : proves
    PACKAGE_VERSION ||--o{ PACKAGE_ARTIFACT : contains
    DOCUMENT_VERSION ||--o{ PACKAGE_ARTIFACT : attached_as
    TASK_OUTPUT ||--o{ OUTPUT_USAGE : reused_by
    PACKAGE_VERSION ||--o{ OUTPUT_USAGE : uses
    PACKAGE_VERSION ||--o{ COMPLIANCE_FINDING : checked_by
    REQUIREMENT |o--o{ COMPLIANCE_FINDING : relates_to
    PACKAGE_VERSION ||--o{ APPROVAL : receives
    MEMBERSHIP ||--o{ APPROVAL : decides
    PACKAGE_VERSION ||--o{ SUBMISSION : submitted_as
    BID_CASE ||--o{ BID_OUTCOME : records
    SUBMISSION ||--o{ CLARIFICATION_REQUEST : receives
    ORGANIZATION ||--o{ KNOWLEDGE_ITEM : owns
    KNOWLEDGE_ITEM ||--o{ KNOWLEDGE_VERSION : versions
    KNOWLEDGE_VERSION ||--o{ KNOWLEDGE_EVIDENCE : substantiated_by
    EVIDENCE ||--o{ KNOWLEDGE_EVIDENCE : supports
    KNOWLEDGE_VERSION ||--o{ KNOWLEDGE_USAGE : reused_via
    TASK_EXECUTION ||--o{ KNOWLEDGE_USAGE : uses

    PACKAGE_VERSION {
        uuid package_version_id PK
        uuid package_id FK
        uuid notice_version_id FK
        string review_status
        string content_hash
    }
    COMPLIANCE_ROW {
        uuid row_id PK
        uuid package_version_id FK
        uuid requirement_id FK
        string proposed_value
        string status
    }
    APPROVAL {
        uuid approval_id PK
        uuid package_version_id FK
        uuid membership_id FK
        string decision
        datetime decided_at
        string reason
    }
    KNOWLEDGE_VERSION {
        uuid knowledge_version_id PK
        uuid knowledge_id FK
        string content
        json applicability_condition
        string verification_status
        date valid_until
    }
```

For other approvals (portfolio, qualification, gap resolution, knowledge), use typed approval tables or a common decision supertype with enforced subject FKs. A submission is tied to an immutable approved version and actual user/external confirmation; prototype export does not mean submitted. New clarification responses must not silently change submitted commitments. Outcomes may be recorded as chronological events; current result derived from the latest verified event. Knowledge must be reviewed, source-backed and valid before reuse.

## 8. Key entities and relational constraints

| Entity | Key / important attributes | Integrity rule |
|---|---|---|
| ORGANIZATION | tenant_id PK, legal_name, registration_ref, settings | Private data belongs to one tenant |
| USER / MEMBERSHIP / ROLE | user_id PK; membership_id PK, tenant_id FK, user_id FK; role_id PK | Unique (tenant_id, user_id); role assignments scoped to membership |
| SOURCE_SYSTEM / CRAWL_RUN / RAW_RECORD | source_id, run_id, raw_record_id; policy_version, source_ref, fetched_at, hash | Preserve provenance and approved access scope |
| TENDER | tender_id PK, source_id FK, source_package_id, visibility_scope, owner_tenant_id | Stable source identity; do not deduplicate by title; private scope requires owner |
| NOTICE_VERSION | notice_version_id PK, tender_id FK, raw_record_id FK, record_hash | Immutable snapshots; unique version/hash per tender where appropriate |
| PLAN_TENDER_LINK | plan_item_id FK, tender_id FK, review_status | Explicit verified link; supports re-tenders and uncertain associations |
| DOCUMENT / DOCUMENT_VERSION | document_id PK, scope, owner; version_id PK, document_id FK, sha256, locator | Version immutable; source access policy remains attached |
| REQUIREMENT / REQUIREMENT_SOURCE | requirement_id PK, notice_version_id FK; requirement_id FK, evidence_id FK | Source link(s) mandatory before verification; maintain logical expression and applicability |
| CAPABILITY / CAPABILITY_EVIDENCE | capability_id PK, tenant_id FK, type; capability_id FK, evidence_id FK | Exactly one subtype; evidence must be authorized and relevant |
| BID_CASE | bid_case_id PK, tenant_id FK, tender_id FK, status | Unique (tenant_id, tender_id) for initial model; if separate lot pursuits required, add lot scope key |
| ASSESSMENT_RUN / REQUIREMENT_ASSESSMENT | assessment_run_id PK, bid_case_id FK, notice_version_id FK; assessment_item_id PK, requirement_id FK | Unique (assessment_run_id, requirement_id); correct notice and tender required |
| CAPABILITY_MATCH / MATCH_EVIDENCE | match_id PK, assessment_item_id FK, capability_id FK, status; match_id FK, evidence_id FK | Several candidates allowed; no auto-qualification from similarity |
| CAPABILITY_GAP / GAP_RESOLUTION | gap_id PK, assessment_item_id FK, type; resolution_id PK, gap_id FK, status, cost, conditions | Resolution remains candidate until verified and reassessed |
| REQUIREMENT_CLUSTER / CLUSTER_MEMBER | cluster_id PK, tenant_id FK, review_status; cluster_id FK, assessment_item_id FK, similarity_score | Unique membership per cluster; same tenant; similarity not proof of reuse |
| TASK / TASK_BID_CASE / TASK_REQUIREMENT | task_id PK, kind; task_id FK, bid_case_id FK; task_id FK, assessment_item_id FK | Approved shared tasks link >=2 cases; unique tasks link exactly 1; maintain case-specific applicability |
| RESOURCE_AVAILABILITY | availability_id PK, employee_id FK, bucket_start/end, allocated_hours, committed_hours | Prevent overlapping/conflicting buckets; availability nonnegative |
| DELIVERY_CAPACITY | delivery_capacity_id PK, tenant_id FK, capacity_type, time window, available amount, unit, certainty | Separate from bid preparation hours |
| BID_PORTFOLIO / PORTFOLIO_VERSION | portfolio_id PK, tenant_id FK; portfolio_version_id PK, objective, solver_status, input_snapshot, approval_status | Preserve scenario versions; only approved active version commits capacity |
| PORTFOLIO_TENDER / PORTFOLIO_TASK | (portfolio_version_id, bid_case_id) unique; (portfolio_version_id, task_id) unique | Selected tasks required by selected cases; count shared work once |
| TASK_EXECUTION / TASK_ASSIGNMENT / TIME_ENTRY | execution_id PK; assignment_id PK; time_entry_id PK, hours, effort_type | Actual effort counted once, including review/rework; no negative hours |
| BID_PACKAGE / PACKAGE_VERSION | package_id PK, bid_case_id FK; package_version_id PK, notice_version_id FK, content_hash | Approval and submission refer to exact version |
| COMPLIANCE_ROW / COMPLIANCE_FINDING | row_id PK, package_version_id FK, requirement_id FK; finding_id PK, severity, status | No unresolved critical issue for Ready status; explicit source and resolution |
| APPROVAL / SUBMISSION / BID_OUTCOME | approval_id PK; submission_id PK; outcome_id PK | Authorized human decision, exact version and evidence; no synthetic submission confirmation |
| KNOWLEDGE_ITEM / KNOWLEDGE_VERSION / KNOWLEDGE_USAGE | knowledge_id PK; knowledge_version_id PK; usage_id PK, execution_id FK, review_status | Verified, applicable, valid version only; record review/adaptation effort |

## 9. Global EER business constraints

1. Tenant-private references must use tenant-scoped keys/authorization, including vector retrieval and file access. Public/private scope is inherited by derived records, and derived company assessments remain private even if tender input is public.
2. All requirements and bid artifacts retain immutable input versions. A new notice or revoked evidence marks dependent active assessments, task outputs and approvals for review; historical submissions remain unchanged.
3. `Verified Met` requires applicable evidence and authorized verification. Unknown data cannot be converted to confirmed compliance. Check mandatory criteria by stage and logical group before qualification/approval.
4. Shared task applicability is checked independently for each bid case. Partial reuse requires separate adaptation/review effort; do not double-count it. Reject reuse recommendations when net effort savings are nonpositive unless a separately justified quality benefit is approved.
5. No cross-tenant shared task or knowledge reuse by default. Same-tender company-specific matching is never stored as public tender metadata.
6. Planned hours and actual hours are different facts. Shared execution time is recorded once; if reporting per-bid allocations, weights must sum to 1. Never sum full shared effort over all linked bids.
7. Solver output must pass independent constraint validation. Missing mandatory feasibility data results in conditional/unverified status, not an unconditional feasible portfolio. No reallocation or external submission without authorization.
8. Bid readiness requires complete applicable mandatory checks, resolved critical findings and valid approval of the exact current package version. Do not infer win probability from match coverage.
9. Preserve source raw monetary values, units, date precision and missing reasons. Use decimals for amounts and normalized units only when compatible.
10. Use audit/processing entities (`AUDIT_LOG`, `AI_PROCESSING_JOB`, `CRAWL_ERROR`, `ANALYTICS_EVENT`) for operational traces, model/config versions and costs. No secrets or unauthorized private content in logs.

## 10. MVP database scope

| Priority | Entities / capabilities |
|---|---|
| P0 | Organization, membership, roles; tender, notice version, document/version, evidence, requirement/source; capability and subtype data; bid case, assessments, matches, gaps; tasks and case/requirement links; resource availability; portfolio versions, selections, task plans/allocations; package version, compliance rows/findings, approvals; knowledge version and usage |
| P1 | Automated source collection, plans, opening/award records, public product references at scale; detailed supplier/partner data, clarification, financial scenarios, historical analytics |
| P2 | Direct electronic submission, larger historical backfill, validated win prediction, ERP/CRM integrations |

P0 identifies core logical entities, not a commitment to implementing every physical table in Round 2. Simple schemas/JSON fields may be used for a thin slice, but preserve provenance, review, eligibility, resource constraints and tenant boundaries.

## 11. Open design decisions

- Confirm whether bids are modeled at package or lot level; initial BID_CASE uniqueness assumes package-level pursuit.
- Confirm authoritative e-GP identifiers, attachment availability and approved data-access mechanism. Crawler field mapping has not been verified against an API.
- Confirm actual SmartReader/SmartBot API contracts, data processing policy and model provenance available in responses.
- Decide normalized tables versus JSON for typed constraints, requirement expression trees, capabilities and solver snapshots. Do not lose source evidence or enforceable integrity.
- Finalize approval permissions, scheduling granularity, retention, and database engine-specific constraints with technical team.

The overview is deliberately simplified; detailed views and explicit specialization/business constraints govern the logical model. Next deliverable would be a normalized relational schema and PostgreSQL migrations, after these decisions are agreed.
