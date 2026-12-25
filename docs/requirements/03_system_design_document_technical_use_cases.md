# BidScale AI – System Design Document (SDD) & Technical Use Cases

> **Phiên bản:** 0.4 — Đồng bộ với `BidScale_AI_SRS_IEEE830.md` (`FR-01` – `FR-63`) và `02_Business_Rules_and_Formulas.md` (`BR-01` – `BR-29`)
>
> **Đối tượng đọc:** System Architect, Backend/Frontend Engineer (JavaScript/Node.js), AI/Optimization Engineer (Python), DevOps, QA Automation.

## 1. System Architecture Overview

Hệ thống MVP sử dụng kiến trúc **Polyglot Modular Monolith**: **Backend Core bằng JavaScript (Node.js)** chịu trách nhiệm toàn bộ API nghiệp vụ, Auth/RBAC, Rule Engine, quản lý tác vụ và điều phối dữ liệu; các **Worker Python** chuyên biệt chịu trách nhiệm gọi mô hình AI, xử lý tài liệu/OCR, embedding, gom cụm và giải bài toán tối ưu `OR-Tools CP-SAT`. Hai tầng này giao tiếp tốc độ cao với nhau qua **gRPC (Protocol Buffers)**.

```mermaid
flowchart TB
  subgraph Client[Frontend Layer]
    UI[React + JavaScript / TypeScript + Tailwind CSS]
  end

  subgraph Core[Backend Core — Node.js / Express or NestJS]
    GW[Auth / RBAC / Tenant Guard Middleware]
    API[REST API Controllers]
    ENG[Rule Engine Service — BR-01..BR-29]
    GC[gRPC Client & Job Orchestrator]
  end

  subgraph Async[Async Queue]
    Q[Message Queue — BullMQ / Redis]
  end

  subgraph PyWorkers[Python AI & Optimization Workers — gRPC Server]
    GS[gRPC Server — ai_worker.proto]
    OCR[Document & OCR Processor]
    EMB[Embedding & Clustering — BGE-M3 / scikit-learn]
    OPT[Portfolio Optimizer — OR-Tools CP-SAT]
    ADP[AI Provider Adapter — BaseAIProvider]
  end

  subgraph Data[Persistence Layer]
    DB[(PostgreSQL 16 + pgvector)]
    OBJ[(S3-compatible Object Storage)]
  end

  subgraph Ext[External Services]
    VAI[VNPT AI — SmartReader / SmartBot]
    EXT[External Tender APIs]
  end

  UI -->|HTTPS / TLS 1.2+| GW --> API
  API --> ENG
  API --> GC
  API --> Q
  Q --> GC
  GC -->|gRPC / HTTP/2 + Protobuf| GS
  GS --> OCR
  GS --> EMB
  GS --> OPT
  OCR --> ADP --> VAI
  EMB --> ADP
  API --> DB
  API --> OBJ
  GS -.->|Optional stream/read| OBJ
  API -.-> EXT
```

### Nguyên tắc kiến trúc cốt lõi

* **Polyglot Responsibility Split:** Tầng **Node.js (JavaScript)** giữ toàn bộ quyền ghi (source of truth) vào PostgreSQL cho các trạng thái nghiệp vụ, đảm bảo tính nhất quán giao dịch (ACID) và kiểm soát truy cập `tenant_id`. Tầng **Python Worker** vận hành ở chế độ *stateless compute* — nhận input qua gRPC, gọi AI/solver và trả kết quả cấu trúc về cho Node.js kiểm duyệt.
* **Correctness over Automation:** Mọi kết quả từ LLM/embedding/auto-assignment chỉ mang tính đề xuất (`candidate` / `proposed`); chỉ **Rule Engine (Node.js)** và **human approval** mới được phép chuyển trạng thái nghiệp vụ sang `Verified Met`, `Qualified`, `Assigned` hoặc `Ready for Submission`.
* **Idempotent Async Jobs:** Mọi tác vụ dài (`OCR`, `extraction`, `clustering`, `optimization`) đều được điều phối qua **BullMQ (Redis)** ở phía Node.js kèm `job_id` + `idempotency_key` trước khi gọi gRPC xuống Python Worker để retry an toàn (`NFR-28`).
* **Strict Tenant Isolation:** Mọi truy vấn DB, object key và vector search bắt buộc đi kèm filter `tenant_id` ở tầng repository/ORM (`NFR-18`).

