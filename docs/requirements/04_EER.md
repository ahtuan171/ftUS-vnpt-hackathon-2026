# BidScale AI — Kiến trúc EER & ERD chuẩn 3NF

> **Version:** 0.6 — Normalized 3NF Logical Architecture (Lot-level, Two-Envelope, Immutable 1:0..1 Submission, 2-Layer JSONB Validation)
>
> **Scope:** Target Product + Round 2 MVP (`P0` / `P1` / `P2`)
>
> **Inputs:** `01_SRS.md` (`FR-01–64`), `02_Business_Rules_and_Formulas.md` (`BR-01–29`), `03_system_design_document_technical_use_cases.md`, và 4 quyết định thiết kế đã chốt.
>
> **Database Target:** PostgreSQL 16 (hỗ trợ `UNIQUE NULLS NOT DISTINCT`, `btree_gist`, Row-Level Security fail-closed).

## Phần 1. Quy ước mô hình hóa & 4 Quyết định thiết kế đã chốt

### 1.1. Quy ước ký hiệu

* `PK` = Primary Key | `FK` = Foreign Key | `UK` = Unique Key | `CFK` = Composite Foreign Key (đảm bảo cùng `tenant_id`, `tender_id`, `notice_version_id`).
* **Ký hiệu bản số Mermaid:** `||` = đúng 1 (`1..1`) | `o|` = 0 hoặc 1 (`0..1`) | `|{` = 1 hoặc nhiều (`1..N`) | `o{` = 0 hoặc nhiều (`0..N`).
* `TENDER` là cơ hội bên ngoài. `BID_CASE` là hồ sơ theo đuổi cơ hội đó của một doanh nghiệp (`tenant`). **Tuyệt đối không lưu dữ liệu riêng tư (năng lực, giá, tác vụ, kết quả) lên bảng `TENDER` công khai.**
* Bảng người dùng trong thiết kế vật lý đặt tên là `app_user` để tránh trùng từ khóa dành riêng `USER` của PostgreSQL.

### 1.2. Bốn quyết định thiết kế cốt lõi (đã chốt)

1. **Hỗ trợ cấp Lô / Phần (`Lot-level`):** Dùng bảng `TENDER_LOT` (định danh lô ổn định qua nhiều lần sửa đổi HSMT), `NOTICE_LOT` (snapshot theo từng `NOTICE_VERSION`), `REQUIREMENT_LOT` (ánh xạ yêu cầu chỉ áp dụng cho một số lô cụ thể), và cột `bid_case.lot_id` (`NULL` = đấu trọn gói, có giá trị = đấu riêng lô đó). Round 2 chỉ tạo sẵn schema; logic và giao diện chia lô để P1.
2. **Tách túi hồ sơ ngay từ đầu (`SINGLE` / `TWO_ENVELOPE`):** `bid_case.envelope_mode` kết hợp `bid_package.package_scope` (`SINGLE` → `MAIN`; `TWO_ENVELOPE` → `TECHNICAL` / `FINANCIAL`), khóa bằng ràng buộc kiểm tra + `CFK` để không bao giờ trộn lẫn 2 chế độ trên cùng một `BID_CASE`. Round 2 chỉ dùng `SINGLE`.
3. **Khóa chặt `SUBMISSION` `1–0..1` theo từng `PACKAGE_VERSION` bất biến:** Mọi thay đổi nội dung sau khi duyệt/nộp bắt buộc sinh `PACKAGE_VERSION` mới (`version_no + 1`, `supersedes_package_version_id`). `SUBMISSION_BATCH` (gom đợt nộp nhiều lô/nhiều túi) để P1.
4. **Kiểm tra JSON Schema 2 lớp:** Validate schema đầy đủ ở backend (**Node.js: AJV/Zod**, **Python Worker: Pydantic**) trước khi ghi, kết hợp ràng buộc `CHECK` thuần PostgreSQL ở DB (không phụ thuộc extension `pg_jsonschema`).

## Phần 2. Kiến trúc EER (Specialization / Generalization)

Toàn bộ phép chuyên biệt hóa sử dụng chiến lược **Class Table Inheritance (Table-Per-Type)**: khóa chính bảng con đồng thời là khóa ngoại trỏ về khóa chính bảng cha, kèm cột discriminator có ràng buộc `CHECK`.

```mermaid
flowchart TD
    %% 1. CAPABILITY hierarchy
    C["CAPABILITY<br/>(tenant-private)"] --- CD(("d / total"))
    CD --- CP["PRODUCT_CAPABILITY"]
    CD --- CC["CERTIFICATE_CAPABILITY"]
    CD --- CE["EXPERIENCE_CAPABILITY"]
    CD --- CH["PERSONNEL_CAPABILITY"]
    CD --- CF["FINANCIAL_CAPABILITY"]

    %% 2. TASK hierarchy
    T["TASK<br/>(tenant-private)"] --- TD(("d / total"))
    TD --- TS["SHARED_TASK"]
    TD --- TU["UNIQUE_TASK"]

    %% 3. CHAT_MESSAGE hierarchy
    M["CHAT_MESSAGE<br/>(tenant-private)"] --- MD(("d / partial"))
    MD --- MA["ADVICE"]

```

| Supertype | Ràng buộc EER | Discriminator | Ghi chú cài đặt |
| :--- | :--- | :--- | :--- |
| **`CAPABILITY`** | Total, Disjoint `(d, t)` | `capability_type` | 5 subtype (`PRODUCT`, `CERTIFICATE`, `EXPERIENCE`, `PERSONNEL`, `FINANCIAL`). `UK(capability_id, capability_type)` ở cha, `CFK` từ con. |
| **`TASK`** | Total, Disjoint `(d, t)` | `task_kind` | `SHARED` hoặc `UNIQUE`. Tác vụ *Partially Reusable* = 1 `SHARED_TASK` + các `UNIQUE_TASK` điều chỉnh/kiểm duyệt riêng. |
| **`CHAT_MESSAGE`** | Partial `(p)` | `message_kind` | Chỉ tin nhắn `ADVICE` có dòng trong bảng con `advice`; `QUESTION` và `ANSWER` không có bảng con. |
| **`USER` ↔ `ROLE`** | **M:N (không phải ISA)** | — | Thông qua `MEMBERSHIP` và `MEMBERSHIP_ROLE`. Một người có thể thuộc nhiều tổ chức và kiêm nhiều vai trò. |

**Hai thực thể không dùng bảng con:**

* **`DOCUMENT`:** phân biệt công khai/riêng tư bằng `tenant_id` (`NULL` = công khai).
* **`DECISION_APPROVAL`:** mỗi loại đối tượng có một cột FK thật, ràng buộc đúng một cột khác `NULL`: `CHECK (num_nonnulls(...) = 1)`.

## Phần 3. Tổng quan ERD chuẩn 3NF

> `KNOWLEDGE_*` và `SUBMISSION_BATCH` trong các sơ đồ thuộc P1.

