# BidScale AI — Kế hoạch Triển khai & Phân công Chi tiết (Team 3 người)

> **Dùng cho Round 2.** Việc nộp bài ngày 26/12 theo [KE_HOACH_NOP_BAI_26-12.md](KE_HOACH_NOP_BAI_26-12.md).

> **Kiến trúc mục tiêu:** Node.js Core Backend + gRPC + Python AI/Solver Worker + PostgreSQL 16 + pgvector (theo `04_EER.md`, RLS bắt buộc) + React/TypeScript Frontend.  
> **Phần của A:** chi tiết và các thay đổi về phạm vi, thứ tự ở [PLAN_THANH_VIEN_A.md](PLAN_THANH_VIEN_A.md).  
> **Phạm vi:** P0 (Round 2 MVP) — Lộ trình 4 tuần (Giai đoạn 0 → Giai đoạn 4).

## 1. Phân vai 3 thành viên

| Mã thành viên | Vai trò chính | Phạm vi sở hữu chính | Đầu ra bàn giao |
|---|---|---|---|
| **1 - A** *(Lead / Backend & DB)* | Core Backend, Database, Security & Infra | Schema PostgreSQL (`001`–`004`), Composite FK, RLS, Trigger; Node.js REST API, Auth/RBAC, Multi-tenant middleware; BullMQ/Redis queue, gRPC Client & file storage; Rule Engine; Audit log & versioning | Migration DB, OpenAPI docs, Rule Engine, Docker Compose |
| **2 - B** *(AI & Optimization)* | Python Worker, AI Pipeline & CP-SAT Solver | Python gRPC server (stateless); adapter VNPT SmartReader/SmartBot (kèm mock); trích xuất yêu cầu & provenance (`bbox_json`, `source_quote`); embedding/clustering (`BGE-M3`); `OR-Tools CP-SAT` & scoring đề xuất người phụ trách | Worker Python, `.proto` contract, prompt/parser, script eval AI & benchmark solver |
| **3 - C** *(Frontend, Data & QA)* | UI/UX, Data Crawl/Synthetic & E2E Testing | Giao diện React/TypeScript/Tailwind cho toàn bộ luồng MVP; crawl/thu thập HSMT mẫu & sinh dữ liệu synthetic/ground truth; kiểm thử E2E & đóng gói `demo_seed` | Web app hoàn chỉnh, bộ dataset `seed/synthetic`, kịch bản test E2E |

### Phạm vi Round 2: giữ và hoãn

Ước lượng thô theo ngày công toàn thời gian: khoảng 17–18,5 ngày mỗi người trên khoảng 17 ngày trước code freeze, gần như không có dự phòng. Thêm việc mới thì phải bớt việc khác.

| Phần | Làm trong Round 2 | Hoãn |
|---|---|---|
| Auth | Đăng nhập, 2 vai trò, tài khoản seed, RLS | Đăng ký, mời thành viên, phân quyền chi tiết |
| Lô và 2 túi | Schema có sẵn; chạy đấu trọn gói, `SINGLE` | Logic và giao diện chia lô, `TWO_ENVELOPE` |
| Kho năng lực | Nạp từ JSON, xem và sửa cơ bản | Màn hình CRUD riêng cho 5 loại |
| Xem HSMT | Mở đúng trang, hiện trích dẫn | Tô sáng theo tọa độ |
| Rule Engine | Hết hạn, thiếu minh chứng, so sánh số | Bộ luật cấu hình được |
| Solver | Kỹ năng, giờ công, deadline, shared task | Phụ thuộc giữa task, giải lại để giải thích |
| Hồ sơ | Bảng đáp ứng từ minh chứng đã duyệt, xuất XLSX | AI viết nháp, DOCX/PDF, ghi nhận `SUBMISSION` |
| Dashboard | Khối "giờ tiết kiệm" | Dashboard đầy đủ |
| HSMT sửa đổi (FR-14) | Giữ phiên bản trong schema | So sánh thay đổi, đánh dấu lỗi thời tự động |

Ba FR mức Must trong SRS chưa làm ở Round 2: FR-14 (HSMT sửa đổi), FR-41 (soạn nội dung), FR-43 (chỉnh sửa nội dung).

