# Plan triển khai của thành viên A (Round 2)

Chi tiết hóa các task 1, 2, 4, 7, 8, 9, 13, 16, 21 trong [planandphancong.md](planandphancong.md). Khi hai file khác nhau về phần của A, dùng file này.

**Mục tiêu:** từ 3 gói thầu, hệ thống đi hết luồng yêu cầu → đối chiếu → việc dùng chung → chọn danh mục → chặn lỗi → duyệt → xuất file, và dữ liệu vẫn còn sau khi khởi động lại.

## 1. Khác gì so với plan chung

| Thay đổi | Lý do |
|---|---|
| Làm luồng chính bằng dữ liệu mẫu trước, nối trích xuất HSMT sau | A không phải chờ phần AI; tính năng cốt lõi chạy sớm |
| Auth chỉ minh họa: 1 công ty, 2 người dùng cố định | Dành thời gian cho Rule Engine và danh mục |
| RLS, audit log, form kết quả thầu chuyển sang phần phụ | Luồng chính vẫn chạy khi thiếu |
| Chỉ tạo 55 trong 72 bảng P0 | Bỏ bảng chưa có tính năng nào dùng (lô, embedding, nộp thầu...) |
| Mốc "upload → trích xuất → hiện lên UI" dời từ tuần 1 sang đầu tuần 4 | Hệ quả của thay đổi đầu tiên; **B và C cần đồng ý** |

## 2. Lựa chọn kỹ thuật

| Phần | Chọn | Ghi chú |
|---|---|---|
| Runtime | Node.js 24 LTS, TypeScript | SDD ghi Node 20, bản này đã hết hỗ trợ từ 04/2026 |
| API | Express 5, prefix `/api/v1` | SDD cho phép Express hoặc NestJS; Express ít phải dựng hơn |
| Kiểm tra đầu vào | Zod, sinh OpenAPI từ schema Zod | Hợp đồng gửi C không lệch với code |
| Database | PostgreSQL 16, `pg` và file SQL | Không dùng ORM, vì schema đã thiết kế sẵn bằng SQL |
| Gọi worker | `@grpc/grpc-js` | Tối ưu: gọi trực tiếp, hạn 12 giây |
| Hàng đợi | BullMQ + Redis | Chỉ dùng cho trích xuất HSMT |
| Test | Vitest, database Postgres riêng cho test | |

**Cấu trúc mỗi module** trong `backend/src/modules/<tên>/`: `routes` (HTTP), `service` (nghiệp vụ, transaction), `repo` (SQL), `rules` (hàm thuần, không đụng database). Luật nằm trong `rules` để test nhanh và chỉ có một nơi kết luận trạng thái.

**Quy ước chung**
- Giờ công trong database là số thập phân, gửi solver thì đổi sang phút và làm tròn.
- Mọi truy vấn bảng riêng tư đều lọc `tenant_id`, kể cả khi mới có một công ty.
- Lỗi trả về dạng `{ code, message, details }`. Vi phạm luật nghiệp vụ trả `409`, sai đầu vào `422`, worker không sẵn sàng `503`.

## 3. Các giai đoạn

| Giai đoạn | Tuần | Kết quả nhìn thấy được |
|---|---|---|
| 0. Nền dữ liệu và hợp đồng | 1 | Một lệnh dựng hệ thống có dữ liệu mẫu; B, C có hợp đồng để làm song song |
| 1. BidExpand | 1–2 | Đối chiếu và duyệt Bid/No-bid cho 3 gói |
| 2. BidScale | 2–3 | Việc dùng chung, chọn danh mục, duyệt phân công |
| 3. BidWin | 3 | Chặn lỗi, duyệt, xuất XLSX. **Luồng chính hoàn chỉnh** |
| 4. Nhận HSMT | cuối 3 – đầu 4 | Tải PDF thật và đưa vào luồng chính |
| 5. Phần phụ, sửa lỗi | 4 | Chỉ làm khi giai đoạn 0–4 đã xong; khóa code giữa tuần 4 |

---

### Giai đoạn 0. Nền dữ liệu và hợp đồng