```mermaid
erDiagram
    %% Identity & Tenant
    ORGANIZATION ||--o{ MEMBERSHIP : has
    APP_USER ||--o{ MEMBERSHIP : joins
    MEMBERSHIP ||--o{ MEMBERSHIP_ROLE : assigned
    ROLE ||--o{ MEMBERSHIP_ROLE : grants

    %% External Tender, Lots & Documents
    TENDER ||--o{ TENDER_LOT : defines_lots
    TENDER ||--o{ NOTICE_VERSION : publishes
    NOTICE_VERSION ||--o{ NOTICE_LOT : snapshots_lot
    TENDER_LOT ||--o{ NOTICE_LOT : versioned_in
    NOTICE_VERSION ||--o{ REQUIREMENT : defines
    REQUIREMENT ||--o{ REQUIREMENT_LOT : targets_lot
    DOCUMENT ||--o{ DOCUMENT_VERSION : versions
    DOCUMENT_VERSION ||--o{ EVIDENCE : provides
    REQUIREMENT ||--|{ REQUIREMENT_SOURCE : traced_to
    EVIDENCE ||--o{ REQUIREMENT_SOURCE : supports

    %% Tenant Enterprise Core
    ORGANIZATION ||--o{ CAPABILITY : owns
    ORGANIZATION ||--o{ EMPLOYEE_RESOURCE : manages
    ORGANIZATION ||--o{ BID_CASE : pursues
    ORGANIZATION ||--o{ TASK : owns
    ORGANIZATION ||--o{ BID_PORTFOLIO : plans
    ORGANIZATION ||--o{ KNOWLEDGE_ITEM : owns

    %% Assessment & Qualification
    TENDER ||--o{ BID_CASE : pursued_as
    TENDER_LOT |o--o{ BID_CASE : scopes_lot
    BID_CASE ||--o{ ASSESSMENT_RUN : runs
    NOTICE_VERSION ||--o{ ASSESSMENT_RUN : snapshot_for
    ASSESSMENT_RUN ||--o{ REQUIREMENT_ASSESSMENT : produces
    REQUIREMENT ||--o{ REQUIREMENT_ASSESSMENT : assessed_by
    REQUIREMENT_ASSESSMENT ||--o{ CAPABILITY_MATCH : matches
    CAPABILITY ||--o{ CAPABILITY_MATCH : candidate
    REQUIREMENT_ASSESSMENT ||--o{ CAPABILITY_GAP : identifies
    CAPABILITY_GAP ||--o{ GAP_RESOLUTION : proposes

    %% Cross-tender, Portfolio & Execution
    REQUIREMENT_CLUSTER ||--|{ CLUSTER_MEMBER : contains
    REQUIREMENT_ASSESSMENT ||--o{ CLUSTER_MEMBER : grouped_as
    TASK ||--|{ TASK_BID_CASE : applies_to
    BID_CASE ||--o{ TASK_BID_CASE : requires
    BID_PORTFOLIO ||--o{ PORTFOLIO_VERSION : versions
    PORTFOLIO_VERSION ||--o{ PORTFOLIO_TENDER : evaluates
    BID_CASE ||--o{ PORTFOLIO_TENDER : considered_in
    PORTFOLIO_VERSION ||--o{ PORTFOLIO_TASK : plans
    TASK ||--o{ PORTFOLIO_TASK : included_in
    TASK ||--o{ TASK_EXECUTION : executed_as
    TASK_EXECUTION ||--o{ TASK_ASSIGNMENT : allocated_via
    EMPLOYEE_RESOURCE ||--o{ TASK_ASSIGNMENT : performs
    TASK_ASSIGNMENT ||--o{ TIME_ENTRY : logs

    %% Bid Package, Submission & Knowledge
    BID_CASE ||--o{ BID_PACKAGE : produces
    BID_PACKAGE ||--o{ PACKAGE_VERSION : versions
    PACKAGE_VERSION ||--o{ COMPLIANCE_ROW : verifies
    COMPLIANCE_ROW ||--o{ ROW_EVIDENCE : backed_by
    EVIDENCE ||--o{ ROW_EVIDENCE : evidences
    PACKAGE_VERSION ||--o{ COMPLIANCE_FINDING : checked_by
    PACKAGE_VERSION ||--o| SUBMISSION : submitted_once
    SUBMISSION_BATCH |o--o{ SUBMISSION : grouped_in
    KNOWLEDGE_ITEM ||--o{ KNOWLEDGE_VERSION : versions
    KNOWLEDGE_VERSION ||--o{ KNOWLEDGE_EVIDENCE : backed_by
    EVIDENCE ||--o{ KNOWLEDGE_EVIDENCE : supports
    KNOWLEDGE_VERSION ||--o{ KNOWLEDGE_USAGE : reused_via
    TASK_EXECUTION ||--o{ KNOWLEDGE_USAGE : uses

    %% AI Advisor (chi tiết ở mục 5.3)
    NOTICE_VERSION ||--o{ NOTICE_FACT : states
    BID_CASE ||--o{ CHAT_THREAD : discussed_in
    CHAT_THREAD ||--o{ CHAT_MESSAGE : contains
    CHAT_MESSAGE ||--o| ADVICE : specialized_as
    CHAT_MESSAGE ||--o{ MESSAGE_SOURCE : cites
```

## Phần 4. Cụm `EVIDENCE` (ERD & Bảng quan hệ bản số)

### 4.1. Sơ đồ ERD chi tiết cụm `EVIDENCE`

```mermaid
erDiagram
    ORGANIZATION |o--o{ DOCUMENT : owns_if_private
    DOCUMENT_VERSION ||--o{ DOCUMENT_CHUNK : split_into
    DOCUMENT ||--o{ DOCUMENT_VERSION : has_versions
    DOCUMENT_VERSION |o--o| DOCUMENT_VERSION : supersedes
    DOCUMENT_VERSION ||--o{ EVIDENCE : locates_fragments
    NOTICE_VERSION ||--o{ NOTICE_ATTACHMENT : includes
    DOCUMENT_VERSION ||--o{ NOTICE_ATTACHMENT : attached_as
    PACKAGE_VERSION ||--o{ PACKAGE_ARTIFACT : bundles
    DOCUMENT_VERSION ||--o{ PACKAGE_ARTIFACT : attached_as

    REQUIREMENT ||--|{ REQUIREMENT_SOURCE : traced_to
    EVIDENCE ||--o{ REQUIREMENT_SOURCE : supports
    CAPABILITY ||--o{ CAPABILITY_EVIDENCE : substantiated_by
    EVIDENCE ||--o{ CAPABILITY_EVIDENCE : supports
    CAPABILITY_MATCH ||--o{ MATCH_EVIDENCE : relies_on
    EVIDENCE ||--o{ MATCH_EVIDENCE : supports
    COMPLIANCE_ROW ||--o{ ROW_EVIDENCE : substantiated_by
    EVIDENCE ||--o{ ROW_EVIDENCE : supports
    KNOWLEDGE_VERSION ||--o{ KNOWLEDGE_EVIDENCE : substantiated_by
    EVIDENCE ||--o{ KNOWLEDGE_EVIDENCE : supports
```

### 4.2. Danh sách quan hệ & bản số — Cụm `EVIDENCE`