## 2. Technology Stack & Architecture Decision Records (ADR)

Các lựa chọn kỹ thuật (`DC-03` – `DC-11`, `DC-13` – `DC-14` được tách khỏi SRS sang SDD) có thể điều chỉnh qua ADR mà không cần sửa đổi yêu cầu chức năng:

| ID | Thành phần | Lựa chọn đề xuất | Rationale / Đánh đổi kỹ thuật |
|---|---|---|---|
| **DC-03** | Embedding Model | `BGE-M3` (chạy trên Python Worker) | Hỗ trợ đa ngữ Việt–Anh tốt cho semantic retrieval và tìm requirement tương đồng. |
| **DC-04** | Task Clustering | Cosine Similarity + `scikit-learn` (Python Worker) | Nhanh, dễ giải thích lý do gom nhóm, không cần hạ tầng ML phức tạp ở MVP. |
| **DC-05** | Deterministic Validation | JavaScript Rule Engine (Node.js Core) | Loại bỏ rủi ro LLM phán đoán sai các điều kiện định lượng, hiệu lực chứng chỉ và hard constraints ngay tại tầng nghiệp vụ. |
| **DC-06** | Portfolio Optimizer | Google `OR-Tools CP-SAT` (Python Worker) | Xử lý tốt bài toán tổ hợp rời rạc (chọn gói thầu, ràng buộc nhân sự, skill, deadline, shared tasks). |
| **DC-07** | Database & Vector Store | `PostgreSQL 16` + `pgvector` | Giữ dữ liệu quan hệ (ACID) và embedding trong cùng một DB, đơn giản hóa backup/tenant isolation. |
| **DC-08** | Grounding Architecture | RAG pipeline (chunking + citation) | Mọi câu trả lời/bản nháp AI phải neo vào `document_id`, `version`, `page_no` và snippet nguồn. |
| **DC-09** | Frontend | `React` + `JavaScript` / `TypeScript` + `Tailwind CSS` | Đồng nhất hệ sinh thái JavaScript với Backend; tối ưu xây dựng workspace đa bảng. |
| **DC-10** | Backend API | `Node.js 20 LTS` + `Express` / `NestJS` (JavaScript) | Non-blocking I/O hiệu quả cho REST API, upload file, BullMQ orchestration và kết nối gRPC Client (`@grpc/grpc-js`). |
| **DC-11** | Deployment Style | Polyglot Modular Monolith (Docker Compose) | Tách riêng container Node.js Core và Python Worker gRPC; dễ scale ngang Python Worker khi tải AI tăng. |
| **DC-13** | Async Processing & RPC | `BullMQ` (Redis) + **gRPC** (`HTTP/2` + Protobuf) | Giao tiếp nhị phân strongly-typed giữa Node.js và Python, hỗ trợ streaming tiến độ và deadline/timeout rõ ràng (`NFR-07`, `FR-57`). |
| **DC-14** | AI Integration Layer | Python Adapter Interface (`BaseAIProvider`) | Đóng gói hoàn toàn lời gọi VNPT AI / LLM bên thứ ba trong Python Worker; dễ mock khi test và chuyển đổi fallback (`NFR-27`). |

*Ràng buộc bắt buộc từ SRS (`DC-01`: ưu tiên VNPT SmartReader, `DC-02`: ưu tiên VNPT SmartBot, `DC-12`: không custom model training) được thực thi thông qua `BaseAIProvider` trong Python Worker.*

## 3. Core Database Schema (Logical ERD)