| Mã | Việc | Xong khi |
|---|---|---|
| 0.1 | Khung `backend/`: cấu hình, log, xử lý lỗi, `/health`, lint, test; CI chạy test khi mở PR | PR đầu tiên có CI xanh |
| 0.2 | Công cụ migration và `001_core.sql` | Chạy lại từ database rỗng không lỗi |
| 0.3 | Script seed, chuyển `demo/data/*.json` thành bản ghi | Chạy 2 lần không tạo dữ liệu trùng |
| 0.4 | Người dùng minh họa: `GET /demo-users`, header `X-Demo-User`, middleware gắn công ty và vai trò | Đổi người dùng thì quyền duyệt đổi theo |
| 0.5 | OpenAPI của giai đoạn 1–3, kèm ví dụ trả về | C dựng được API giả |
| 0.6 | Chốt `proto/ai_worker.proto` cùng B | Cả Node.js và Python sinh được code từ file này |
| 0.7 | Worker giả trả dữ liệu cố định | Backend chạy được khi chưa có worker của B |

`X-Demo-User` không phải bảo mật: chỉ bật khi có biến `DEMO_AUTH=true`, và chỉ chạy với dữ liệu giả lập hoặc công khai.

**Hợp đồng ưu tiên chốt với B**

| RPC | A gửi | B trả |
|---|---|---|
| `ExtractRequirements` | File hoặc văn bản từng trang | Yêu cầu, giá trị, đơn vị, trang, câu gốc |
| `MatchCapabilities` | Yêu cầu và năng lực | Cặp ứng viên, điểm, lý do. **Không có trạng thái** |
| `ClusterRequirements` | Yêu cầu của các gói | Nhóm, điểm giống nhau, lý do |
| `OptimizePortfolio` | Gói, việc, kỹ năng, giờ trống, hạn nộp | Gói được chọn, phân công, trạng thái, lý do loại |

---

### Giai đoạn 1. BidExpand

| Mã | Việc | Xong khi |
|---|---|---|
| 1.1 | `002_assessment.sql`, seed năng lực công ty | Có đủ chứng chỉ, sản phẩm, hợp đồng, tài chính |
| 1.2 | API kho năng lực: xem, sửa, thay minh chứng | Thay chứng chỉ sinh phiên bản tài liệu mới, không ghi đè bản cũ |
| 1.3 | Rule Engine | Qua hết bộ test luật bên dưới |
| 1.4 | Lượt đánh giá: lấy ứng viên, chạy luật, lưu kết quả và phần thiếu | Chạy lại sinh lượt mới, lượt cũ vẫn xem được |
| 1.5 | Đề xuất và duyệt Bid / Conditional Bid / No-bid | Còn điều kiện bắt buộc chưa Đạt thì không thể sang `QUALIFIED` |
| 1.6 | Sinh công việc từ mẫu, giờ ước tính sửa được | Mỗi gói có 9 việc, tổng 30 giờ như bộ mẫu |

**Luật, xét theo thứ tự**

| Điều kiện | Trạng thái | Loại thiếu |
|---|---|---|
| Không có minh chứng | `UNVERIFIED` | `EVIDENCE` |
| Hết hạn trước hạn nộp | `NOT_MET` | `EVIDENCE` |
| Khác thuộc tính, khác đơn vị, thiếu giá trị | `UNVERIFIED` | `INFORMATION` |
| Không đủ ngưỡng | `NOT_MET` | `CAPABILITY` |
| Còn hạn và đủ ngưỡng | `VERIFIED_MET` | |

`PARTIALLY_MET` có sẵn trong schema nhưng chưa có luật sinh ra; để sau, không gán theo cảm tính.

**Đề xuất:** mọi điều kiện bắt buộc Đạt → `Bid`; còn thiếu nhưng bổ sung kịp → `Conditional Bid`; có điều kiện không bổ sung kịp (doanh thu, hợp đồng) → `No-bid`.

**API**

| Method | Đường dẫn | Việc |
|---|---|---|
| `GET` | `/tenders`, `/tenders/{id}/requirements` | Gói và yêu cầu kèm nguồn |
| `PATCH` | `/requirements/{id}/review` | Người dùng sửa, xác nhận yêu cầu |
| `GET`, `PATCH` | `/capabilities`, `/capabilities/{id}` | Kho năng lực |
| `POST` | `/capabilities/{id}/evidence` | Thay minh chứng |
| `POST` | `/bid-cases` | Theo đuổi một gói |
| `POST`, `GET` | `/bid-cases/{id}/assessments`, `/bid-cases/{id}/assessments/current` | Chạy và xem đánh giá |
| `POST` | `/assessments/{id}/decision` | Duyệt Bid/No-bid |
| `GET`, `PATCH` | `/bid-cases/{id}/tasks`, `/tasks/{id}` | Việc và giờ ước tính |

---

### Giai đoạn 2. BidScale

Phần quan trọng nhất. Làm 2.4–2.6 trước với nhóm việc có sẵn trong seed, rồi mới nối gom nhóm của B ở 2.2.