| # | Thực thể A | Thực thể B | Loại | Bản số (`A` ↔ `B`) | Bảng 3NF | Ràng buộc khóa / Nghiệp vụ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| E-03 | `ORGANIZATION` | `DOCUMENT` | **1–N** | `0..1` ↔ `0..N` | `document` | `tenant_id NULL` = công khai; có giá trị = thuộc đúng 1 tenant. |
| E-03b | `DOCUMENT_VERSION` | `DOCUMENT_CHUNK` | **1–N** | `1..1` ↔ `0..N` | `document_chunk` | `UK(version_id, chunk_no)`. |
| E-04 | `DOCUMENT` | `DOCUMENT_VERSION` | **1–N** | `1..1` ↔ `0..N` | `document_version` | `UK(document_id, version_no)`; bản ghi bất biến. |
| E-05 | `DOCUMENT_VERSION` | `DOCUMENT_VERSION` | **1–1** (tự tham chiếu) | `0..1` ↔ `0..1` | `document_version` | `supersedes_version_id FK UK` → chuỗi tuyến tính. |
| E-06 | `DOCUMENT_VERSION` | `EVIDENCE` | **1–N** | `1..1` ↔ `0..N` | `evidence` | Cột nguyên tử định vị + `CHECK` thuần cho `bbox_json`. |
| E-07 | `REQUIREMENT` | `EVIDENCE` | **N–N** | `0..N` ↔ **`1..N`** *(khi Verified)* | `requirement_source` | `PK(requirement_id, evidence_id)`. |
| E-08 | `CAPABILITY` | `EVIDENCE` | **N–N** | `0..N` ↔ `0..N` | `capability_evidence` | `PK(capability_id, evidence_id)`. |
| E-09 | `CAPABILITY_MATCH` | `EVIDENCE` | **N–N** | `0..N` ↔ `0..N` | `match_evidence` | `PK(match_id, evidence_id)`. |
| E-10 | `COMPLIANCE_ROW` | `EVIDENCE` | **N–N** | `0..N` ↔ `0..N` | `row_evidence` | `PK(row_id, evidence_id)`. |
| E-11 | `KNOWLEDGE_VERSION` | `EVIDENCE` | **N–N** | `0..N` ↔ `0..N` | `knowledge_evidence` | `PK(knowledge_version_id, evidence_id)`. |
| E-12 | `NOTICE_VERSION` | `DOCUMENT_VERSION` | **N–N** | `0..N` ↔ `0..N` | `notice_attachment` | `PK(notice_version_id, version_id)`. |
| E-13 | `PACKAGE_VERSION` | `DOCUMENT_VERSION` | **N–N** | `0..N` ↔ `0..N` | `package_artifact` | `PK(package_version_id, version_id)`. |

## Phần 5. Cụm `BID_CASE` & `Lot-level` (ERD & Bảng quan hệ bản số)

### 5.1. Sơ đồ ERD chi tiết cụm `BID_CASE` & `Lot-level`

```mermaid
erDiagram
    TENDER ||--o{ TENDER_LOT : defines_stable_lots
    TENDER ||--o{ NOTICE_VERSION : publishes
    NOTICE_VERSION ||--o{ NOTICE_LOT : snapshots_lot
    TENDER_LOT ||--o{ NOTICE_LOT : versioned_in
    NOTICE_LOT ||--o{ TENDER_LINE_ITEM : groups_items
    NOTICE_VERSION ||--o{ REQUIREMENT : defines
    REQUIREMENT ||--o{ REQUIREMENT_LOT : applies_to_specific
    NOTICE_LOT ||--o{ REQUIREMENT_LOT : targeted_by

    ORGANIZATION ||--o{ BID_CASE : pursues
    TENDER ||--o{ BID_CASE : pursued_as
    TENDER_LOT |o--o{ BID_CASE : scopes_lot

    BID_CASE ||--o{ ASSESSMENT_RUN : evaluates
    NOTICE_VERSION ||--o{ ASSESSMENT_RUN : snapshot_for
    ASSESSMENT_RUN ||--o{ DECISION_APPROVAL : decided_via
    ASSESSMENT_RUN ||--o{ REQUIREMENT_ASSESSMENT : produces
    REQUIREMENT ||--o{ REQUIREMENT_ASSESSMENT : assessed_by
    REQUIREMENT_ASSESSMENT ||--o{ CAPABILITY_MATCH : considers
    REQUIREMENT_ASSESSMENT ||--o{ CAPABILITY_GAP : identifies
    CAPABILITY_GAP ||--o{ GAP_RESOLUTION : proposes

    BID_CASE ||--o{ BID_PACKAGE : produces
    BID_PACKAGE ||--o{ PACKAGE_VERSION : versions
    PACKAGE_VERSION ||--o{ DECISION_APPROVAL : approved_via
    PACKAGE_VERSION ||--o| SUBMISSION : submitted_once
    SUBMISSION_BATCH |o--o{ SUBMISSION : grouped_in
    BID_CASE ||--o| BID_OUTCOME : results_in
```

### 5.2. Danh sách quan hệ & bản số — Cụm `BID_CASE` & `Lot-level`

| # | Thực thể A | Thực thể B | Loại | Bản số (`A` ↔ `B`) | Bảng 3NF | Ràng buộc khóa / Nghiệp vụ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| L-01 | `TENDER` | `TENDER_LOT` | **1–N** | `1..1` ↔ `0..N` | `tender_lot` | `UK(tender_id, lot_code)`. Định danh lô ổn định qua nhiều sửa đổi HSMT. |
| L-02 | `NOTICE_VERSION` | `TENDER_LOT` | **N–N** | `0..N` ↔ `0..N` | `notice_lot` | `PK(notice_version_id, lot_id)`. Snapshot ngân sách/trạng thái lô theo phiên bản. |
| L-03 | `REQUIREMENT` | `NOTICE_LOT` | **N–N** | `0..N` ↔ `0..N` | `requirement_lot` | `PK(requirement_id, lot_id)`. Chỉ có dòng khi `requirement_scope = 'SPECIFIC_LOTS'`. |
| B-01 | `ORGANIZATION` | `BID_CASE` | **1–N** | `1..1` ↔ `0..N` | `bid_case` | `tenant_id FK NOT NULL`. |
| B-02 | `TENDER` + `TENDER_LOT` | `BID_CASE` | **1–N** | `1..1` ↔ `0..N` *(lot `0..1`)* | `bid_case` | `UNIQUE NULLS NOT DISTINCT (tenant_id, tender_id, lot_id)`. |
| B-03 | `BID_CASE` | `ASSESSMENT_RUN` | **1–N** *(hiện hành `0..1`)* | `1..1` ↔ `0..N` | `assessment_run` | Partial UK `(bid_case_id) WHERE is_current = TRUE`. |
| B-04 | `ASSESSMENT_RUN` | `REQUIREMENT` | **N–N** | `0..N` ↔ `0..N` | `requirement_assessment` | `UK(assessment_run_id, requirement_id)`; trigger kiểm tra yêu cầu thuộc đúng lô. |
| B-05 | `REQUIREMENT_ASSESSMENT` | `CAPABILITY_GAP` | **1–N** | `1..1` ↔ `0..N` | `capability_gap` | `gap_type IN ('EVIDENCE','CAPABILITY','RESOURCE','INFORMATION')`. |
| B-06 | `TASK` | `BID_CASE` | **N–N** | `0..N` ↔ **`1..N`** | `task_bid_case` | `UNIQUE_TASK` đúng `= 1`; `SHARED_TASK` đã duyệt `≥ 2` gói/lô. |
| B-07 | `BID_CASE` | `BID_PACKAGE` | **1–N** | `1..1` ↔ `0..N` | `bid_package` | `SINGLE` → `MAIN`; `TWO_ENVELOPE` → `TECHNICAL` / `FINANCIAL`. |
| B-08 | `BID_PACKAGE` | `PACKAGE_VERSION` | **1–N** | `1..1` ↔ `0..N` | `package_version` | Đóng băng bất biến khi `APPROVED` / `READY_FOR_SUBMISSION` / `SUBMITTED`. |
| B-09 | `PACKAGE_VERSION` | `SUBMISSION` | **1–0..1** | `1..1` ↔ `0..1` | `submission` | `UNIQUE(package_version_id)`. Mỗi lần gửi khác sinh `PACKAGE_VERSION` mới. |
| B-10 | `SUBMISSION_BATCH` | `SUBMISSION` | **1–N** *(P1)* | `0..1` ↔ `0..N` | `submission` | Gom nhiều bản nộp (`TECHNICAL`+`FINANCIAL` hoặc nhiều lô) cùng 1 đợt tải lên. |

