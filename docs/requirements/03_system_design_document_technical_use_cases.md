# BidScale AI – System Design Document (SDD) & Technical Use Cases

> **Phiên bản:** 0.6 — Đồng bộ với `01_SRS.md` (`FR-01` – `FR-64`) và `02_Business_Rules_and_Formulas.md` (`BR-01` – `BR-29`)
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
    ADV[Tender Advisor — FR-64]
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
  GS --> ADV
  OCR --> ADP --> VAI
  EMB --> ADP
  ADV --> ADP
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

Nguồn duy nhất cho thực thể, tên bảng, cột và quan hệ là [`04_EER.md`](04_EER.md). SDD không lặp lại sơ đồ để tránh lệch nhau.

Bảng riêng tư có `tenant_id NOT NULL`. Bảng có thể công khai (gói thầu, HSMT, trích đoạn) có `tenant_id NULL` khi dữ liệu là công khai.

### Ràng buộc dữ liệu & Indexes quan trọng

* **Versioning & Invalidation:** Khi `notice_version` hoặc `document_version` phát sinh bản mới, domain event ở Node.js đánh dấu `is_stale = true` cho toàn bộ `requirement_assessment`, `task` và `decision_approval` phụ thuộc (`BR-12`, `BR-14`).
* **Vector Index:** Cột `embedding vector(1024)` trên `document_chunk` và `requirement_embedding`, luôn lọc theo tenant trước. MVP quét chính xác, chưa cần HNSW.
* **Task Assignment History:** Bảng `task_assignment` lưu `execution_id`, `employee_id`, `assignment_status` (`PROPOSED | ASSIGNED | REJECTED | REASSIGNED | COMPLETED`), `assigned_hours`, `match_score`, `rationale_json`, `override_reason`, `approved_by_membership_id` và `row_version INT NOT NULL` để kiểm soát **Optimistic Locking**; giờ thực tế nằm ở `time_entry` (`NFR-29`, `BR-26`–`BR-29`).
* **Audit Log Immutability:** Thu hồi quyền `UPDATE` và `DELETE` ở tầng PostgreSQL role đối với bảng `audit_log` (`NFR-42`).

## 4. API, gRPC Contract & Worker Design

### 4.1. Nhóm endpoint REST chính trên Node.js (`/api/v1`)

| Module | Endpoint mẫu | Phương thức | Ghi chú kỹ thuật |
|---|---|---|---|
| **Auth & Tenant** | `/auth/login`, `/auth/refresh`, `/tenants/members` | `POST`, `GET`, `PATCH` | JWT (access ngắn + refresh), RBAC middleware kiểm tra `scope` + `tenant_id`. |
| **Documents & KB** | `/documents/upload`, `/documents/{id}/extract` | `POST` | Validate MIME/magic bytes + virus scan → đẩy S3 → push job vào BullMQ (`202 Accepted`). |
| **Tenders & Matching** | `/tenders`, `/tenders/{id}/amendments`, `/tenders/{id}/match` | `POST`, `GET` | So sánh diff phiên bản HSMT; gọi gRPC `EmbedTexts`, `MatchCapabilities` để lấy ứng viên, sau đó JS Rule Engine kết luận trạng thái. |
| **Cross-tender** | `/consolidation/analyze`, `/shared-tasks/{id}/validate` | `POST`, `PATCH` | Gọi gRPC `ClusterRequirements` + bắt buộc qua gate kiểm tra phạm vi/hiệu lực (`BR-05`). |
| **Optimization** | `/portfolios/optimize`, `/portfolios/{id}/simulate`, `/portfolios/{id}/approve` | `POST` | Gọi gRPC `OptimizePortfolio` (solver tối đa `8s`, deadline gRPC `12s`); trả lý do loại từng gói, và phần thiếu nếu các gói bắt buộc không khả thi (`BR-25`). |
| **Task Assignment** | `/tasks/auto-propose-assignments`, `/tasks/{id}/assignment/approve`, `/tasks/{id}/assignment/reassign` | `POST`, `PATCH` | Tự động đề xuất người (`PROPOSED`), duyệt/đổi người (`BR-26`–`BR-28`), bàn giao bảo lưu giờ đã làm (`BR-29`). |
| **Execution & QA** | `/tasks/{id}/time-logs`, `/bids/{id}/compliance-check`, `/bids/{id}/approve` | `POST`, `PATCH` | Chặn state transition sang `READY_FOR_SUBMISSION` nếu `critical_issues_count > 0` (`BR-16`). |
| **AI Advisor** | `/bids/{id}/chat/messages`, `/bids/{id}/advice`, `/advice/{id}` | `GET`, `POST`, `PATCH` | Lưu hội thoại, gom dữ kiện từ Rule Engine rồi gọi gRPC `GenerateAdvice`; `PATCH` ghi nhận làm hoặc bỏ qua. Chi tiết ở mục 5.4. |