Nếu cuối tuần 2 vẫn trễ, cắt tiếp theo thứ tự: màn hình mô phỏng kịch bản, chỉnh sửa kho năng lực, giao diện duyệt phân công (chỉ hiển thị đề xuất).

## 2. Bảng phân công chi tiết từng giai đoạn

| STT | Giai đoạn | Tuần | Mã YC | Ưu tiên | Công việc | Mô tả chi tiết / Kết quả cần đạt (DoD) | Trạng thái | Người phụ trách | Nhánh Git & Thư mục độc quyền | Ghi chú / Phụ thuộc |
|---:|---|---|---|---|---|---|---|---|---|---|
| 0 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | DC-01, DC-02 | Must | Thử VNPT SmartReader/SmartBot | Gửi 1 HSMT scan, 1 bản text và 5 điều khoản; ghi lại tọa độ, bảng, JSON, quota, độ trễ. Chốt LLM dự phòng **trước ngày 3** | Chưa làm | **2 - B** | `docs/vnpt-api-test.md` | Làm đầu tiên |
| 1 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | Hạ tầng | Must | Khởi tạo Monorepo & Git Workflow | Tạo repo GitHub (`backend/`, `ai-worker/`, `frontend/`, `infra/`, `docs/`), cài `PULL_REQUEST_TEMPLATE.md`, GitHub Actions CI, branch protection cho `main`, `.gitignore` & `.env.example` | Chưa làm | **1 - A** | `.github/` & `root` | Làm đầu tiên để cả nhóm clone |
| 2 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | Hạ tầng, NFR-29 | Must | Schema PostgreSQL & Migration | `001_core.sql` theo `04_EER.md` trên PostgreSQL 16 + pgvector: tenant, tài liệu, gói thầu, yêu cầu, job; RLS fail-closed; Docker Compose với Redis/MinIO. `002`–`004` chốt ở đầu mỗi giai đoạn | Chưa làm | **1 - A** | `backend/db/migrations/` & `infra/docker-compose.yml` | Đường găng — chốt chung cả nhóm |
| 3 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | Hạ tầng | Must | Dựng Python gRPC Server & Mock AI Worker | Khởi tạo Python `grpc.aio` server + ThreadPoolExecutor, Dockerfile và healthcheck; tích hợp stub mock VNPT SmartReader/SmartBot để test kết nối cục bộ | Chưa làm | **2 - B** | `ai-worker/` | Chạy song song sau Task #1 |
| 4 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | Hạ tầng | Must | Chốt OpenAPI & gRPC Contract (`.proto`) | A viết OpenAPI (`docs/api-contract.md`), B viết `proto/ai_worker.proto` gồm 7 RPC theo SDD 4.2: `ExtractDocument`, `ExtractRequirements`, `MatchCapabilities`, `EmbedTexts`, `ClusterRequirements`, `OptimizePortfolio`, `GenerateDraft` (chưa triển khai ở Round 2) | Chưa làm | **1 - A** + **2 - B** | `docs/api-contract.md` & `proto/` | Thống nhất A ↔ B ↔ C trước khi code |
| 5 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | Hạ tầng | Must | Khởi tạo React + TS SPA & Design System | Dựng Vite + React + TypeScript + Tailwind, layout workspace, khung routing và trạng thái Loading/Empty/Error; **mock API từ OpenAPI** để không phải chờ backend | Chưa làm | **3 - C** | `frontend/src/core/` & `frontend/src/shared/` | Tham chiếu wireframe/luồng MVP |
| 6 | Giai đoạn 0 - Dựng khung & Hạ tầng | 1 | FR-04, FR-08, FR-09 | Must | Chuẩn bị Seed Data #1 (Doanh nghiệp & HSMT mẫu) | Thu thập **5 HSMT thật**, ít nhất 3 gói có việc trùng nhau, + `seed_company.json` (5 loại `CAPABILITY`, 5–8 nhân sự kèm kỹ năng và giờ trống) | Chưa làm | **3 - C** | `backend/db/seed/` | Phụ thuộc Task #2 |
| 7 | Giai đoạn 1 - Auth, Tài liệu & Trích xuất HSMT | 1 | FR-01–03 | Must | BE: Auth & Tenant tối giản | Đăng nhập/đăng xuất (JWT + Argon2id), 2 vai trò (Bid Manager, Approver), tài khoản seed; middleware `SET LOCAL app.current_tenant_id` | Chưa làm | **1 - A** | `feature/be-auth` -> `backend/src/modules/auth/` | Phụ thuộc Task #2 |
| 8 | Giai đoạn 1 - Auth, Tài liệu & Trích xuất HSMT | 1 | FR-04, FR-06–07, FR-09–10 | Must | BE: Upload tài liệu, `TENDER` & `NOTICE_VERSION` | API upload file lên MinIO, tạo `DOCUMENT`/`DOCUMENT_VERSION` (sha256, bất biến, thời hạn hiệu lực), `TENDER`, `NOTICE_VERSION`. Chưa làm giao diện chia lô | Chưa làm | **1 - A** | `feature/be-tender` -> `backend/src/modules/tender/` | Phụ thuộc Task #7 |
| 9 | Giai đoạn 1 - Auth, Tài liệu & Trích xuất HSMT | 2 | FR-05, FR-13 | Must | BE: Hàng đợi BullMQ & gRPC Client trích xuất | Đẩy job vào Redis/BullMQ (`ai_processing_job`), gọi gRPC `ExtractRequirements`, lưu `REQUIREMENT`, `REQUIREMENT_LOT`, `EVIDENCE`, `REQUIREMENT_SOURCE`; retry & xử lý timeout | Chưa làm | **1 - A** | `feature/be-extraction` -> `backend/src/modules/extraction/` | Phụ thuộc Task #3, #4, #8 |
| 10 | Giai đoạn 1 - Auth, Tài liệu & Trích xuất HSMT | 1–2 | FR-05, FR-13 | Must | AI: RPC `ExtractRequirements` & Provenance | Trích xuất qua adapter VNPT, hoặc LLM dự phòng chốt ở task 0; trả `mandatory_status`, `constraint_*`, `page_no`, `source_quote`, `bbox_json` nếu có; kiểm tra trích dẫn có thật trong văn bản | Chưa làm | **2 - B** | `feature/ai-extract` -> `ai-worker/services/extract/` | Phụ thuộc Task #0, #3, #4 |
| 11 | Giai đoạn 1 - Auth, Tài liệu & Trích xuất HSMT | 2 | FR-01, FR-04, FR-08–10 | Must | FE: Màn hình Auth, Kho năng lực & Upload HSMT | Đăng nhập, xem và sửa cơ bản kho năng lực nạp từ JSON, upload HSMT & tạo gói thầu | Chưa làm | **3 - C** | `feature/fe-core-upload` -> `frontend/src/features/core/` | Phụ thuộc Task #5; dùng mock API trước khi có #7, #8 |
| 12 | Giai đoạn 1 - Auth, Tài liệu & Trích xuất HSMT | 2 | NFR-11, NFR-12, NFR-16 | Must | Data: Tạo Ground Truth cho 5 HSMT | Gắn nhãn yêu cầu trong 5 HSMT (`mandatory_status`, trạng thái đáp ứng, cài case thiếu minh chứng/hết hạn). Báo cáo số mẫu thực tế | Chưa làm | **3 - C** | `data/ground-truth/` | Phụ thuộc Task #6 |
| 13 | Giai đoạn 2 - Đánh giá năng lực (`BidExpand`) | 2 | FR-15–23 | Must | BE: `BID_CASE`, Rule Engine, `ASSESSMENT_RUN` & duyệt Bid/No-bid | `002_assessment.sql`; Rule Engine 3 luật (hết hạn, thiếu minh chứng, so sánh số) phân loại `VERIFIED_MET`/`PARTIALLY_MET`/`NOT_MET`/`UNVERIFIED`; lưu gap; chặn `QUALIFIED` khi còn điều kiện bắt buộc chưa đạt; sinh task từ yêu cầu theo template kèm giờ ước tính sửa được | Chưa làm | **1 - A** | `feature/be-assessment` -> `backend/src/modules/assessment/` | Phụ thuộc Task #8, #9 |
| 14 | Giai đoạn 2 - Đánh giá năng lực (`BidExpand`) | 2 | FR-15–20 | Must | AI: RPC `EmbedTexts` & `MatchCapabilities` | Embedding tìm ứng viên minh chứng, trích giá trị và lý do. **Không trả trạng thái đáp ứng**; phần kết luận thuộc Rule Engine ở task 13 | Chưa làm | **2 - B** | `feature/ai-match` -> `ai-worker/services/match/` | Phụ thuộc Task #4, #10; dùng nhãn #12 để đo |
| 15 | Giai đoạn 2 - Đánh giá năng lực (`BidExpand`) | 2–3 | FR-13, FR-15–21, FR-56 | Must | FE: Split-view HSMT/`EVIDENCE` & Màn hình `BidExpand` | Mở HSMT đúng trang và hiện trích dẫn, danh sách yêu cầu bên phải; bảng đối chiếu năng lực, trạng thái Gap và nút duyệt `Bid / Conditional Bid / No-bid` | Chưa làm | **3 - C** | `feature/fe-bidexpand` -> `frontend/src/features/assessment/` | Phụ thuộc Task #11; dùng mock API trước khi có #9, #13 |
| 16 | Giai đoạn 3 - Cross-tender, CP-SAT & Phân công | 3 | FR-24–25, FR-29–34, FR-36–37 | Must | BE: `RESOURCE`, `TASK`, `PORTFOLIO` & `TASK_ASSIGNMENT` | `003_portfolio.sql`; API nhân sự/giờ trống, `SHARED_TASK`/`UNIQUE_TASK`, kiểm định điều kiện tái sử dụng (`FULLY`/`PARTIALLY`/`UNIQUE`), lưu `PORTFOLIO_VERSION`, kiểm tra lại nghiệm của solver, duyệt phân công (`PROPOSED → ASSIGNED`) | Chưa làm | **1 - A** | `feature/be-portfolio` -> `backend/src/modules/portfolio/` | Phụ thuộc Task #13 |
| 17 | Giai đoạn 3 - Cross-tender, CP-SAT & Phân công | 3 | FR-27–29, FR-31 | Must | AI: RPC `ClusterRequirements` | Gom cụm yêu cầu/tác vụ tương đồng giữa nhiều `BID_CASE` kèm điểm và lý do; tính giờ trước/sau và giờ tiết kiệm ròng. Kiểm định tái sử dụng thuộc task 16 | Chưa làm | **2 - B** | `feature/ai-cluster` -> `ai-worker/services/cluster/` | Phụ thuộc Task #4, #14 |
| 18 | Giai đoạn 3 - Cross-tender, CP-SAT & Phân công | 2–3 | FR-32–34, FR-37 | Must | AI: RPC `OptimizePortfolio` (`OR-Tools CP-SAT`) & Scoring | Mô hình CP-SAT theo SDD 5.2: chọn gói **và** người phụ trách trong ràng buộc kỹ năng/giờ công/deadline; bản đầu xong cuối tuần 2; báo kỹ năng thiếu giờ khi loại gói | Chưa làm | **2 - B** | `feature/ai-solver` -> `ai-worker/services/solver/` | Phụ thuộc Task #4, #20 (không chờ #17) |
| 19 | Giai đoạn 3 - Cross-tender, CP-SAT & Phân công | 3 | FR-24–25, FR-32–37 | Must | FE: Nguồn lực, Task Graph, Mô phỏng & Duyệt phân công | Màn hình giờ công/kỹ năng; danh sách việc dùng chung kèm giờ tiết kiệm; thay đổi giờ công để chạy lại danh mục; duyệt đề xuất phân công | Chưa làm | **3 - C** | `feature/fe-portfolio` -> `frontend/src/features/portfolio/` | Phụ thuộc Task #15; dùng mock API trước khi có #16 |
| 20 | Giai đoạn 3 - Cross-tender, CP-SAT & Phân công | 1 | NFR-09, FR-32 | Must | Data: Sinh Synthetic Dataset #2 (10–20 gói/lô) | Script sinh 10–20 `BID_CASE` có yêu cầu trùng lặp và xung đột giờ công/kỹ năng. **Làm ngay tuần 1** để B phát triển solver song song | Chưa làm | **3 - C** | `data/synthetic/` | Phụ thuộc định dạng đầu vào ở Task #4 |
| 21 | Giai đoạn 4 - Hồ sơ, Kiểm duyệt, Xuất file & QA | 4 | FR-40, FR-45–47, FR-49, FR-57–58 | Must | BE: `BID_PACKAGE`, kiểm tra tuân thủ, `AUDIT_LOG` & Export | `004_package.sql`; bảng đáp ứng từ minh chứng đã duyệt, `COMPLIANCE_FINDING` từ Rule Engine, chặn `READY_FOR_SUBMISSION` khi còn lỗi `CRITICAL`, form kết quả thầu, xuất **XLSX** | Chưa làm | **1 - A** | `feature/be-package` -> `backend/src/modules/package/` | Phụ thuộc Task #16 |
| 22 | Giai đoạn 4 - Hồ sơ, Kiểm duyệt, Xuất file & QA | 4 | FR-35, NFR-11–16 | Must | AI: Đánh giá chất lượng & xử lý lỗi | Báo cáo recall, false compliance, độ trễ CP-SAT kèm số mẫu; retry và chuyển sang nhập tay khi AI lỗi. AI viết nháp (`GenerateDraft`) để sau Round 2 | Chưa làm | **2 - B** | `feature/ai-compliance` -> `ai-worker/services/compliance/` | Phụ thuộc Task #10, #12, #14, #18 |
| 23 | Giai đoạn 4 - Hồ sơ, Kiểm duyệt, Xuất file & QA | 4 | FR-40, FR-45–47, FR-53, FR-57 | Must | FE: Kiểm duyệt hồ sơ & khối giờ tiết kiệm | Bảng đáp ứng, bảng lỗi `CRITICAL`/`WARNING`, nút duyệt/xuất XLSX, khối "giờ tiết kiệm" | Chưa làm | **3 - C** | `feature/fe-package` -> `frontend/src/features/package/` | Phụ thuộc Task #19; dùng mock API trước khi có #21 |
| 24 | Giai đoạn 4 - Hồ sơ, Kiểm duyệt, Xuất file & QA | 4 | NFR-18, NFR-19, BR-16, BR-17 | Must | QA: Kiểm thử E2E & Đóng gói `demo_seed` | Xác minh multi-tenant isolation, `SHARED_TASK` >= 2 gói, sửa hồ sơ sau khi duyệt sinh version mới, lỗi `CRITICAL` chặn nộp; đóng gói 1 lệnh nạp `demo_seed` sạch để diễn tập demo | Chưa làm | **3 - C** | `tests/e2e/` & `backend/db/demo_seed/` | Phụ thuộc Task #21, #22, #23 |
| 25 | Giai đoạn 4 - Hồ sơ, Kiểm duyệt, Xuất file & QA | 4 | — | Must | Slide, video & diễn tập Round 2 | Cập nhật slide theo số đo thật, quay video dự phòng, diễn tập ít nhất 2 lần | Chưa làm | **3 - C** *(A, B hỗ trợ)* | `slides/` | Bắt đầu ngay sau Code Freeze |