### 5.3. Sơ đồ ERD chi tiết cụm Trợ lý AI (`FR-64`)

Trợ lý trả lời câu hỏi và tự đưa lời khuyên cho từng gói, dựa trên dữ liệu AI đã đọc từ HSMT và kết quả của Rule Engine. Luồng xử lý ở SDD mục 5.4.

```mermaid
erDiagram
    NOTICE_VERSION ||--o{ NOTICE_FACT : states
    EVIDENCE ||--o{ NOTICE_FACT : supports

    BID_CASE ||--o{ CHAT_THREAD : discussed_in
    CHAT_THREAD ||--o{ CHAT_MESSAGE : contains
    MEMBERSHIP |o--o{ CHAT_MESSAGE : asks
    AI_PROCESSING_JOB |o--o{ CHAT_MESSAGE : generates
    CHAT_MESSAGE ||--o| ADVICE : specialized_as
    ASSESSMENT_RUN ||--o{ ADVICE : based_on
    MEMBERSHIP |o--o{ ADVICE : responds_to

    CHAT_MESSAGE ||--o{ MESSAGE_SOURCE : cites
    REQUIREMENT |o--o{ MESSAGE_SOURCE : cited_by
    EVIDENCE |o--o{ MESSAGE_SOURCE : cited_by
    NOTICE_FACT |o--o{ MESSAGE_SOURCE : cited_by
    TASK |o--o{ MESSAGE_SOURCE : cited_by
```

### 5.4. Danh sách quan hệ & bản số — Cụm Trợ lý AI

| # | Thực thể A | Thực thể B | Loại | Bản số (`A` ↔ `B`) | Bảng 3NF | Ràng buộc khóa / Nghiệp vụ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| A-01 | `NOTICE_VERSION` | `NOTICE_FACT` | **1–N** | `1..1` ↔ `0..N` | `notice_fact` | Thông tin gói ngoài yêu cầu. Mỗi dòng có đúng 1 `EVIDENCE` (trang, câu gốc). |
| A-02 | `BID_CASE` | `CHAT_THREAD` | **1–N** *(đang mở `0..1`)* | `1..1` ↔ `0..N` | `chat_thread` | Partial UK `(bid_case_id) WHERE status = 'OPEN'`. Cả đội dùng chung một hội thoại; "xóa hội thoại" là đóng cũ, mở mới. |
| A-03 | `CHAT_THREAD` | `CHAT_MESSAGE` | **1–N** | `1..1` ↔ `0..N` | `chat_message` | `UK(thread_id, seq_no)`; chỉ ghi thêm. |
| A-04 | `CHAT_MESSAGE` | `ADVICE` | **1–0..1** (ISA) | `1..1` ↔ `0..1` | `advice` | Có dòng khi và chỉ khi `message_kind = 'ADVICE'`. |
| A-05 | `ASSESSMENT_RUN` | `ADVICE` | **1–N** | `1..1` ↔ `0..N` | `advice` | `UK(assessment_run_id, advice_key)`: một lần đánh giá không sinh trùng lời khuyên. |
| A-06 | `CHAT_MESSAGE` | `REQUIREMENT` / `EVIDENCE` / `NOTICE_FACT` / `TASK` | **N–N** | `0..N` ↔ `0..N` | `message_source` | Mỗi dòng trỏ đúng 1 nguồn; `ADVICE` phải có ≥ 1 nguồn. |

## Phần 6. Đặc tả kiểu dữ liệu các bảng P0 (PostgreSQL 16)

### 6.1. Nhóm IAM, Tenant & Nhân sự

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `organization` | `tenant_id UUID`, `legal_name TEXT`, `registration_ref TEXT`, `settings_json JSONB`, `created_at TIMESTAMPTZ` | `PK(tenant_id)`, `UK(registration_ref)`, `settings_json` là JSON object. |
| `app_user` | `user_id UUID`, `email TEXT`, `password_hash TEXT`, `full_name TEXT`, `status TEXT`, `created_at TIMESTAMPTZ` | `PK(user_id)`, `UK(email)`, `status IN ('INVITED','ACTIVE','DISABLED')`. |
| `role` | `role_id UUID`, `role_code TEXT`, `role_name TEXT` | `PK(role_id)`, `UK(role_code)`. |
| `membership` | `membership_id UUID`, `tenant_id UUID`, `user_id UUID`, `status TEXT`, `joined_at TIMESTAMPTZ` | `PK(membership_id)`, `UK(tenant_id, user_id)`, `UK(membership_id, tenant_id)`. |
| `membership_role` | `membership_id UUID`, `tenant_id UUID`, `role_id UUID` | `PK(membership_id, role_id)`. |
| `employee_resource` | `employee_id UUID`, `tenant_id UUID`, `membership_id UUID NULL`, `employee_code TEXT`, `full_name TEXT`, `active_flag BOOLEAN` | `PK(employee_id)`, `UK(tenant_id, employee_code)`, `UK(membership_id)`. |
| `skill` | `skill_id UUID`, `skill_code TEXT`, `category TEXT`, `skill_name TEXT` | `PK(skill_id)`, `UK(skill_code)`. |
| `resource_skill` | `employee_id UUID`, `tenant_id UUID`, `skill_id UUID`, `proficiency_level SMALLINT`, `certified_flag BOOLEAN` | `PK(employee_id, skill_id)`, `proficiency_level BETWEEN 1 AND 5`. |
| `resource_availability` | `availability_id UUID`, `tenant_id UUID`, `employee_id UUID`, `bucket_start TIMESTAMPTZ`, `bucket_end TIMESTAMPTZ`, `allocated_hours NUMERIC(8,2)`, `committed_hours NUMERIC(8,2)` | `PK(availability_id)`, không chồng lấn khoảng thời gian (`EXCLUDE USING gist`), `committed_hours <= allocated_hours`. |