| Mã | Việc | Xong khi |
|---|---|---|
| 2.1 | `003_portfolio.sql`, API nhân sự, kỹ năng, giờ trống | Giờ trống = giờ phân bổ − giờ đã cam kết |
| 2.2 | Lấy nhóm việc giống nhau từ B, người dùng xem và duyệt | Nhóm chưa duyệt không được tính vào giờ tiết kiệm |
| 2.3 | Kiểm tra dùng chung được không | Phân loại đúng 3 mức, có lý do |
| 2.4 | Tính giờ trước, sau | Bộ mẫu ra 90 và 66,5 giờ |
| 2.5 | Gọi solver, **kiểm tra lại nghiệm**, lưu phiên bản danh mục | 3 kịch bản mẫu ra đúng số |
| 2.6 | Duyệt danh mục, duyệt phân công `PROPOSED → ASSIGNED` | Chỉ danh mục đã duyệt mới tạo phân công |

**Kiểm tra dùng chung (2.3)**

| Mức | Điều kiện | Tính giờ |
|---|---|---|
| Hoàn toàn | Cùng loại việc, cùng thuộc tính, cùng đơn vị và ngưỡng, minh chứng còn hạn đến mọi hạn nộp | Làm 1 lần + kiểm tra mỗi gói |
| Một phần | Như trên nhưng khác ngưỡng | Làm 1 lần + điều chỉnh và kiểm tra mỗi gói |
| Riêng | Khác đơn vị hoặc phạm vi, minh chứng hết hạn với gói đó, hoặc không tiết kiệm | Làm riêng |

Giờ tiết kiệm của một nhóm `n` gói = `(n − 1) × giờ làm − tổng giờ kiểm tra và điều chỉnh`. Kết quả ≤ 0 thì xếp vào "Riêng".

**Cách lưu:** giữ các việc riêng ban đầu để tính giờ gốc. Khi duyệt dùng chung, tạo một việc `SHARED` và trỏ các việc riêng về nó qua `parent_shared_task_id`; việc đã trỏ không được tính lần hai.

**Trường hợp cần thống nhất với B:** nếu danh mục chỉ còn 1 gói dùng việc chung thì không tính giờ kiểm tra thêm. Bản demo hiện vẫn tính, nên 1 gói tốn khoảng 32 giờ thay vì 30.

**Kiểm tra lại nghiệm (2.5).** Từ chối và báo lỗi nếu có một điều sai:
- Mỗi việc của gói được chọn có đúng một người phụ trách, đúng kỹ năng.
- Không ai vượt giờ trống; việc xong trước hạn nộp.
- Việc dùng chung chỉ tính một lần.
- Gói bắt buộc theo đuổi không bị loại.
- Tổng giờ B trả khớp với tổng A tự tính.

Solver quá hạn mà vẫn có nghiệm thì lưu với trạng thái `FEASIBLE` và hiện "chưa chứng minh tối ưu".

**API**

| Method | Đường dẫn | Việc |
|---|---|---|
| `GET`, `PATCH` | `/employees`, `/employees/{id}/availability` | Nhân sự và giờ trống |
| `POST` | `/consolidation/analyze` | Tìm việc giống nhau và phân loại |
| `POST` | `/clusters/{id}/decision` | Duyệt hoặc từ chối dùng chung |
| `GET` | `/workload-summary` | Giờ trước, sau, tiết kiệm |
| `POST` | `/portfolios/optimize` | Tạo phiên bản danh mục mới; nhận giờ thử nghiệm mà không sửa giờ thật |
| `GET` | `/portfolio-versions/{id}` | Gói chọn, loại, phân công |
| `POST` | `/portfolio-versions/{id}/decision` | Duyệt danh mục |
| `POST` | `/assignments/{id}/decision` | Duyệt phân công |

---

### Giai đoạn 3. BidWin

| Mã | Việc | Xong khi |
|---|---|---|
| 3.1 | `004_package.sql`, tạo hồ sơ từ lượt đánh giá hiện hành | Mỗi yêu cầu có một dòng đáp ứng |
| 3.2 | Phân loại lỗi | Bắt buộc chưa Đạt → `CRITICAL`; không bắt buộc → `WARNING` |
| 3.3 | Duyệt và chuyển trạng thái | Luồng bên dưới, chặn ở backend |
| 3.4 | Hủy hiệu lực khi dữ liệu đổi | Thay minh chứng sau khi duyệt thì có phiên bản mới, phải duyệt lại |
| 3.5 | Xuất XLSX | Số dòng và trạng thái khớp với API, có trang và câu gốc |