### 4.2. Hợp đồng giao tiếp gRPC (`proto/ai_worker.proto`)

```protobuf
syntax = "proto3";
package bidscale.aiworker.v1;

service AIWorkerService {
  // Bóc tách văn bản/OCR và phân rã yêu cầu HSMT
  rpc ExtractDocument (ExtractDocumentRequest) returns (ExtractDocumentResponse);
  rpc ExtractRequirements (ExtractRequirementsRequest) returns (ExtractRequirementsResponse);

  // Trả ứng viên minh chứng, giá trị trích được, lý do; KHÔNG trả trạng thái đáp ứng
  rpc MatchCapabilities (MatchRequest) returns (MatchResponse);

  // Sinh bản nháp RAG & tạo vector embedding
  rpc GenerateDraft (GenerateDraftRequest) returns (GenerateDraftResponse);
  rpc EmbedTexts (EmbedTextsRequest) returns (EmbedTextsResponse);

  // Gom cụm yêu cầu liên gói thầu & tối ưu danh mục CP-SAT
  rpc ClusterRequirements (ClusterRequest) returns (ClusterResponse);
  rpc OptimizePortfolio (OptimizeRequest) returns (OptimizeResponse);

  // Trả lời câu hỏi hoặc diễn đạt lời khuyên từ dữ kiện backend gửi; KHÔNG đổi kết luận
  rpc GenerateAdvice (GenerateAdviceRequest) returns (GenerateAdviceResponse);
}

message AdviceFact {
  string fact_ref = 1; // Mã do backend cấp, worker trả lại nguyên văn
  string text = 2;     // Dữ kiện đã được luật tính hoặc trích từ HSMT
}

message ChatTurn {
  bool from_user = 1;
  string text = 2;
}

message GenerateAdviceRequest {
  JobMetadata meta = 1;
  string question = 2; // Trống: diễn đạt lời khuyên cho từng dữ kiện
  string step_code = 3;
  repeated ChatTurn history = 4; // Các tin nhắn gần nhất, cũ trước mới sau
  repeated AdviceFact facts = 5;
}

message AdviceItem {
  string text = 1;
  repeated string fact_refs = 2; // Dữ kiện đã dùng; trống thì backend bỏ câu này
}

message GenerateAdviceResponse {
  repeated AdviceItem items = 1; // Trống khi dữ kiện không đủ để trả lời
  AIUsageMetrics usage = 2;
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

* **Một danh sách RPC duy nhất:** 8 RPC trên là hợp đồng chung cho SDD và plan. `proto/ai_worker.proto` hiện có 4 RPC, các RPC còn lại thêm khi có tính năng dùng tới. Thông tin gói (`notice_fact`) trả thêm trong `ExtractRequirementsResponse`, không có RPC riêng. Kiểm định tái sử dụng và kiểm tra tuân thủ do Rule Engine ở Node.js thực hiện, không có RPC riêng.
* **Node.js gRPC Client (`@grpc/grpc-js`):** Gắn `metadata` (trace ID, tenant ID) và **gRPC deadline** trên mọi lời gọi (ví dụ: `12s` cho `OptimizePortfolio` với solver đặt `max_time_in_seconds = 8`, `360s` cho `ExtractDocument` vì `NFR-07` cho phép OCR đến 5 phút).
* **Retry & Circuit Breaker:** Kết hợp retry tự động trong BullMQ đối với lỗi tạm thời (`UNAVAILABLE`, `DEADLINE_EXCEEDED`). Nếu Python Worker hoặc VNPT AI API lỗi liên tiếp, Node.js mở circuit breaker và vẫn phục vụ 100% thao tác CRUD thủ công (`NFR-27`, `NFR-30`).
* **Ghi vết chi phí:** Node.js nhận `AIUsageMetrics` từ mỗi gRPC response và ghi trực tiếp vào bảng `ai_usage_log` (`NFR-36`, `NFR-39`, `NFR-40`).

### 4.3. Python AI Provider Adapter (`DC-14`)

```python
@dataclass
class SourceChunk:
    chunk_id: str
    version_id: str
    page_no: int | None
    bbox: BBox | None        # None nếu nhà cung cấp không trả tọa độ
    text: str