### 6.2. Nhóm Nguồn thầu, Lô, Tài liệu & Bằng chứng

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `source_system` | `source_id UUID`, `source_code TEXT`, `policy_version TEXT`, `access_mode TEXT` | `PK(source_id)`, `UK(source_code)`, `access_mode IN ('MANUAL_IMPORT','AUTHORIZED_API','PUBLIC_PORTAL')`. |
| `tender` | `tender_id UUID`, `source_id UUID`, `source_package_id TEXT`, `visibility_scope TEXT`, `owner_tenant_id UUID NULL`, `normalized_status TEXT`, `created_at TIMESTAMPTZ` | `PK(tender_id)`, unique index `(owner_tenant_id, source_id, source_package_id)` (xem Phần 7). `PUBLIC` → `owner_tenant_id IS NULL`; `TENANT` → `NOT NULL`. |
| `tender_lot` | `lot_id UUID`, `tenant_id UUID NULL`, `tender_id UUID`, `lot_code TEXT`, `lot_name TEXT`, `lifecycle_status TEXT` | `PK(lot_id)`, `UK(tender_id, lot_code)`, `UK(lot_id, tender_id)`. |
| `notice_version` | `notice_version_id UUID`, `tenant_id UUID NULL`, `tender_id UUID`, `version_no INT`, `notice_number_raw TEXT`, `title_raw TEXT`, `submission_deadline_at TIMESTAMPTZ`, `package_budget_amount NUMERIC(18,2)`, `budget_currency CHAR(3)`, `has_lots BOOLEAN`, `allows_whole_bid BOOLEAN`, `record_hash CHAR(64)`, `published_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ` | `PK(notice_version_id)`, `UK(tender_id, version_no)`, `UK(tender_id, record_hash)`. |
| `notice_lot` | `notice_version_id UUID`, `tenant_id UUID NULL`, `lot_id UUID`, `tender_id UUID`, `lot_budget_amount NUMERIC(18,2)`, `budget_currency CHAR(3)`, `lot_status TEXT` | `PK(notice_version_id, lot_id)`, `lot_status IN ('OPEN','AMENDED','CANCELLED')`. |
| `tender_line_item` | `line_item_id UUID`, `tenant_id UUID NULL`, `notice_version_id UUID`, `lot_id UUID NULL`, `line_no INT`, `description TEXT`, `quantity NUMERIC(18,4)`, `unit TEXT` | `PK(line_item_id)`, `UK(notice_version_id, line_no)`. |
| `document` | `document_id UUID`, `tenant_id UUID NULL`, `doc_category TEXT`, `title TEXT`, `created_at TIMESTAMPTZ` | `PK(document_id)`. `tenant_id NULL` = tài liệu công khai. |
| `document_version` | `version_id UUID`, `tenant_id UUID NULL`, `document_id UUID`, `supersedes_version_id UUID NULL`, `version_no INT`, `sha256 CHAR(64)`, `storage_object_key TEXT`, `valid_from DATE`, `valid_until DATE`, `parse_status TEXT`, `lifecycle_status TEXT`, `created_at TIMESTAMPTZ` | `PK(version_id)`, `UK(document_id, version_no)`, `UK(supersedes_version_id)`. |
| `notice_attachment` | `notice_version_id UUID`, `tenant_id UUID NULL`, `version_id UUID`, `attachment_role TEXT` | `PK(notice_version_id, version_id)`. |
| `document_chunk` | `chunk_id UUID`, `tenant_id UUID NULL`, `version_id UUID`, `chunk_no INT`, `page_no INT`, `section_path TEXT`, `content TEXT`, `bbox_json JSONB NULL`, `content_hash CHAR(64)`, `embedding vector(1024)`, `embedding_model TEXT` | `PK(chunk_id)`, `UK(version_id, chunk_no)`. |
| `evidence` | `evidence_id UUID`, `tenant_id UUID NULL`, `version_id UUID`, `page_no INT`, `table_ref TEXT`, `sheet_name TEXT`, `cell_range TEXT`, `char_start INT`, `char_end INT`, `bbox_json JSONB`, `source_quote TEXT`, `extraction_method TEXT`, `verification_status TEXT`, `created_at TIMESTAMPTZ` | `PK(evidence_id)`. `bbox_json` bắt buộc 4 khóa số `x1, y1, x2, y2` (`x2 > x1`, `y2 > y1`). |
| `requirement_group` | `group_id UUID`, `tenant_id UUID NULL`, `notice_version_id UUID`, `parent_group_id UUID NULL`, `operator TEXT`, `applicability_condition TEXT` | `PK(group_id)`, `operator IN ('AND','OR','NOT')`. |
| `requirement` | `requirement_id UUID`, `tenant_id UUID NULL`, `notice_version_id UUID`, `line_item_id UUID NULL`, `group_id UUID NULL`, `supersedes_requirement_id UUID NULL`, `requirement_scope TEXT`, `category TEXT`, `mandatory_status TEXT`, `applies_at_stage TEXT`, `requirement_text TEXT`, `constraint_type TEXT`, `constraint_operator TEXT`, `constraint_value_num NUMERIC(18,4)`, `constraint_value_text TEXT`, `constraint_unit TEXT`, `verification_status TEXT` | `PK(requirement_id)`, `requirement_scope IN ('ALL_LOTS','SPECIFIC_LOTS')`. |
| `requirement_embedding` | `requirement_id UUID`, `tenant_id UUID NULL`, `embedding_model TEXT`, `embedding vector(1024)` | `PK(requirement_id, embedding_model)`. |
| `requirement_lot` | `requirement_id UUID`, `tenant_id UUID NULL`, `lot_id UUID`, `notice_version_id UUID` | `PK(requirement_id, lot_id)`. |
| `requirement_source` | `requirement_id UUID`, `tenant_id UUID NULL`, `evidence_id UUID` | `PK(requirement_id, evidence_id)`. |
| `requirement_review` | `review_id UUID`, `tenant_id UUID`, `requirement_id UUID`, `membership_id UUID`, `override_mandatory_status TEXT`, `note TEXT`, `reviewed_at TIMESTAMPTZ` | `PK(review_id)`, `UK(tenant_id, requirement_id)`. |

### 6.3. Nhóm Năng lực doanh nghiệp (`CAPABILITY`)

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `capability` | `capability_id UUID`, `tenant_id UUID`, `capability_type TEXT`, `verification_status TEXT`, `valid_from DATE`, `valid_until DATE`, `version_no INT` | `PK(capability_id)`, `UK(capability_id, capability_type)`, `UK(capability_id, tenant_id)`. |
| `product_capability` | `capability_id UUID`, `tenant_id UUID`, `capability_type TEXT`, `product_name TEXT`, `manufacturer TEXT`, `model_code TEXT`, `specs_json JSONB` | `PK/FK(capability_id)`, `capability_type = 'PRODUCT'`. |
| `certificate_capability` | `capability_id UUID`, `tenant_id UUID`, `capability_type TEXT`, `certificate_name TEXT`, `issuer TEXT`, `certificate_no TEXT`, `scope_text TEXT` | `PK/FK(capability_id)`, `capability_type = 'CERTIFICATE'`. |
| `experience_capability` | `capability_id UUID`, `tenant_id UUID`, `capability_type TEXT`, `project_title TEXT`, `client_name TEXT`, `contract_value NUMERIC(18,2)`, `currency CHAR(3)`, `completed_at DATE`, `role_description TEXT` | `PK/FK(capability_id)`, `capability_type = 'EXPERIENCE'`. |
| `personnel_capability` | `capability_id UUID`, `capability_type TEXT`, `tenant_id UUID`, `employee_id UUID`, `qualification_title TEXT`, `years_experience NUMERIC(4,1)` | `PK/FK(capability_id)`, `capability_type = 'PERSONNEL'`. |
| `financial_capability` | `capability_id UUID`, `tenant_id UUID`, `capability_type TEXT`, `fiscal_year SMALLINT`, `metric_type TEXT`, `amount NUMERIC(18,2)`, `currency CHAR(3)` | `PK/FK(capability_id)`, `capability_type = 'FINANCIAL'`. |
| `capability_evidence` | `capability_id UUID`, `tenant_id UUID`, `evidence_id UUID` | `PK(capability_id, evidence_id)`. |