Tất cả các bảng nghiệp vụ đều chứa cột `tenant_id UUID NOT NULL`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` (trừ bảng `audit_logs` chỉ có `created_at` dạng append-only).

```mermaid
erDiagram
  TENANTS ||--o{ USERS : has
  TENANTS ||--o{ DOCUMENTS : owns
  TENANTS ||--o{ CAPABILITIES : owns
  TENANTS ||--o{ TENDERS : tracks
  TENANTS ||--o{ RESOURCES : configures
  TENANTS ||--o{ SHARED_TASKS : consolidates

  DOCUMENTS ||--o{ DOCUMENT_VERSIONS : versions
  DOCUMENT_VERSIONS ||--o{ DOCUMENT_CHUNKS : splits
  CAPABILITIES }o--|| DOCUMENT_VERSIONS : evidenced_by

  TENDERS ||--o{ TENDER_VERSIONS : versions
  TENDER_VERSIONS ||--o{ TENDER_REQUIREMENTS : decomposes
  TENDER_REQUIREMENTS ||--o{ MATCH_RESULTS : evaluated_as
  MATCH_RESULTS }o--o| CAPABILITIES : references

  TENDER_REQUIREMENTS ||--o{ TASKS : generates
  SHARED_TASKS ||--o{ TASK_LINKS : maps_to
  TASKS ||--o{ TASK_LINKS : linked_in
  RESOURCES ||--o{ TASK_ASSIGNMENTS : assigned_to
  TASKS ||--o{ TASK_ASSIGNMENTS : tracked_by

  TENANTS ||--o{ PORTFOLIOS : optimizes
  PORTFOLIOS ||--o{ PORTFOLIO_ITEMS : selects
  PORTFOLIO_ITEMS }o--|| TENDERS : includes

  TENANTS ||--o{ AUDIT_LOGS : records
```

### Ràng buộc dữ liệu & Indexes quan trọng

* **Versioning & Invalidation:** Khi `tender_versions` hoặc `document_versions` phát sinh bản mới (`is_active = true`), domain event ở Node.js đánh dấu `is_stale = true` cho toàn bộ `match_results`, `tasks` và `approvals` phụ thuộc (`BR-12`, `BR-14`).
* **Vector Index:** Cột `embedding vector(1024)` trên `document_chunks` và `tender_requirements` dùng HNSW index, luôn kết hợp điều kiện lọc `WHERE tenant_id = :tid`.
* **Task Assignment History:** Bảng `task_assignments` lưu `task_id`, `resource_id`, `status` (`PROPOSED | ASSIGNED | REJECTED | REASSIGNED | COMPLETED`), `assigned_hours`, `logged_hours`, `match_score`, `rationale_json`, `override_reason`, `approved_by` và `row_version INT NOT NULL` để kiểm soát **Optimistic Locking** (`NFR-29`, `BR-26`–`BR-29`).
* **Audit Log Immutability:** Thu hồi quyền `UPDATE` và `DELETE` ở tầng PostgreSQL role đối với bảng `audit_logs` (`NFR-42`).

## 4. API, gRPC Contract & Worker Design

### 4.1. Nhóm endpoint REST chính trên Node.js (`/api/v1`)

| Module | Endpoint mẫu | Phương thức | Ghi chú kỹ thuật |
|---|---|---|---|
| **Auth & Tenant** | `/auth/login`, `/auth/refresh`, `/tenants/members` | `POST`, `GET`, `PATCH` | JWT (access ngắn + refresh), RBAC middleware kiểm tra `scope` + `tenant_id`. |
| **Documents & KB** | `/documents/upload`, `/documents/{id}/extract` | `POST` | Validate MIME/magic bytes + virus scan → đẩy S3 → push job vào BullMQ (`202 Accepted`). |
| **Tenders & Matching** | `/tenders`, `/tenders/{id}/amendments`, `/tenders/{id}/match` | `POST`, `GET` | So sánh diff phiên bản HSMT; gọi gRPC `EmbedTexts` + hybrid search + JS Rule Engine. |
| **Cross-tender** | `/consolidation/analyze`, `/shared-tasks/{id}/validate` | `POST`, `PATCH` | Gọi gRPC `ClusterRequirements` + bắt buộc qua gate kiểm tra phạm vi/hiệu lực (`BR-05`). |
| **Optimization** | `/portfolios/optimize`, `/portfolios/{id}/simulate`, `/portfolios/{id}/approve` | `POST` | Gọi gRPC `OptimizePortfolio` (deadline cứng `10s`); trả `INFEASIBLE` kèm conflict constraints (`BR-25`). |
| **Task Assignment** | `/tasks/auto-propose-assignments`, `/tasks/{id}/assignment/approve`, `/tasks/{id}/assignment/reassign` | `POST`, `PATCH` | Tự động đề xuất người (`PROPOSED`), duyệt/đổi người (`BR-26`–`BR-28`), bàn giao bảo lưu giờ đã làm (`BR-29`). |
| **Execution & QA** | `/tasks/{id}/time-logs`, `/bids/{id}/compliance-check`, `/bids/{id}/approve` | `POST`, `PATCH` | Chặn state transition sang `READY_FOR_SUBMISSION` nếu `critical_issues_count > 0` (`BR-16`). |

### 4.2. Hợp đồng giao tiếp gRPC (`proto/ai_worker.proto`)

```protobuf
syntax = "proto3";
package bidscale.aiworker.v1;

service AIWorkerService {
  // Bóc tách văn bản/OCR và phân rã yêu cầu HSMT
  rpc ExtractDocument (ExtractDocumentRequest) returns (ExtractDocumentResponse);
  rpc ExtractRequirements (ExtractRequirementsRequest) returns (ExtractRequirementsResponse);

  // Sinh bản nháp RAG & tạo vector embedding
  rpc GenerateDraft (GenerateDraftRequest) returns (GenerateDraftResponse);
  rpc EmbedTexts (EmbedTextsRequest) returns (EmbedTextsResponse);

  // Gom cụm yêu cầu liên gói thầu & tối ưu danh mục CP-SAT
  rpc ClusterRequirements (ClusterRequest) returns (ClusterResponse);
  rpc OptimizePortfolio (OptimizeRequest) returns (OptimizeResponse);
}

message JobMetadata {
  string request_id = 1;
  string tenant_id = 2;
  string idempotency_key = 3;
}

message AIUsageMetrics {
  string provider = 1;
  string model_version = 2;
  string prompt_version = 3;
  int32 input_tokens = 4;
  int32 output_tokens = 5;
  int32 latency_ms = 6;
  double estimated_cost_usd = 7;
}
```

* **Node.js gRPC Client (`@grpc/grpc-js`):** Gắn `metadata` (trace ID, tenant ID) và **gRPC deadline** trên mọi lời gọi (ví dụ: `10s` cho `OptimizePortfolio`, `120s–300s` cho `ExtractDocument`).
* **Retry & Circuit Breaker:** Kết hợp retry tự động trong BullMQ đối với lỗi tạm thời (`UNAVAILABLE`, `DEADLINE_EXCEEDED`). Nếu Python Worker hoặc VNPT AI API lỗi liên tiếp, Node.js mở circuit breaker và vẫn phục vụ 100% thao tác CRUD thủ công (`NFR-27`, `NFR-30`).
* **Ghi vết chi phí:** Node.js nhận `AIUsageMetrics` từ mỗi gRPC response và ghi trực tiếp vào bảng `ai_usage_logs` (`NFR-36`, `NFR-39`, `NFR-40`).

### 4.3. Python AI Provider Adapter (`DC-14`)

```python
class BaseAIProvider(Protocol):
    async def extract_document(self, file_uri: str, doc_type: str) -> ExtractionResult: ...
    async def extract_requirements(self, chunks: list[str]) -> list[RequirementDraft]: ...
    async def generate_draft(self, prompt: str, evidence_chunks: list[Chunk]) -> DraftResult: ...
    async def embed_texts(self, texts: list[str]) -> list[list[float]]: ...
```

Python Worker không giữ trạng thái phiên đăng nhập người dùng và không gọi ngược vào cơ sở dữ liệu nghiệp vụ để sửa trạng thái trực tiếp; mọi kết quả đều trả về qua gRPC cho Node.js xác thực và lưu trữ.

## 5. Technical Design for Core Use Cases

### 5.1. `UC-10`: Consolidate Cross-tender Tasks (`FR-27` – `FR-31`, `FR-38`)

**Mục tiêu kỹ thuật:** Phát hiện nhóm tác vụ tương đồng giữa nhiều HSMT và chỉ xác nhận dùng chung khi thỏa mãn điều kiện nghiệp vụ.

```mermaid
sequenceDiagram
  participant BM as Bid Manager (UI)
  participant NODE as Node.js Core (API + Rule Engine)
  participant DB as PostgreSQL + pgvector
  participant PY as Python AI Worker (gRPC)

  BM->>NODE: POST /consolidation/analyze (tender_ids[])
  NODE->>DB: Load active requirements & embeddings (tenant_id)
  NODE->>PY: gRPC ClusterRequirements(items, threshold)
  PY-->>NODE: Return candidate clusters & similarity scores
  loop For each candidate cluster
    NODE->>NODE: JS Rule Engine checks scope, cert validity, quantitative rules
    NODE-->>NODE: Classify Fully Reusable | Partially Reusable | Unique
  end
  NODE->>NODE: Compute H_shared, H_unique, H_review (BR-C02)
  NODE->>DB: Save draft shared_tasks & task_links
  NODE-->>BM: Return clusters, net hours saved & validation reasons
```

* **Guardrail quan trọng:** Nếu $H_{\text{review\_total}} \ge H_{\text{duplicate\_eliminated}}$ (việc kiểm tra lại tốn hơn làm độc lập), hệ thống tự hạ hạng đề xuất xuống `Unique` hoặc gắn cảnh báo `Negative Synergy`.

### 5.2. `UC-11`: Optimize Bid Portfolio (`FR-24` – `FR-26`, `FR-32` – `FR-34`)

**Luồng xử lý:** Node.js thu thập dữ liệu gói thầu, năng lực nhân sự và `shared_tasks` từ PostgreSQL → gửi qua gRPC `OptimizePortfolio` → Python Worker chạy **`OR-Tools CP-SAT`** và trả nghiệm → Node.js chạy hàm `verifyPortfolioConstraints(solution)` độc lập để kiểm chứng lại trước khi trả về UI (`NFR-41`).

**Mô hình hóa toán học trong Python Worker (`OR-Tools CP-SAT`):**

* **Biến quyết định:**
  * $x_i \in \{0, 1\}$: chọn (`1`) hay loại (`0`) gói thầu $i$.
  * $y_g \in \{0, 1\}$: kích hoạt (`1`) hay không (`0`) `shared_task` nhóm $g$.

* **Ràng buộc liên kết `shared_task`:**
  $$x_i \le y_g \quad \forall i \in \text{tenders}(g)$$
  *(Chỉ cần chọn ít nhất 1 gói thầu dùng nhóm $g$ thì phải tính `shared effort` của $g$ một lần).*

* **Ràng buộc nguồn lực theo nhân sự $r$, kỹ năng $k$ và cửa sổ thời gian $t$:**
  $$\sum_g h^{\text{shared}}_{g,r,k,t} y_g + \sum_i \left(h^{\text{unique}}_{i,r,k,t} + h^{\text{review}}_{i,r,k,t}\right) x_i \le H^{\text{available}}_{r,k,t}$$

* **Hàm mục tiêu (`BR-C05`):**
  * Mặc định (thiếu dữ liệu tài chính): $\max \sum_i x_i$.
  * Đủ dữ liệu tài chính: $\max \left(\sum_i P_i M_i x_i - C(x, y)\right)$.

* **Xử lý vô nghiệm:** Nếu `INFEASIBLE`, Python Worker chẩn đoán nhóm ràng buộc xung đột (không trả nghiệm vi phạm) để Node.js hiển thị nguyên nhân cho người dùng (`BR-25`).

### 5.3. Auto-Proposed Task Assignment & Human Review (`FR-36`, `FR-37`, `BR-26` – `BR-29`)

Sau khi `Portfolio` được duyệt (`FR-34`), Node.js chạy bước tự động đề xuất người phụ trách theo luồng **Scoring Engine đề xuất → `Bid Manager (A02)` kiểm tra/duyệt lại**:

1. **Lọc cứng (Hard Filters — JS Rule Engine):** Chỉ giữ các ứng viên đang `active`, đúng nhóm chuyên môn bắt buộc (`BR-08`) và còn đủ giờ khả dụng trước deadline tác vụ (`BR-07`). Với `shared task`, chỉ đề xuất **1 owner chính** (`BR-27`).
2. **Chấm điểm xếp hạng ứng viên (Scoring):**
   $$\text{Score}(t, r) = w_1 \cdot \text{SkillFit}(t, r) + w_2 \cdot \text{AvailabilityRatio}(r, t) + w_3 \cdot \text{PastExperience}(t, r)$$
   Lưu top ứng viên kèm `rationale_json` (điểm từng tiêu chí, số giờ trống còn lại) để `A02` hiểu rõ lý do đề xuất.
3. **Máy trạng thái phân công (Assignment State Machine):**

```mermaid
stateDiagram-v2
  [*] --> UNASSIGNED
  UNASSIGNED --> PROPOSED : Auto-propose (Scoring Engine)
  PROPOSED --> ASSIGNED : A02 Approve
  PROPOSED --> ASSIGNED : A02 Edit & Approve (override_reason if BR-07/08 warned)
  PROPOSED --> UNASSIGNED : A02 Reject
  ASSIGNED --> IN_PROGRESS : Assignee starts
  IN_PROGRESS --> REASSIGNED : Handover / User deactivated (BR-29)
  REASSIGNED --> ASSIGNED : New owner confirmed (remaining hours)
  IN_PROGRESS --> COMPLETED : Output verified
```

4. **Cảnh báo chủ động:** Scheduled job trên Node.js (`BullMQ repeatable job`) định kỳ quét các `task_assignments` có `remaining_hours > available_hours_before_deadline` hoặc sát deadline để bắn cảnh báo quá tải/trễ hạn cho `A02`.

## 6. Security, Observability & Deployment Architecture

* **Authentication & Security:**
  * Bắt buộc kiểm tra `tenant_id` tại middleware Node.js + Row-Level Security (RLS) tùy chọn ở PostgreSQL.
  * Kênh gRPC nội bộ chạy trong mạng Docker private (tùy chọn bật **mTLS** ở môi trường production).
  * Tách riêng `system prompt` và dữ liệu tài liệu untrusted (đóng gói XML delimiter rõ ràng) trong Python Worker; LLM không có quyền gọi endpoint duyệt/nộp/xóa (`NFR-24`).
  * Mật khẩu băm `Argon2id`; file storage dùng pre-signed URL thời hạn ngắn (`≤ 15 phút`).
* **Observability:**
  * Structured JSON logging ở cả Node.js (`pino`) và Python (`structlog`) đồng bộ cùng `trace_id`, `tenant_id`, `job_id`.
  * Metrics Prometheus/Grafana: `http_request_duration_seconds` (`p50/p95`), `grpc_server_handling_seconds`, `bullmq_job_duration_seconds`, `tenant_token_cost_total`.
* **Deployment MVP:**
  * Đóng gói Docker Compose gồm: `frontend` (Nginx), `backend-node` (Node.js API + BullMQ Worker + gRPC Client), `ai-worker-python` (gRPC Server + OR-Tools + AI Adapter), `redis`, `postgres` (`pgvector`), và Object Storage (MinIO hoặc S3).
  * Có thể tăng số lượng replica của container `ai-worker-python` độc lập khi tải OCR/embedding tăng (`NFR-32`).
  * Tự động sao lưu `pg_dump` hằng ngày mã hóa AES-256 đẩy sang storage độc lập (`RPO ≤ 24h`, `RTO ≤ 4h`).