class BaseAIProvider(Protocol):
    async def extract_document(self, file_uri: str, doc_type: str) -> ExtractionResult: ...
    async def extract_requirements(self, chunks: list[SourceChunk]) -> list[RequirementDraft]: ...
    async def generate_draft(self, prompt: str, evidence_chunks: list[SourceChunk]) -> DraftResult: ...
    async def embed_texts(self, texts: list[str]) -> list[list[float]]: ...
    async def generate_advice(self, question: str, history: list[ChatTurn], facts: list[AdviceFact]) -> list[AdviceItem]: ...
```

`RequirementDraft` bắt buộc có `source_chunk_ids` và `source_quote`. Worker kiểm tra trích dẫn có thật trong chunk; không khớp thì gắn `needs_review`. Khi không có `bbox`, giao diện mở đúng trang và hiện đoạn trích.

**Điểm chưa xác minh về VNPT API** (cần thử trước khi code):

| Chưa rõ | Cách kiểm tra | Dự phòng |
|---|---|---|
| SmartReader có trả tọa độ và cấu trúc bảng không | Gửi 1 HSMT scan, 1 bản text | OCR mã nguồn mở, hoặc chỉ dẫn nguồn theo trang |
| SmartBot có trả JSON theo schema không | Gửi 5 điều khoản, validate bằng Pydantic | LLM thay thế qua adapter |
| Quota, dung lượng, độ trễ | Đo khi thử | Cache theo `sha256`, chạy trước dữ liệu demo |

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
  NODE->>DB: Save draft shared_task & task_bid_case
  NODE-->>BM: Return clusters, net hours saved & validation reasons
```

* **Guardrail quan trọng:** Nếu $H_{\text{review\_total}} \ge H_{\text{duplicate\_eliminated}}$ (việc kiểm tra lại tốn hơn làm độc lập), hệ thống tự hạ hạng đề xuất xuống `Unique` hoặc gắn cảnh báo `Negative Synergy`.

### 5.2. `UC-11`: Optimize Bid Portfolio (`FR-24` – `FR-26`, `FR-32` – `FR-34`)

**Luồng xử lý:** Node.js thu thập dữ liệu gói thầu, năng lực nhân sự và `shared_task` từ PostgreSQL → gửi qua gRPC `OptimizePortfolio` → Python Worker chạy **`OR-Tools CP-SAT`** và trả nghiệm → Node.js chạy hàm `verifyPortfolioConstraints(solution)` độc lập để kiểm chứng lại trước khi trả về UI (`NFR-41`).

**Mô hình hóa trong Python Worker (`OR-Tools CP-SAT`):** CP-SAT chỉ nhận số nguyên, nên thời gian tính bằng phút và tiền bằng nghìn đồng.

* **Biến quyết định:**
  * $x_i \in \{0, 1\}$: chọn gói thầu $i$.
  * $a_j \in \{0, 1\}$: task $j$ được thực hiện.
  * $z_{j,r} \in \{0, 1\}$: người $r$ phụ trách task $j$; chỉ tạo khi $r$ đủ kỹ năng (`BR-08`).
  * $w_{j,r,t} \ge 0$: số phút người $r$ làm task $j$ trong ngày $t$.
  * $u_{j,t} \in \{0, 1\}$: task $j$ có được làm trong ngày $t$.