### 6.4. Nhóm Hồ sơ theo đuổi (`BID_CASE`) & Đánh giá

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `bid_case` | `bid_case_id UUID`, `tenant_id UUID`, `tender_id UUID`, `lot_id UUID NULL`, `is_mandatory BOOLEAN`, `envelope_mode TEXT`, `lifecycle_status TEXT`, `created_at TIMESTAMPTZ` | `PK(bid_case_id)`, `UNIQUE NULLS NOT DISTINCT (tenant_id, tender_id, lot_id)`, `UK(bid_case_id, envelope_mode)`. |
| `assessment_run` | `assessment_run_id UUID`, `bid_case_id UUID`, `tenant_id UUID`, `tender_id UUID`, `notice_version_id UUID`, `run_seq INT`, `is_current BOOLEAN`, `run_status TEXT`, `model_config_ref TEXT`, `started_at TIMESTAMPTZ`, `completed_at TIMESTAMPTZ` | `PK(assessment_run_id)`, `UK(bid_case_id, run_seq)`, Partial UK `(bid_case_id) WHERE is_current`. |
| `requirement_assessment` | `assessment_item_id UUID`, `assessment_run_id UUID`, `tenant_id UUID`, `requirement_id UUID`, `notice_version_id UUID`, `reviewer_membership_id UUID NULL`, `qualification_status TEXT`, `rationale TEXT`, `verified_at TIMESTAMPTZ` | `PK(assessment_item_id)`, `UK(assessment_run_id, requirement_id)`. |
| `capability_match` | `match_id UUID`, `assessment_item_id UUID`, `tenant_id UUID`, `capability_id UUID`, `config_hash CHAR(64)`, `proposed_value_json JSONB`, `comparison_result TEXT`, `review_status TEXT` | `PK(match_id)`, `UK(assessment_item_id, capability_id, config_hash)`. |
| `match_evidence` | `match_id UUID`, `tenant_id UUID`, `evidence_id UUID` | `PK(match_id, evidence_id)`. |
| `capability_gap` | `gap_id UUID`, `assessment_item_id UUID`, `tenant_id UUID`, `gap_type TEXT`, `severity TEXT`, `description TEXT` | `PK(gap_id)`, `gap_type IN ('EVIDENCE','CAPABILITY','RESOURCE','INFORMATION')`. |
| `gap_resolution` | `resolution_id UUID`, `gap_id UUID`, `tenant_id UUID`, `strategy_type TEXT`, `est_cost NUMERIC(18,2)`, `cost_currency CHAR(3)`, `est_hours NUMERIC(8,2)`, `conditions_text TEXT`, `resolution_status TEXT` | `PK(resolution_id)`. |

### 6.5. Nhóm Tác vụ xuyên gói, Danh mục tối ưu & Thực thi

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `requirement_cluster` | `cluster_id UUID`, `tenant_id UUID`, `cluster_label TEXT`, `review_status TEXT` | `PK(cluster_id)`. |
| `cluster_member` | `cluster_id UUID`, `assessment_item_id UUID`, `tenant_id UUID`, `similarity_score NUMERIC(5,4)` | `PK(cluster_id, assessment_item_id)`, `similarity_score BETWEEN 0 AND 1`. |
| `task` | `task_id UUID`, `tenant_id UUID`, `task_kind TEXT`, `task_type TEXT`, `routing_mode TEXT`, `estimated_prep_hours NUMERIC(8,2)`, `estimated_review_hours NUMERIC(8,2)`, `priority_level SMALLINT`, `due_at TIMESTAMPTZ` | `PK(task_id)`, `UK(task_id, task_kind)`, `task_kind IN ('SHARED','UNIQUE')`. |
| `shared_task` | `task_id UUID`, `task_kind TEXT`, `tenant_id UUID`, `source_cluster_id UUID NULL`, `approval_status TEXT` | `PK/FK(task_id)`, `task_kind = 'SHARED'`. |
| `unique_task` | `task_id UUID`, `task_kind TEXT`, `tenant_id UUID`, `parent_shared_task_id UUID NULL` | `PK/FK(task_id)`, `task_kind = 'UNIQUE'`. |
| `task_bid_case` | `task_id UUID`, `bid_case_id UUID`, `tenant_id UUID`, `applicability_status TEXT`, `est_adaptation_hours NUMERIC(8,2)`, `est_review_hours NUMERIC(8,2)`, `adaptation_task_id UUID NULL` | `PK(task_id, bid_case_id)`, `adaptation_task_id IS NULL OR est_adaptation_hours IS NULL`. |
| `task_requirement` | `task_id UUID`, `assessment_item_id UUID`, `tenant_id UUID` | `PK(task_id, assessment_item_id)`. |
| `task_dependency` | `predecessor_task_id UUID`, `successor_task_id UUID`, `tenant_id UUID`, `dependency_type TEXT` | `PK(predecessor_task_id, successor_task_id)`, `predecessor <> successor`. |
| `task_skill` | `task_id UUID`, `tenant_id UUID`, `skill_id UUID`, `min_proficiency SMALLINT` | `PK(task_id, skill_id)`, `min_proficiency BETWEEN 1 AND 5`. |
| `bid_portfolio` | `portfolio_id UUID`, `tenant_id UUID`, `portfolio_name TEXT`, `created_at TIMESTAMPTZ` | `PK(portfolio_id)`. |
| `portfolio_version` | `portfolio_version_id UUID`, `portfolio_id UUID`, `tenant_id UUID`, `version_no INT`, `objective_type TEXT`, `solver_status TEXT`, `input_snapshot_hash CHAR(64)`, `approval_status TEXT`, `is_active BOOLEAN`, `created_at TIMESTAMPTZ` | `PK(portfolio_version_id)`, `UK(portfolio_id, version_no)`, Partial UK `(portfolio_id) WHERE is_active`. |
| `portfolio_tender` | `portfolio_version_id UUID`, `bid_case_id UUID`, `tenant_id UUID`, `selected BOOLEAN`, `priority_score NUMERIC(10,4)`, `reason TEXT`, `exclusion_detail_json JSONB` | `PK(portfolio_version_id, bid_case_id)`. |
| `portfolio_task` | `portfolio_task_id UUID`, `portfolio_version_id UUID`, `task_id UUID`, `tenant_id UUID`, `planned_hours NUMERIC(8,2)` | `PK(portfolio_task_id)`, `UK(portfolio_version_id, task_id)`. |
| `resource_snapshot` | `snapshot_id UUID`, `portfolio_version_id UUID`, `employee_id UUID`, `tenant_id UUID`, `bucket_start TIMESTAMPTZ`, `bucket_end TIMESTAMPTZ`, `available_hours_snapshot NUMERIC(8,2)` | `PK(snapshot_id)`. |
| `planned_allocation` | `allocation_id UUID`, `portfolio_task_id UUID`, `snapshot_id UUID`, `tenant_id UUID`, `allocated_hours NUMERIC(8,2)` | `PK(allocation_id)`, `UK(portfolio_task_id, snapshot_id)`. |
| `task_execution` | `execution_id UUID`, `task_id UUID`, `portfolio_task_id UUID NULL`, `tenant_id UUID`, `exec_status TEXT`, `started_at TIMESTAMPTZ`, `completed_at TIMESTAMPTZ` | `PK(execution_id)`. |
| `task_assignment` | `assignment_id UUID`, `execution_id UUID`, `employee_id UUID`, `tenant_id UUID`, `assignment_mode TEXT`, `assignment_status TEXT`, `assigned_hours NUMERIC(8,2)`, `match_score NUMERIC(6,4)`, `rationale_json JSONB`, `override_reason TEXT`, `approved_by_membership_id UUID NULL`, `row_version INT`, `assigned_at TIMESTAMPTZ`, `released_at TIMESTAMPTZ` | `PK(assignment_id)`, `row_version NOT NULL DEFAULT 1` (optimistic locking). |
| `time_entry` | `time_entry_id UUID`, `assignment_id UUID`, `tenant_id UUID`, `hours NUMERIC(8,2)`, `effort_type TEXT`, `recorded_at TIMESTAMPTZ` | `PK(time_entry_id)`, `hours > 0`. |
| `task_output` | `output_id UUID`, `execution_id UUID`, `tenant_id UUID`, `version_no INT`, `content_ref TEXT`, `verification_status TEXT`, `created_at TIMESTAMPTZ` | `PK(output_id)`, `UK(execution_id, version_no)`. |