**Trạng thái:** `DRAFT → APPROVED → READY_FOR_SUBMISSION`.
- Còn lỗi `CRITICAL` thì không thể duyệt, cũng không thể sang sẵn sàng nộp.
- Chỉ Approver duyệt được.
- Phiên bản đã duyệt không sửa được; mọi thay đổi tạo phiên bản mới ở `DRAFT`.

**API**

| Method | Đường dẫn | Việc |
|---|---|---|
| `POST` | `/bid-cases/{id}/packages` | Tạo hoặc làm mới hồ sơ |
| `GET` | `/package-versions/{id}` | Bảng đáp ứng và lỗi |
| `POST` | `/package-versions/{id}/decision` | Duyệt, từ chối |
| `POST` | `/package-versions/{id}/ready` | Sẵn sàng nộp |
| `GET` | `/package-versions/{id}/export.xlsx` | Xuất file |

---

### Giai đoạn 4. Nhận HSMT

| Mã | Việc | Xong khi |
|---|---|---|
| 4.1 | Tải PDF: kiểm tra loại và dung lượng, tính `sha256`, lưu file, tạo gói thầu | File sai bị từ chối; tải trùng không tạo bản thứ hai |
| 4.2 | Hàng đợi và trạng thái xử lý | Thấy `QUEUED`, `RUNNING`, `SUCCEEDED`, `FAILED` |
| 4.3 | Gọi `ExtractRequirements`, kiểm tra và lưu trong một transaction | Lỗi giữa chừng không để lại dữ liệu dở |
| 4.4 | Người dùng sửa, xác nhận yêu cầu cần xem lại | Yêu cầu chưa xác nhận không thể thành Đạt |
| 4.5 | Thử lại và nhập tay khi AI lỗi | Thử lại không tạo yêu cầu trùng |

| Method | Đường dẫn | Việc |
|---|---|---|
| `POST` | `/tenders/upload` | Tải HSMT, trả `job_id` |
| `GET`, `POST` | `/jobs/{id}`, `/jobs/{id}/retry` | Trạng thái, thử lại |
| `POST` | `/tenders/{id}/requirements` | Nhập tay yêu cầu |

File lưu trên ổ đĩa qua một lớp `storage`; chuyển sang MinIO khi cần.

---

### Giai đoạn 5. Phần phụ, theo thứ tự

1. Audit log: ai duyệt, sửa gì, lúc nào.
2. Đổi người phụ trách, cảnh báo quá giờ hoặc sai kỹ năng, bắt ghi lý do.
3. So sánh 2 phiên bản danh mục.
4. Ghi kết quả thầu.
5. HSMT sửa đổi, đánh dấu kết quả cũ.
6. Auth thật và RLS. **Chuyển lên đầu nếu hệ thống sẽ chứa dữ liệu thật của doanh nghiệp.**
7. Chia lô, 2 túi hồ sơ, DOCX/PDF.

## 4. Bảng dữ liệu theo migration

| File | Bảng | Số bảng |
|---|---|---:|
| `001_core.sql` | `organization`, `app_user`, `role`, `membership`, `membership_role`, `employee_resource`, `skill`, `resource_skill`, `resource_availability`, `source_system`, `tender`, `notice_version`, `document`, `document_version`, `notice_attachment`, `evidence`, `requirement`, `requirement_source`, `requirement_review`, `ai_processing_job` | 20 |
| `002_assessment.sql` | `capability` và 5 bảng con, `capability_evidence`, `bid_case`, `assessment_run`, `requirement_assessment`, `capability_match`, `match_evidence`, `capability_gap`, `decision_approval` | 14 |
| `003_portfolio.sql` | `requirement_cluster`, `cluster_member`, `task`, `shared_task`, `unique_task`, `task_bid_case`, `task_requirement`, `task_skill`, `bid_portfolio`, `portfolio_version`, `portfolio_tender`, `portfolio_task`, `resource_snapshot`, `planned_allocation`, `task_execution`, `task_assignment` | 16 |
| `004_package.sql` | `bid_package`, `package_version`, `compliance_row`, `row_evidence`, `compliance_finding` | 5 |

**Cần chỉnh so với EER**