* **Ràng buộc:**
  1. Task riêng: $a_j = x_i$. Shared task: $a_j = \max_{i \in \text{tenders}(j)} x_i$, nên chỉ tính công một lần (`BR-06`).
  2. Đúng một người phụ trách (`BR-27`): $\sum_r z_{j,r} = a_j$.
  3. Đủ khối lượng: $\sum_t w_{j,r,t} = h_j z_{j,r}$ và $w_{j,r,t} \le h_j u_{j,t}$.
  4. Không quá tải (`BR-07`): $\sum_j w_{j,r,t} \le H_{r,t}$.
  5. Deadline: nếu $x_i = 1$ thì $u_{j,t} = 0$ với mọi ngày $t$ sau deadline gói $i$. Shared task tự động theo deadline sớm nhất trong các gói được chọn.
  6. Phụ thuộc: task sau chỉ làm từ ngày kế tiếp ngày cuối của task trước *(P1)*.
  7. Gói bắt buộc theo đuổi: $x_i = 1$.

* **Hàm mục tiêu (`BR-C05`):**
  * Mặc định: $\max \left(W \sum_i x_i - \sum_j h_j a_j\right)$, với $W$ lớn hơn tổng số phút của mọi task: ưu tiên số gói, sau đó ít giờ công hơn.
  * Đủ dữ liệu tài chính: $\max \left(\sum_i \text{round}(P_i M_i)\, x_i - C(x, a)\right)$.

* **Giải thích kết quả (`BR-25`):** Nếu không có gói bắt buộc, bài toán luôn có nghiệm (không chọn gói nào), nên `INFEASIBLE` chỉ xảy ra khi có gói bắt buộc.
  * Gói bắt buộc không khả thi: giải lại với biến thiếu hụt năng lực, trả về "thiếu X phút kỹ năng K trước ngày D". Kết quả này chỉ để giải thích, không dùng làm danh mục.
  * Gói bị loại: giải lại với gói đó bị ép chọn, báo phần thiếu hoặc gói phải bỏ. Round 2 chỉ cần báo kỹ năng thiếu giờ.

* **Trạng thái trả về:** `OPTIMAL`, `FEASIBLE`, `INFEASIBLE`, `UNKNOWN`.

* **Đã chạy thử:** 20 gói, 100 task, 5 người, 20 ngày, dữ liệu ngẫu nhiên, máy 16 luồng, có cả ràng buộc phụ thuộc. 3/4 bộ dữ liệu đạt `OPTIMAL` sau 1,4–7,9 giây; bộ còn lại dừng ở 8 giây với nghiệm `FEASIBLE`.

### 5.3. Auto-Proposed Task Assignment & Human Review (`FR-36`, `FR-37`, `BR-26` – `BR-29`)

Sau khi `Portfolio` được duyệt (`FR-34`), người phụ trách do solver chọn được lưu ở trạng thái `PROPOSED` để `Bid Manager (A02)` duyệt. Khi A02 muốn đổi người, Scoring Engine ở Node.js xếp hạng người thay thế:

1. **Lọc cứng (Hard Filters — JS Rule Engine):** Chỉ giữ các ứng viên đang `active`, đúng nhóm chuyên môn bắt buộc (`BR-08`) và còn đủ giờ khả dụng trước deadline tác vụ (`BR-07`). Với `shared task`, chỉ đề xuất **1 owner chính** (`BR-27`).
2. **Chấm điểm xếp hạng ứng viên (Scoring):**
   $$\text{Score}(t, r) = w_1 \cdot \text{SkillFit}(t, r) + w_2 \cdot \text{AvailabilityRatio}(r, t) + w_3 \cdot \text{PastExperience}(t, r)$$
   Lưu top ứng viên kèm `rationale_json` (điểm từng tiêu chí, số giờ trống còn lại) để `A02` hiểu rõ lý do đề xuất.
3. **Máy trạng thái phân công (Assignment State Machine):**