### 6.6. Nhóm Hồ sơ dự thầu (`TWO_ENVELOPE`), Nộp thầu, Tri thức & Quản trị

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `bid_package` | `package_id UUID`, `bid_case_id UUID`, `tenant_id UUID`, `tender_id UUID`, `envelope_mode TEXT`, `package_scope TEXT`, `package_label TEXT` | `PK(package_id)`, `UK(bid_case_id, package_scope)`. `SINGLE`→`MAIN`; `TWO_ENVELOPE`→`TECHNICAL`/`FINANCIAL`. |
| `package_version` | `package_version_id UUID`, `package_id UUID`, `tenant_id UUID`, `tender_id UUID`, `notice_version_id UUID`, `version_no INT`, `supersedes_package_version_id UUID NULL`, `review_status TEXT`, `content_hash CHAR(64)`, `frozen_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ` | `PK(package_version_id)`, `UK(package_id, version_no)`, `UK(supersedes_package_version_id)`. |
| `bid_checklist_item` | `checklist_item_id UUID`, `package_version_id UUID`, `tenant_id UUID`, `item_title TEXT`, `is_mandatory BOOLEAN`, `status TEXT` | `PK(checklist_item_id)`. |
| `compliance_row` | `row_id UUID`, `package_version_id UUID`, `notice_version_id UUID`, `requirement_id UUID`, `tenant_id UUID`, `assessment_item_id UUID NULL`, `proposed_value TEXT`, `compliance_status TEXT` | `PK(row_id)`, `UK(package_version_id, requirement_id)`. |
| `row_evidence` | `row_id UUID`, `tenant_id UUID`, `evidence_id UUID` | `PK(row_id, evidence_id)`. |
| `package_artifact` | `package_version_id UUID`, `tenant_id UUID`, `version_id UUID`, `artifact_role TEXT`, `section_code TEXT` | `PK(package_version_id, version_id)`. |
| `compliance_finding` | `finding_id UUID`, `package_version_id UUID`, `notice_version_id UUID`, `requirement_id UUID NULL`, `tenant_id UUID`, `severity TEXT`, `finding_status TEXT`, `location_ref TEXT`, `description TEXT`, `suggested_fix TEXT` | `PK(finding_id)`, `severity IN ('CRITICAL','WARNING','INFO')`. |
| `submission` | `submission_id UUID`, `package_version_id UUID`, `tenant_id UUID`, `submitted_by_membership_id UUID`, `channel TEXT`, `confirmation_ref TEXT`, `submitted_at TIMESTAMPTZ`, `submission_status TEXT` | `PK(submission_id)`, `UK(package_version_id)` (**khóa chặt 1–0..1**). |
| `decision_approval` | `approval_id UUID`, `tenant_id UUID`, `membership_id UUID`, `package_version_id UUID NULL`, `assessment_run_id UUID NULL`, `portfolio_version_id UUID NULL`, `resolution_id UUID NULL`, `decision TEXT`, `reason TEXT`, `decided_at TIMESTAMPTZ` | `PK(approval_id)`, `CHECK (num_nonnulls(package_version_id, assessment_run_id, portfolio_version_id, resolution_id) = 1)`. |
| `bid_outcome` | `outcome_id UUID`, `tenant_id UUID`, `bid_case_id UUID`, `result TEXT`, `source_note TEXT`, `decided_at TIMESTAMPTZ` | `PK(outcome_id)`, `UK(bid_case_id)`, `result IN ('WON','LOST','DISQUALIFIED','WITHDRAWN','CANCELLED','PENDING')`. |
| `ai_processing_job` | `job_id UUID`, `tenant_id UUID NULL`, `job_type TEXT`, `idempotency_key TEXT`, `input_hash CHAR(64)`, `target_ref TEXT`, `status TEXT`, `model_version TEXT`, `prompt_version TEXT`, `rule_version TEXT`, `solver_config_json JSONB`, `error_code TEXT`, `started_at TIMESTAMPTZ`, `finished_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ` | `PK(job_id)`, `idempotency_key NOT NULL`, `UNIQUE NULLS NOT DISTINCT (tenant_id, job_type, idempotency_key)`. |
| `ai_usage_log` | `usage_id UUID`, `tenant_id UUID NULL`, `job_id UUID`, `provider TEXT`, `model_version TEXT`, `prompt_version TEXT`, `input_tokens INT`, `output_tokens INT`, `latency_ms INT`, `estimated_cost_usd NUMERIC(12,6)`, `created_at TIMESTAMPTZ` | `PK(usage_id)`, chỉ ghi thêm. |
| `audit_log` | `log_id UUID`, `tenant_id UUID NULL`, `actor_membership_id UUID NULL`, `action TEXT`, `entity_table TEXT`, `entity_pk TEXT`, `entity_version TEXT`, `occurred_at TIMESTAMPTZ` | `PK(log_id)`, chỉ ghi thêm (`append-only`). |

### 6.7. Nhóm Trợ lý AI (`FR-64`, mức Should)

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `notice_fact` | `fact_id UUID`, `tenant_id UUID NULL`, `notice_version_id UUID`, `evidence_id UUID`, `fact_type TEXT`, `value_num NUMERIC(18,4)`, `value_date DATE`, `value_text TEXT`, `unit TEXT`, `verification_status TEXT` | `PK(fact_id)`, `fact_type IN ('BID_SECURITY','BID_VALIDITY','PERFORMANCE_SECURITY','DELIVERY_TIME','DELIVERY_PLACE','PAYMENT_TERM','CONTRACT_PENALTY','EVALUATION_METHOD','OTHER')`, phải có ít nhất 1 cột giá trị. |
| `chat_thread` | `thread_id UUID`, `tenant_id UUID`, `bid_case_id UUID`, `status TEXT`, `created_at TIMESTAMPTZ` | `PK(thread_id)`, `status IN ('OPEN','CLOSED')`, Partial UK `(bid_case_id) WHERE status = 'OPEN'`. |
| `chat_message` | `message_id UUID`, `tenant_id UUID`, `thread_id UUID`, `seq_no INT`, `message_kind TEXT`, `membership_id UUID NULL`, `step_code TEXT NULL`, `content TEXT`, `answer_source TEXT NULL`, `job_id UUID NULL`, `created_at TIMESTAMPTZ` | `PK(message_id)`, `UK(thread_id, seq_no)`, `UK(message_id, message_kind)`, `message_kind IN ('QUESTION','ANSWER','ADVICE')`, `step_code IN ('UPLOAD','CONFIRM','FIX','RESOURCES','DECIDE','PACKAGE')`. `QUESTION` phải có `membership_id`; `ANSWER` và `ADVICE` phải có `answer_source IN ('AI','RULE')`. |
| `advice` | `message_id UUID`, `message_kind TEXT`, `tenant_id UUID`, `assessment_run_id UUID`, `advice_key TEXT`, `advice_type TEXT`, `priority TEXT`, `action_by DATE NULL`, `advice_status TEXT`, `responded_by_membership_id UUID NULL`, `responded_at TIMESTAMPTZ NULL` | `PK/FK(message_id)`, `message_kind = 'ADVICE'`, `UK(assessment_run_id, advice_key)`, `advice_type IN ('RISK','GAP','DEADLINE','RESOURCE','REVIEW')`, `priority IN ('HIGH','MEDIUM','LOW')`, `advice_status IN ('PROPOSED','ACCEPTED','DISMISSED','STALE')`. |
| `message_source` | `source_ref_id UUID`, `tenant_id UUID`, `message_id UUID`, `requirement_id UUID NULL`, `evidence_id UUID NULL`, `fact_id UUID NULL`, `task_id UUID NULL` | `PK(source_ref_id)`, `CHECK (num_nonnulls(requirement_id, evidence_id, fact_id, task_id) = 1)`, `UNIQUE NULLS NOT DISTINCT (message_id, requirement_id, evidence_id, fact_id, task_id)`. |