| Chỗ | Cách xử lý |
|---|---|
| `task` không có cột tên | Thêm `task_name` |
| `requirement` không có cột thuộc tính (`ram`, `iso_9001`...) | Dùng `constraint_type`, chốt danh sách mã với B |
| Mức dùng chung chưa có chỗ ghi rõ | Dùng `task_bid_case.applicability_status` |
| Bảng `task` ở `003` nhưng việc 1.6 cần sớm | Tạo nhóm bảng `task` trước, phần danh mục để file sau |
| `decision_approval` ở `004` nhưng cần từ giai đoạn 1 | Chuyển sang `002`; các cột FK còn lại thêm dần, cập nhật `CHECK` theo |
| `bid_case.lot_id` trỏ tới bảng chưa tạo | Giữ cột, chưa đặt FK |

## 5. Bộ test bắt buộc

| Nhóm | Trường hợp |
|---|---|
| Luật | 5 điều kiện ở giai đoạn 1; hết hạn đúng ngày nộp vẫn Đạt; ứng viên điểm cao nhưng sai thuộc tính không được Đạt |
| Dùng chung | Cùng ngưỡng, khác ngưỡng, khác đơn vị, minh chứng hết hạn với 1 gói, tiết kiệm ≤ 0, chỉ còn 1 gói |
| Danh mục | Tắt dùng chung: T1, T2, 60 giờ. Bật: 3 gói, 66,5 giờ. NV4 còn 23 giờ: T1, T2, 49,3 giờ, T3 thiếu 1 giờ kỹ thuật |
| Kiểm tra nghiệm | Đưa nghiệm sai (quá giờ, sai kỹ năng, thiếu việc) thì bị từ chối |
| Hồ sơ | T2 bị chặn, thay chứng chỉ, duyệt được; đổi minh chứng thì phải duyệt lại; Bid Manager không duyệt được |
| Trích xuất | Worker lỗi, quá hạn, câu gốc sai, chạy lại cùng job |
| Toàn luồng | Từ seed đến xuất XLSX, khởi động lại backend giữa chừng |

Các số giờ lấy từ [DEMO_FEATURES.md](../demo/DEMO_FEATURES.md) mục 3, là số giả định. Rule Engine mới phải cho cùng kết luận với `demo/engine/rules.py` trên bộ dữ liệu mẫu.

## 6. Phụ thuộc giữa ba người

| A cần | Từ | Chậm nhất | Nếu chưa có |
|---|---|---|---|
| Chốt 4 RPC chính | B | Tuần 1 | A đề xuất, B sửa |
| `OptimizePortfolio` | B | Tuần 2 | Worker giả, sau đó bọc `demo/engine/solver.py` |
| `MatchCapabilities`, `ClusterRequirements` | B | Tuần 3 | Cặp và nhóm có sẵn trong seed |
| `ExtractRequirements` | B | Cuối tuần 3 | Nhập tay hoặc nạp JSON |
| Dữ liệu mẫu đúng định dạng | C | Tuần 1 | Dùng `demo/data/` |

| A giao | Cho | Khi nào |
|---|---|---|
| OpenAPI và ví dụ | C | Tuần 1 |
| API thật từng giai đoạn | C | Cuối mỗi giai đoạn |
| Dữ liệu đầu vào mẫu cho từng RPC | B | Tuần 1 |

## 7. Nếu trễ

| Thời điểm | Dấu hiệu | Cắt |
|---|---|---|
| Cuối tuần 1 | Giai đoạn 0 chưa xong | Bỏ sửa kho năng lực, chỉ cho xem và thay minh chứng |
| Cuối tuần 2 | Chưa gọi được solver | Gom nhóm dùng seed, bỏ duyệt từng phân công |
| Cuối tuần 3 | BidWin chưa xong | Giai đoạn 4 rút còn nạp yêu cầu từ JSON |
| Giữa tuần 4 | Bất kỳ | Khóa code, chỉ sửa lỗi |

Không cắt Rule Engine, kiểm tra dùng chung, kiểm tra lại nghiệm và chặn lỗi `CRITICAL`.

## 8. Thứ tự PR

Mỗi PR một phần chạy được, merge thẳng vào `main`.

| # | Nhánh | Gồm |
|---:|---|---|
| 1 | `feat/be-foundation` | 0.1–0.4 |
| 2 | `feat/contracts` | 0.5–0.7, B và C cùng duyệt |
| 3 | `feat/be-rules` | 1.1, 1.3 |
| 4 | `feat/be-assessment` | 1.2, 1.4, 1.5 |
| 5 | `feat/be-tasks` | 1.6, 2.1 |
| 6 | `feat/be-portfolio` | 2.4, 2.5 |
| 7 | `feat/be-consolidation` | 2.2, 2.3 |
| 8 | `feat/be-assignment` | 2.6 |
| 9 | `feat/be-package` | 3.1–3.5 |
| 10 | `feat/be-extraction` | 4.1–4.5 |