```mermaid
stateDiagram-v2
  [*] --> UNASSIGNED
  UNASSIGNED --> PROPOSED : Auto-propose (solver)
  PROPOSED --> ASSIGNED : A02 Approve
  PROPOSED --> ASSIGNED : A02 Edit & Approve (override_reason if BR-07/08 warned)
  PROPOSED --> UNASSIGNED : A02 Reject
  ASSIGNED --> IN_PROGRESS : Assignee starts
  IN_PROGRESS --> REASSIGNED : Handover / User deactivated (BR-29)
  REASSIGNED --> ASSIGNED : New owner confirmed (remaining hours)
  IN_PROGRESS --> COMPLETED : Output verified
```

4. **Cảnh báo chủ động:** Scheduled job trên Node.js (`BullMQ repeatable job`) định kỳ quét các `task_assignment` có `remaining_hours > available_hours_before_deadline` hoặc sát deadline để bắn cảnh báo quá tải/trễ hạn cho `A02`.

### 5.4. Tender AI Advisor (`FR-64`)

**Mục tiêu kỹ thuật:** Dùng thông tin AI đã đọc từ HSMT cùng kết quả Rule Engine để trả lời câu hỏi và chủ động đưa lời khuyên ở từng bước. AI chỉ diễn đạt; ngày, số và kết luận do luật tính.

```mermaid
sequenceDiagram
  participant UI as Khung trợ lý (React)
  participant JS as Backend Node.js
  participant DB as PostgreSQL
  participant PY as Worker Python
  participant AI as Mô hình AI

  UI->>JS: Mở một bước, hoặc gửi câu hỏi
  JS->>DB: Đọc yêu cầu, notice_fact, gap, task, tin nhắn gần nhất
  JS->>JS: Rule Engine chọn việc cần khuyên, tính ngày và mức ưu tiên
  JS->>PY: GenerateAdvice(question, history, facts)
  PY->>AI: Prompt chỉ gồm dữ kiện được gửi
  AI-->>PY: Câu trả lời và mã dữ kiện đã dùng
  PY->>PY: Bỏ câu có số lạ hoặc mã dữ kiện không có thật
  PY-->>JS: items, usage
  JS->>JS: Kiểm tra lại mã dữ kiện
  JS->>DB: Ghi chat_message, advice, message_source
  JS-->>UI: Nội dung kèm nguồn
```

* **Worker không giữ trạng thái:** Hội thoại nằm trong DB. Backend gửi kèm các tin nhắn gần nhất trong mỗi lần gọi để AI hiểu câu hỏi nối tiếp.
* **Hai cách gọi:** Có `question` thì trả lời. `question` trống thì diễn đạt lời khuyên cho các dữ kiện đã chọn. Lời khuyên sinh một lần cho mỗi `assessment_run`, mở lại bước không gọi AI lại.
* **Gọi trực tiếp, không qua BullMQ:** Người dùng đang chờ câu trả lời. Đặt gRPC deadline ngắn và chốt con số sau khi đo thật.
* **Khi AI hoặc worker lỗi:** Backend trả câu của luật với `answer_source = 'RULE'`, khung trợ lý vẫn dùng được.
* **Không đủ dữ kiện:** Trả lời là chưa có dữ liệu, không suy đoán.
* **Dữ liệu gửi đi:** Chỉ dữ kiện của gói đang mở trong đúng tenant. Nội dung HSMT và câu hỏi được coi là dữ liệu, không phải chỉ thị cho mô hình.

**Ví dụ:** Chứng chỉ ISO 27001 hết hạn 30/11/2026, gia hạn ước tính 14 ngày, cần xong trước 12/01/2027. Luật tính ra phải gửi đề nghị chậm nhất 29/12/2026; AI viết thành lời khuyên và dẫn nguồn tới yêu cầu cùng chứng chỉ.

## 6. Security, Observability & Deployment Architecture

* **Authentication & Security:**
  * Bắt buộc kiểm tra `tenant_id` tại middleware Node.js + Row-Level Security (RLS) bắt buộc, fail-closed ở PostgreSQL.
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