* **Không lưu trùng:** hạn nộp ở `notice_version.submission_deadline_at`, số lượng hàng ở `tender_line_item`, điều kiện xét thầu ở `requirement`.
* **`advice_key`** do Rule Engine đặt, ví dụ `RENEW:<gap_id>`. `action_by` cũng do luật tính, không lấy từ câu chữ của AI.
* **Khác với `gap_resolution`:** bảng đó lưu các cách xử lý của một gap; `advice` lưu lời khuyên cho cả gói và phản hồi của người dùng.

### 6.8. Bảng đã thiết kế, để P1

`submission` sẽ thêm `batch_id UUID NULL` và `decision_approval` thêm `knowledge_version_id UUID NULL` khi triển khai nhóm này.

| Bảng | Thuộc tính chính & Kiểu dữ liệu | Khóa / Ràng buộc |
| :--- | :--- | :--- |
| `submission_batch` | `batch_id UUID`, `tenant_id UUID`, `submitted_by_membership_id UUID`, `portal_receipt_ref TEXT`, `submitted_at TIMESTAMPTZ` | `PK(batch_id)`. |
| `execution_bid_allocation` | `execution_id UUID`, `bid_case_id UUID`, `tenant_id UUID`, `weight NUMERIC(6,5)` | `PK(execution_id, bid_case_id)`, `0 < weight <= 1`. |
| `output_usage` | `package_version_id UUID`, `output_id UUID`, `tenant_id UUID`, `usage_note TEXT` | `PK(package_version_id, output_id)`. |
| `knowledge_item` | `knowledge_id UUID`, `tenant_id UUID`, `item_category TEXT`, `title TEXT` | `PK(knowledge_id)`. |
| `knowledge_version` | `knowledge_version_id UUID`, `knowledge_id UUID`, `tenant_id UUID`, `version_no INT`, `content TEXT`, `applicability_json JSONB`, `verification_status TEXT`, `valid_until DATE` | `PK(knowledge_version_id)`, `UK(knowledge_id, version_no)`. |
| `knowledge_evidence` | `knowledge_version_id UUID`, `evidence_id UUID` | `PK(knowledge_version_id, evidence_id)`. |
| `knowledge_usage` | `usage_id UUID`, `knowledge_version_id UUID`, `execution_id UUID`, `tenant_id UUID`, `review_status TEXT`, `adaptation_hours NUMERIC(8,2)` | `PK(usage_id)`. |

### 6.9. Thứ tự migration

| File | Nội dung |
| :--- | :--- |
| `001_core.sql` | IAM, tenant, nhân sự, tài liệu, gói thầu, yêu cầu, job AI |
| `002_assessment.sql` | Năng lực, `bid_case`, đánh giá, gap, phê duyệt |
| `003_task.sql` | Task, cụm yêu cầu |
| `004_portfolio.sql` | Danh mục, thực thi, phân công |
| `005_package.sql` | Hồ sơ, bảng đáp ứng, lỗi tuân thủ |
| `006_extraction.sql` | Bổ sung cho job trích xuất |
| `007_requirement_edit.sql` | Người dùng sửa yêu cầu |
| `008_audit.sql` | `audit_log` |
| `009_reassign.sql` | Đổi người phụ trách |
| `010_advisor.sql` *(chưa viết)* | 5 bảng ở mục 6.7 |

## Phần 7. Ràng buộc bảo vệ nghiệp vụ & Multi-tenant (RLS)

Các bất biến không thể biểu diễn bằng khóa ngoại đơn được đảm bảo ở tầng CSDL bằng `CONSTRAINT TRIGGER` và **Row-Level Security (fail-closed)**:

* **Phạm vi lô:** `requirement_scope = 'ALL_LOTS'` không được có dòng trong `requirement_lot`; `'SPECIFIC_LOTS'` phải có ≥ 1 lô.
* **Cổng `assessment_run`:** Kiểm tra gói có cho phép đấu trọn gói hoặc lô còn mở ở `notice_version` đó.
* **Bản số `TASK`:** `UNIQUE_TASK` gắn đúng 1 `BID_CASE`; `SHARED_TASK` đã duyệt phải gắn ≥ 2 `BID_CASE` khác nhau.
* **Cổng `BR-16` & đóng băng `PACKAGE_VERSION`:** Chặn `READY_FOR_SUBMISSION` nếu còn lỗi `CRITICAL` chưa xử lý; cấm `UPDATE`/`DELETE` trên phiên bản đã đóng băng.
* **Bất biến `audit_log`:** Chặn `UPDATE`/`DELETE`.
* **Trợ lý AI chỉ đề xuất:** Ghi `chat_message` hoặc `advice` không được đổi `requirement_assessment`, `assessment_run` hay `decision_approval`. Người dùng nhận làm một lời khuyên thì vẫn phải bổ sung minh chứng và chạy lại Rule Engine.
* **Nguồn của lời khuyên:** `CONSTRAINT TRIGGER` hoãn tới cuối transaction, chặn `ADVICE` không có dòng nào trong `message_source`. Nguồn phải thuộc đúng gói của hội thoại.
* **Lời khuyên cũ:** Khi `BID_CASE` có `assessment_run` mới, lời khuyên còn `PROPOSED` của lần trước chuyển sang `STALE`. Lời khuyên đã nhận làm hoặc bỏ qua thì giữ nguyên để tra lịch sử.
* **Đồng bộ `tenant_id`:** Bảng con lấy `tenant_id` từ bản ghi cha bằng trigger `BEFORE INSERT`, không nhận giá trị từ client. `tenant_id NULL` (dữ liệu công khai) chỉ do role import riêng ghi.
* **RLS (bắt buộc, fail-closed):** Gọi `SET LOCAL app.current_tenant_id = '<uuid>';` trong mỗi transaction của middleware backend (không dùng tài khoản `SUPERUSER` hoặc `BYPASSRLS`). Policy UPDATE/DELETE dùng cùng điều kiện với INSERT.

```sql
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY p_read ON evidence FOR SELECT USING (
  tenant_id IS NULL
  OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
CREATE POLICY p_insert ON evidence FOR INSERT WITH CHECK (
  tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
```

`NULLIF` là bắt buộc: khi dùng lại connection trong pool, biến trở về chuỗi rỗng và ép kiểu `uuid` sẽ lỗi.

* **Khóa duy nhất của `tender`:** Hai công ty được upload cùng một HSMT; gói nhập tay có thể không có mã nguồn.

```sql
CREATE UNIQUE INDEX uq_tender_source
  ON tender (owner_tenant_id, source_id, source_package_id)
  NULLS NOT DISTINCT WHERE source_package_id IS NOT NULL;
```

* **Tìm kiếm vector:** MVP lọc theo tenant rồi quét chính xác, chưa tạo index HNSW. Đo lại với `NFR-06` khi dữ liệu tăng.

## Phần 8. Lộ trình mở rộng `P1` / `P2`

| Mức ưu tiên | Thực thể mở rộng |
| :--- | :--- |
| **P1** | `notice_lot_rule` & `notice_lot_rule_member` (ràng buộc tổ hợp lô cho `OR-Tools CP-SAT`), `crawl_run`, `raw_record`, `crawl_error`, `procurement_plan`, `plan_item`, `plan_tender_link`, `opening_record`, `award`, `contract_public`, `public_product`, `supplier_commitment`, `clarification_request`, `delivery_capacity`, `analytics_event`, và 7 bảng ở mục 6.8. |
| **P2** | Cổng nộp điện tử trực tiếp (`submission_attempt` log retry mạng), backfill dữ liệu lớn, dự đoán xác suất thắng đã kiểm định, tích hợp ERP/CRM. |