## 3. Các mốc đồng bộ bắt buộc (Sync Points)

1. **Cuối Ngày 2 (Contract Freeze):** Chốt xong `001_core.sql`, `ai_worker.proto` và OpenAPI của giai đoạn 1. Các migration sau chốt ở đầu mỗi giai đoạn. Không tự ý đổi tên trường mà không báo trên nhóm.
2. **Cuối Tuần 1 (Vertical Slice #1):** Upload 1 file HSMT trên UI → Node.js đẩy queue → Python gRPC trả kết quả trích xuất → lưu DB → hiện lại trên UI.
3. **Cuối Tuần 2 (Vertical Slice #2):** Solver bản đầu chạy với dữ liệu giả lập; chạy xong luồng `BidExpand` (đối chiếu năng lực, xem `EVIDENCE`, duyệt `Bid / No-bid`).
4. **Cuối Tuần 3 (USP Demo):** Chạy được demo **3 gói thầu** có `SHARED_TASK` và bộ tối ưu `OR-Tools CP-SAT` ra con số tiết kiệm giờ công ước tính kèm phân công nhân sự.
5. **Giữa Tuần 4 (Code Freeze):** Dừng thêm tính năng mới, tập trung sửa bug, khóa dữ liệu demo và diễn tập kịch bản thuyết trình.
