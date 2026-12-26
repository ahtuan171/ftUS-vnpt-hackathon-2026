# Software Requirements Specification (SRS)
## Hệ thống hỗ trợ và tối ưu hoạt động đấu thầu – BidScale AI

> **Phiên bản:** 0.4 — Cấu trúc theo chuẩn IEEE 830-1998  
> **Tagline:** Scale opportunities, not headcount.

---

## 1. Introduction (Giới thiệu)

### 1.1. Purpose (Mục đích)
Tài liệu Đặc tả Yêu cầu Phần mềm (SRS) này mô tả đầy đủ các yêu cầu chức năng, phi chức năng, giao diện bên ngoài và các ràng buộc đối với hệ thống **BidScale AI**. Tài liệu đóng vai trò là cơ sở thống nhất giữa Stakeholder, đội ngũ Phân tích nghiệp vụ (BA), Kiến trúc/Phát triển phần mềm (Dev) và Kiểm thử chất lượng (QA) trước khi bước vào giai đoạn thiết kế chi tiết và triển khai.

### 1.2. Scope (Phạm vi)
**BidScale AI** là ứng dụng web ưu tiên máy tính (desktop-first B2B SaaS) ứng dụng AI để hỗ trợ doanh nghiệp vừa và nhỏ (SMEs) cung cấp thiết bị CNTT, viễn thông và giải pháp tích hợp hệ thống tiếp cận nhiều cơ hội đấu thầu hơn, nâng cao chất lượng hồ sơ dự thầu mà không cần gia tăng tương ứng nhân sự.

* **Trong phạm vi (In Scope):**
  * Quản lý không gian làm việc doanh nghiệp, người dùng, phân quyền và kho năng lực/tài liệu minh chứng.
  * Tiếp nhận, phân tích hồ sơ mời thầu (HSMT), đánh giá mức độ đáp ứng và phát hiện khoảng trống năng lực (capability gap).
  * Phân tích liên gói thầu (cross-tender) để phát hiện công việc có thể dùng chung và tối ưu danh mục gói thầu theo nguồn lực.
  * Điều phối thực thi tác vụ giữa AI và nhân sự, chuẩn bị, kiểm tra tính tuân thủ, phê duyệt và xuất hồ sơ dự thầu (HSDT).
  * Ghi nhận kết quả đấu thầu, phân tích thắng/thua, tích lũy tri thức đã xác minh và báo cáo hiệu quả hoạt động.
* **Ngoài phạm vi MVP (Out of Scope – Initial MVP):**
  * Tổ chức đấu thầu thay cho bên mời thầu.
  * Tự động nộp thầu hoặc ký hợp đồng không có phê duyệt của người có thẩm quyền.
  * Quản lý thực hiện hợp đồng sau khi thắng thầu hoặc thay thế hệ thống ERP doanh nghiệp.
  * Tự động quyết định giá dự thầu hoặc cam kết/bảo đảm thắng thầu.

### 1.3. Definitions, Acronyms, and Abbreviations (Thuật ngữ & từ viết tắt)

| Thuật ngữ / Viết tắt | Giải thích |
|---|---|
| **HSMT** | Hồ sơ mời thầu — bộ tài liệu chính thức do bên mời thầu phát hành làm căn cứ dự thầu. |
| **HSDT** | Hồ sơ dự thầu — bộ tài liệu do doanh nghiệp chuẩn bị và nộp để đáp ứng HSMT. |
| **SME** | Small and Medium-sized Enterprise — doanh nghiệp vừa và nhỏ. |
| **SI** | System Integrator — đơn vị cung cấp giải pháp tích hợp hệ thống. |
| **RBAC** | Role-Based Access Control — kiểm soát truy cập dựa trên vai trò. |
| **MFA / 2FA** | Multi-Factor / Two-Factor Authentication — xác thực đa yếu tố / hai lớp. |
| **OCR** | Optical Character Recognition — nhận dạng ký tự quang học từ ảnh scan/PDF. |
| **RAG** | Retrieval-Augmented Generation — kỹ thuật sinh nội dung AI có truy xuất minh chứng từ kho tri thức. |
| **Shared Task** | Tác vụ dùng chung có thể thực hiện một lần và tái sử dụng hợp lệ cho nhiều gói thầu. |
| **Capability Gap** | Khoảng trống giữa yêu cầu gói thầu và năng lực/minh chứng/nguồn lực hiện có của doanh nghiệp. |
| **p95** | Phân vị thứ 95 — 95% số yêu cầu đạt thời gian phản hồi bằng hoặc thấp hơn ngưỡng quy định. |
| **RPO / RTO** | Recovery Point Objective (mức mất dữ liệu tối đa chấp nhận được) / Recovery Time Objective (thời gian khôi phục tối đa). |
| **F1 / Precision / Recall** | Các chỉ số đánh giá độ chính xác của mô hình trích xuất và truy xuất thông tin. |
| **FPR** | False Positive Rate — tỷ lệ xác nhận nhầm một yêu cầu không đáp ứng thành đáp ứng. |
| **SUS** | System Usability Scale — thang đo khả năng sử dụng hệ thống. |

### 1.4. References (Tài liệu tham khảo)
1. *BidScale_AI_Stakeholder_Requirement_Statement.md* — Tài liệu mô tả yêu cầu bài toán dưới góc nhìn của Stakeholder.
2. *IEEE Std 830-1998* — IEEE Recommended Practice for Software Requirements Specifications.
3. *OWASP ASVS v4.0 / Top 10* — Chuẩn tham chiếu bảo mật ứng dụng web.
4. *WCAG 2.2 Level AA* — Hướng dẫn khả năng tiếp cận giao diện web.
5. Tài liệu tích hợp dịch vụ API thuộc hệ sinh thái **VNPT AI** (SmartReader, SmartBot) trong phạm vi được cấp phép.

### 1.5. Overview (Tổng quan tài liệu)
Phần còn lại của tài liệu được tổ chức theo cấu trúc chuẩn IEEE 830:
* **Mục 2 (Overall Description):** Bối cảnh sản phẩm, nhóm chức năng cấp cao, đặc điểm người dùng, ràng buộc chung, giả định/phụ thuộc và phân kỳ phát triển.
* **Mục 3 (Specific Requirements):** Đặc tả giao diện bên ngoài, 64 yêu cầu chức năng (`FR-01` – `FR-64`), yêu cầu hiệu năng, yêu cầu dữ liệu logic, ràng buộc thiết kế và thuộc tính chất lượng hệ thống (`NFR-01` – `NFR-45` kèm ngưỡng đo định lượng).

---

## 2. Overall Description (Mô tả tổng quan)

### 2.1. Product Perspective (Góc nhìn sản phẩm)
**BidScale AI** là một hệ thống B2B SaaS đa doanh nghiệp (multi-tenant) độc lập, vận hành trên trình duyệt máy tính. Hệ thống đóng vai trò trung tâm điều phối giữa dữ liệu nội bộ của doanh nghiệp, nguồn cơ hội đấu thầu được phép truy cập và các dịch vụ xử lý AI bên ngoài.

```mermaid
flowchart TD
  M[Management / Approver] <--> S
  B[Bid Team] <--> S
  P[Specialists] <--> S
  subgraph S[BidScale AI System]
    O[Opportunity Management]
    C[Capability Assessment]
    X[Cross-tender Intelligence]
    R[Resource Optimization]
    T[Task Execution]
    Q[Bid Quality Control]
    K[Enterprise Knowledge Base]
    A[Business Analytics]
  end
  S <--> V[AI Services — VNPT AI / External]
  S <--> D[Tender Data Sources]
  S <--> E[External File Storage]
```

### 2.2. Product Functions (Chức năng chính cấp cao)
Hệ thống cung cấp 8 nhóm chức năng chính tạo thành vòng lặp tối ưu liên tục:
1. **Tài khoản, phân quyền & dữ liệu doanh nghiệp:** Quản lý workspace độc lập, phân quyền vai trò, lưu trữ/quản lý phiên bản tài liệu và kho năng lực doanh nghiệp.
2. **Tiếp nhận cơ hội & phân tích HSMT:** Nhập/đồng bộ cơ hội đấu thầu, bóc tách và xác minh yêu cầu, theo dõi sửa đổi HSMT.
3. **Đánh giá năng lực & quyết định tham gia:** Đối chiếu yêu cầu với năng lực, xác định khoảng trống (gap), đề xuất giải pháp và hỗ trợ quyết định Bid/No-bid.
4. **Tác vụ, nguồn lực & tối ưu liên gói thầu:** Phân rã công việc, ước tính giờ công, phát hiện công việc dùng chung (cross-tender) và tối ưu danh mục gói thầu theo nguồn lực.
5. **Thực thi, chuẩn bị & kiểm duyệt hồ sơ:** Tự động hóa/điều phối tác vụ giữa AI và người, biên tập hồ sơ, kiểm tra tuân thủ, phê duyệt cuối và xuất tài liệu.
6. **Kết quả đấu thầu, tri thức & báo cáo:** Ghi nhận kết quả thắng/thua, làm giàu kho tri thức đã xác minh và tổng hợp chỉ số hiệu quả.
7. **Vận hành hệ thống, cộng tác & tích hợp:** Thông báo, bình luận nội bộ, giải thích/ghi đè kết quả AI, quản lý lỗi, nhật ký kiểm toán và giám sát tích hợp.
8. **Tính năng mở rộng giai đoạn sau:** Nộp thầu điện tử tự động qua API hợp lệ và dự đoán xác suất thắng khi đủ dữ liệu lịch sử.

### 2.3. User Characteristics (Đặc điểm người dùng)

| Mã | Vai trò (Actor) | Đặc điểm & Trách nhiệm chính |
|---|---|---|
| **A01** | Organization Admin | Quản trị không gian làm việc doanh nghiệp, thành viên, vai trò và quyền hạn. |
| **A02** | Bid Manager | Đánh giá cơ hội, cấu hình nguồn lực, lựa chọn danh mục tối ưu và điều phối tiến độ hồ sơ. |
| **A03** | Bid Executive | Tải tài liệu, rà soát yêu cầu HSMT, thực hiện tác vụ chuẩn bị hồ sơ và xuất tài liệu. |
| **A04** | Presales Engineer | Đánh giá yêu cầu kỹ thuật, xác minh cấu hình sản phẩm và xây dựng phương án kỹ thuật. |
| **A05** | Finance Executive | Xác minh năng lực tài chính, tính chi phí dự thầu, giá đề xuất và biên lợi nhuận. |
| **A06** | Management / Approver | Phê duyệt quyết định tham gia (Bid/No-bid), danh mục gói thầu và hồ sơ dự thầu cuối cùng. |
| **A07** | External AI Services | Hệ thống phụ cung cấp khả năng OCR, hiểu ngôn ngữ tự nhiên và tạo sinh văn bản qua API. |
| **A08** | External Tender Data Provider | Hệ thống phụ cung cấp thông tin gói thầu từ các nguồn được phép truy cập. |

### 2.4. Constraints (Ràng buộc chung)
* Hệ thống phải hoạt động dưới dạng ứng dụng web ưu tiên màn hình máy tính (desktop-first).
* Phải tuân thủ cơ chế cách ly dữ liệu tuyệt đối giữa các doanh nghiệp (multi-tenant isolation).
* Mọi quyết định quan trọng (tham gia đấu thầu, xác nhận năng lực, giá dự thầu, cam kết thương mại và nộp hồ sơ cuối cùng) phải do người có thẩm quyền thực hiện.
* Ưu tiên khai thác công nghệ thuộc hệ sinh thái **VNPT AI** (SmartReader, SmartBot) trong phạm vi API và hạn mức thực tế được cung cấp.
* Chỉ xử lý và truyền tải các dữ liệu mà doanh nghiệp có quyền sử dụng hợp pháp và tuân thủ quy định bảo vệ dữ liệu cá nhân hiện hành tại Việt Nam.

### 2.5. Assumptions and Dependencies (Giả định & Phụ thuộc)

| ID | Giả định / Phụ thuộc | Phạm vi ảnh hưởng |
|---|---|---|
| **AS-01** | Giai đoạn đầu tập trung vào SME cung cấp thiết bị CNTT, viễn thông và tích hợp hệ thống. | Phạm vi sản phẩm |
| **AS-02** | Triển khai dưới dạng desktop-first web application với độ phân giải tối thiểu `1280 × 720`. | NFR-01, NFR-02 |
| **AS-03** | Hệ thống đa doanh nghiệp (multi-tenant); mỗi doanh nghiệp sở hữu một workspace độc lập. | FR-02, NFR-18 |
| **AS-04** | Một nhân sự có thể đảm nhiệm nhiều vai trò; quyền phê duyệt được phân bổ riêng. | FR-03 |
| **AS-05** | MVP cho phép tải lên hoặc nhập tay HSMT; không phụ thuộc API trực tiếp từ cổng mạng đấu thầu quốc gia. | FR-09, FR-10, FR-11 |
| **AS-06** | Tài liệu đầu vào chủ yếu ở định dạng PDF, DOCX, XLSX, JPG, PNG bằng tiếng Việt hoặc tiếng Anh. | FR-04, NFR-03, NFR-38 |
| **AS-07** | Tài liệu nội bộ của doanh nghiệp có thể thiếu, trùng lặp, mâu thuẫn hoặc hết hiệu lực. | FR-05–08 |
| **AS-08** | Năng lực doanh nghiệp được trích xuất/khai báo từ tài liệu cung cấp và phải do người có thẩm quyền xác minh. | FR-05, FR-08 |
| **AS-09** | Nguồn lực chuẩn bị hồ sơ được đo chủ yếu bằng giờ công (`human-hours`) theo từng người, kỹ năng và thời gian; MVP ước tính qua task template và cho phép chỉnh sửa. | FR-23–25, FR-37 |
| **AS-10** | Mục tiêu tối ưu mặc định là tối đa hóa số gói thầu khả thi; chỉ chuyển sang tối đa hóa giá trị kinh tế khi có đủ dữ liệu tài chính và xác suất giả định. | FR-32, FR-33 |
| **AS-11** | Năng lực chuẩn bị hồ sơ và năng lực thực hiện hợp đồng được đánh giá độc lập. | FR-26 |
| **AS-12** | Hệ thống tích lũy tri thức đã xác minh thông qua RAG; không yêu cầu huấn luyện lại mô hình AI sau mỗi gói thầu. | FR-51 |
| **AS-13** | Phụ thuộc vào tính sẵn sàng, quota và chất lượng thực tế của API dịch vụ AI bên ngoài (VNPT AI). | FR-57, FR-60–61, NFR-27 |
| **AS-14** | Quy mô kiểm thử MVP gồm 5–10 HSMT, 1 bộ hồ sơ năng lực, 1 đội dự thầu giả lập; quy mô pilot mục tiêu 20 người dùng đồng thời. | NFR-04–16 |

### 2.6. Apportioning of Requirements (Phân kỳ yêu cầu)
Các yêu cầu chức năng được gắn nhãn ưu tiên theo mô hình MoSCoW:
* **Must (`M` — MVP Core):** Bắt buộc phải hoàn thiện để chứng minh giá trị cốt lõi của hệ thống và phục vụ nghiệm thu MVP.
* **Should (`S` — Commercial):** Cần thiết để hoàn thiện sản phẩm thương mại sau giai đoạn MVP.
* **Could (`C` — Future):** Tính năng mở rộng khi đủ điều kiện dữ liệu, pháp lý và tích hợp API bên ngoài.

---

## 3. Specific Requirements (Yêu cầu cụ thể)

### 3.1. External Interface Requirements (Yêu cầu giao diện ngoài)

* **User Interfaces (UI):**
  * Giao diện web tương thích trình duyệt desktop (Chrome, Edge), hỗ trợ xem song song nhiều tài liệu, bảng đối chiếu yêu cầu (compliance matrix), dashboard nguồn lực/danh mục và hàng đợi kiểm duyệt.
  * Không chỉ dùng màu sắc để biểu thị trạng thái; mọi nhãn trạng thái đều phải có văn bản/biểu tượng đi kèm.
* **Software & External API Interfaces:**
  * **AI Service Interface (`A07`):** Giao tiếp REST/HTTPS với VNPT SmartReader, VNPT SmartBot (hoặc dịch vụ AI thay thế qua lớp adapter) để thực hiện OCR, trích xuất cấu trúc, embedding và soạn thảo bản nháp.
  * **Tender Data Interface (`A08`):** Giao tiếp nhập liệu tệp (PDF/DOCX/XLSX/ảnh) hoặc đồng bộ qua API được cấp phép từ nguồn dữ liệu cơ hội đấu thầu.
  * **Object Storage Interface:** Kết nối lưu trữ tệp tin mã hóa phục vụ hồ sơ doanh nghiệp, HSMT và bản xuất HSDT.
* **Communications Interfaces:**
  * Mọi trao đổi dữ liệu giữa trình duyệt, backend và dịch vụ bên ngoài phải sử dụng giao thức **HTTPS (TLS 1.2+)**.
  * Hỗ trợ xuất tệp chuẩn `XLSX`, `CSV` (mã hóa UTF-8 BOM cho tiếng Việt), `DOCX` và `PDF`.

### 3.2. Functional Requirements (Yêu cầu chức năng)

Bộ yêu cầu gồm **64 Functional Requirements (`FR-01` – `FR-64`)** được tổ chức theo 8 nhóm domain. Trong cột `Hành vi hệ thống`, chủ ngữ *"Hệ thống phải"* được hiểu ngầm ở đầu mỗi dòng.

#### 3.2.1. Tài khoản, phân quyền & dữ liệu doanh nghiệp (`FR-01` – `FR-08`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-01 | Account Authentication & Login Control | Cho phép đăng nhập, đăng xuất, khôi phục truy cập và kích hoạt tài khoản được mời (riêng chủ workspace được tạo tổ chức mới); chặn người chưa xác thực, tài khoản chưa kích hoạt hoặc đã bị vô hiệu hóa và thu hồi phiên khi bị khóa. | M |
| FR-02 | Organization Management | Cho phép A01 tạo và quản lý workspace độc lập (thông tin tổ chức, cấu hình, dữ liệu riêng). | M |
| FR-03 | Role-based Access & Permission Management | Cho phép A01 mời, thêm, chỉnh sửa, vô hiệu hóa thành viên và phân quyền xem, tạo, sửa, xóa, phê duyệt, xuất dữ liệu theo vai trò/phạm vi; chỉ mở giao diện và dữ liệu thuộc đúng workspace và vai trò của người dùng sau khi đăng nhập (hỗ trợ người kiêm nhiều vai trò). | M |
| FR-04 | Document Upload & Import | Cho phép tải lên một hoặc nhiều tài liệu, kiểm tra định dạng/dung lượng và ghi nhận kết quả từng tệp. | M |
| FR-05 | Document Extraction & Verification | Trích xuất văn bản, bảng biểu, thông số, metadata từ tài liệu (đánh dấu trường không đọc được); với thông tin năng lực doanh nghiệp, liên kết với minh chứng gốc và cho phép người được ủy quyền xác minh, chỉnh sửa hoặc từ chối kết quả AI. | M |
| FR-06 | Document Management | Cho phép phân loại, tìm kiếm, xem trước, tải xuống, cập nhật và lưu trữ tài liệu theo quyền. | M |
| FR-07 | Document Version & Validity Management | Lưu phiên bản, ngày cập nhật, thời hạn hiệu lực và đánh dấu tài liệu hết hạn hoặc thu hồi. | M |
| FR-08 | Company Capability Management | Quản lý sản phẩm, thông số kỹ thuật, chứng chỉ, kinh nghiệm, hợp đồng tương tự, nhân sự và năng lực. | M |

#### 3.2.2. Tiếp nhận cơ hội & phân tích HSMT (`FR-09` – `FR-14`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-09 | Tender Creation | Tạo cơ hội bằng nhập tay hoặc tải HSMT, lưu tên gói, bên mời thầu, deadline và thông tin sẵn có. | M |
| FR-10 | Tender Search & Management | Quản lý danh sách cơ hội; tìm kiếm, lọc theo lĩnh vực, giá trị, deadline, trạng thái và độ phù hợp. | M |
| FR-11 | External Opportunity Discovery | Đồng bộ cơ hội từ nguồn cấp phép (A08), nhận diện trùng lặp và cập nhật thay đổi. | S |
| FR-12 | Opportunity Recommendation | Đề xuất cơ hội phù hợp dựa trên năng lực/tiêu chí đã khai báo kèm lý do và điều kiện cần kiểm tra. | S |
| FR-13 | Tender Requirement Extraction & Verification | Phân rã HSMT thành các yêu cầu độc lập (loại, điều kiện, thông số, đơn vị, thời hạn, nguồn) và cho phép người dùng xem, bổ sung, chỉnh sửa, xác nhận yêu cầu (bao gồm yêu cầu bắt buộc và yêu cầu cần làm rõ). | M |
| FR-14 | Tender Amendment Handling | Ghi nhận phiên bản HSMT mới, xác định thay đổi và đánh dấu kết quả, tác vụ, tài liệu, phê duyệt bị ảnh hưởng. | M |

#### 3.2.3. Đánh giá năng lực & quyết định tham gia (`FR-15` – `FR-21`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-15 | Capability Matching | Đối chiếu từng yêu cầu gói thầu với năng lực hiện có để truy xuất sản phẩm, nhân sự, chứng chỉ và kinh nghiệm. | M |
| FR-16 | Requirement Validation | Kiểm tra điều kiện định lượng, hiệu lực minh chứng, phạm vi áp dụng và bộ quy tắc đã cấu hình. | M |
| FR-17 | Qualification Status | Phân loại từng yêu cầu thành `Verified Met`, `Partially Met`, `Not Met`, `Unverified` hoặc `Not Applicable` kèm căn cứ. | M |
| FR-18 | Capability Gap Detection & Resolution | Phát hiện, phân biệt `Evidence Gap`, `Capability Gap`, `Resource Gap` hoặc chưa đủ thông tin, đồng thời đề xuất phương án xử lý hợp lệ từ minh chứng sẵn có, sản phẩm thay thế hoặc nguồn lực bổ sung. | M |
| FR-19 | Gap Resolution Evaluation | Cho phép đánh giá chi phí, thời gian, điều kiện và nguồn lực của từng phương án xử lý gap. | S |
| FR-20 | Bid/No-bid Recommendation | Đề xuất `Bid`, `Conditional Bid` hoặc `No-bid` dựa trên đánh giá năng lực và ràng buộc kèm nguyên nhân. | M |
| FR-21 | Qualification Approval | Cho phép A06 xác nhận quyết định tham gia gói thầu và chặn chuyển `Qualified` khi chưa đủ điều kiện. | M |

#### 3.2.4. Tác vụ, nguồn lực & tối ưu liên gói thầu (`FR-22` – `FR-34`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-22 | Task Generation | Chuyển yêu cầu và công việc cần thiết thành danh sách tác vụ gắn với gói thầu và expected output. | M |
| FR-23 | Effort Estimation | Ước tính giờ công, chuyên môn, thời hạn và độ phức tạp từng tác vụ; cho phép người dùng chỉnh sửa. | M |
| FR-24 | Resource Configuration | Cho phép A02 khai báo nhân sự, kỹ năng, lịch làm việc, giờ công đấu thầu và cam kết hiện tại. | M |
| FR-25 | Resource Availability Calculation | Tính giờ công khả dụng còn lại theo người/kỹ năng/thời gian; phát hiện quá tải hoặc trùng lịch. | M |
| FR-26 | Contract Delivery Feasibility | Cho phép khai báo và kiểm tra giới hạn cung ứng, nhân sự thực hiện, tài chính và nghĩa vụ hợp đồng. | S |
| FR-27 | Cross-tender Analysis | Phân tích đồng thời yêu cầu và tác vụ nhiều gói thầu để tìm công việc có thể xử lý chung. | M |
| FR-28 | Requirement & Task Clustering | Gom nhóm yêu cầu/tác vụ tương đồng về nội dung, mục tiêu hoặc output kèm danh sách thành viên và lý do. | M |
| FR-29 | Reusability Validation | Kiểm tra điều kiện kỹ thuật, hiệu lực, phạm vi và yêu cầu riêng để phân loại `Fully Reusable`, `Partially Reusable`, `Unique`. | M |
| FR-30 | Shared Task Management | Tạo shared task đại diện công việc dùng chung, liên kết nhiều gói thầu và giữ riêng phần việc đặc thù. | M |
| FR-31 | Workload & Synergy Calculation | Tính tổng khối lượng công việc từng gói và danh mục (shared, unique, review effort và lợi ích dùng chung). | M |
| FR-32 | Portfolio Optimization | Đề xuất danh mục khả thi nhằm tối đa hóa số gói hoặc giá trị kinh tế trong các ràng buộc đã khai báo. | M |
| FR-33 | Portfolio Simulation | Cho phép thay đổi capacity, danh sách gói, priority, effort và giả định tài chính để so sánh phương án. | M |
| FR-34 | Portfolio Approval | Hiển thị gói được chọn/loại, lý do, workload dự kiến; cho phép A02/A06 điều chỉnh và phê duyệt. | M |

#### 3.2.5. Thực thi, chuẩn bị & kiểm duyệt hồ sơ (`FR-35` – `FR-48`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-35 | AI Task Execution | Tự động tạo output cho các tác vụ được phép tự động hóa khi đủ dữ liệu và quy tắc xử lý. | M |
| FR-36 | Human Task Routing | Chuyển tác vụ cần điều chỉnh, thiếu dữ liệu hoặc rủi ro cao tới nhân sự phù hợp kèm context và expected output. | M |
| FR-37 | Task & Time Tracking | Cho phép phân công, cập nhật trạng thái, tiến độ, deadline, giờ công ước tính và giờ công thực tế mức độ ưu tiên và điều chỉnh/bàn giao phân công. | M |
| FR-38 | Shared Output Synchronization | Đồng bộ kết quả shared task đã xác minh tới các hồ sơ liên quan và kích hoạt kiểm tra riêng từng gói. | S |
| FR-39 | Knowledge Retrieval & Reuse | Tìm kiếm và đề xuất nội dung, minh chứng hoặc phương án kỹ thuật đã xác minh từ kho tri thức. | S |
| FR-40 | Bid Checklist Generation | Tạo checklist tài liệu, yêu cầu và công việc cần hoàn thành cho từng hồ sơ dự thầu. | M |
| FR-41 | Bid Content Preparation | Hỗ trợ soạn bảng đáp ứng kỹ thuật, bản nháp phương án và hồ sơ năng lực từ minh chứng hợp lệ. | M |
| FR-42 | Bid Document Assembly | Tổng hợp nội dung riêng và nội dung tái sử dụng thành bộ tài liệu từng gói, giữ đúng phiên bản và nguồn. | S |
| FR-43 | Bid Content Editing | Cho phép người có quyền chỉnh sửa nội dung AI tạo, lưu lịch sử sửa và đánh dấu phần cần kiểm tra lại. | M |
| FR-44 | Financial Evaluation | Tính chi phí dự thầu, giá vốn, giá đề xuất, lợi nhuận kỳ vọng và kịch bản thương mại từ dữ liệu nhập. | S |
| FR-45 | Bid Compliance & Consistency Checking | Kiểm tra hồ sơ theo HSMT để phát hiện thiếu minh chứng, sai thông số, tài liệu hết hạn và mâu thuẫn. | M |
| FR-46 | Review & Final Approval | Cho phép A06 phê duyệt, từ chối hoặc yêu cầu chỉnh sửa; chặn trạng thái `Ready for Submission` nếu chưa đạt điều kiện. | M |
| FR-47 | Document Export | Xuất checklist, compliance matrix và tài liệu được hỗ trợ ra định dạng `XLSX`, `CSV`, `DOCX` hoặc `PDF`. | M |
| FR-48 | Submission & Clarification Tracking | Ghi nhận thời điểm nộp, phiên bản hồ sơ, trạng thái và các yêu cầu làm rõ từ bên mời thầu. | S |

#### 3.2.6. Kết quả đấu thầu, tri thức & báo cáo (`FR-49` – `FR-53`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-49 | Bid Outcome Recording | Ghi nhận kết quả `Won`, `Lost`, `Disqualified`, `Withdrawn`, `Cancelled` hoặc `Pending` kèm tài liệu kết quả. | M |
| FR-50 | Win–Loss Analysis | Phân tích nguyên nhân thắng/thua dựa trên dữ liệu được phép sử dụng và gắn nhãn mức độ xác thực. | S |
| FR-51 | Continuous Knowledge Enrichment | Lưu phương án, minh chứng và bài học đã xác minh kèm điều kiện áp dụng vào kho tri thức. | S |
| FR-52 | Knowledge Invalidation | Phát hiện tri thức hết hạn, bị thay thế hoặc thu hồi; ngừng tái sử dụng tự động và cảnh báo hồ sơ phụ thuộc. | S |
| FR-53 | Business Analytics | Tổng hợp bidding funnel, nguồn lực, giờ công, giờ tiết kiệm, tỷ lệ tái sử dụng, kết quả và chi phí dự thầu. | M |

#### 3.2.7. Vận hành hệ thống, cộng tác & tích hợp (`FR-54` – `FR-61`, `FR-64`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-54 | System Notifications | Gửi thông báo về deadline, lỗi nghiêm trọng, thay đổi ảnh hưởng hồ sơ và yêu cầu phê duyệt. | S |
| FR-55 | Internal Collaboration | Hỗ trợ trao đổi, bình luận nội bộ trực tiếp trên các đối tượng hồ sơ, yêu cầu và tác vụ liên quan. | S |
| FR-56 | AI Explainability & Override | Hiển thị lý do, nguồn và mức xác minh của kết quả AI; cho phép điều chỉnh kèm lý do và minh chứng. | M |
| FR-57 | Processing & Exception Management | Theo dõi trạng thái tác vụ, báo lỗi, cho phép retry hoặc chuyển sang thao tác thủ công mà không mất dữ liệu. | M |
| FR-58 | Audit Logging | Ghi nhận lịch sử thay đổi gồm người thực hiện, thời điểm, hành động và phiên bản liên quan. | M |
| FR-59 | Data Lifecycle Management | Quản lý vòng đời dữ liệu; hỗ trợ lưu trữ (archive) và xóa theo chính sách. | S |
| FR-60 | AI & Integration Configuration | Cấu hình kết nối tới các dịch vụ AI và nguồn dữ liệu ngoài đã được cấp quyền. | S |
| FR-61 | Integration Monitoring | Theo dõi trạng thái tích hợp, lỗi, quota và chi phí sử dụng API. | S |
| FR-64 | Tender AI Advisor | Trả lời câu hỏi về gói thầu có nhớ hội thoại và tự đưa lời khuyên theo từng bước, dựa trên thông tin đã trích xuất từ HSMT và kết quả của Rule Engine; mỗi lời khuyên kèm nguồn; người dùng nhận làm hoặc bỏ qua; không tự thay đổi kết luận đáp ứng hay phê duyệt. | S |

#### 3.2.8. Tính năng mở rộng giai đoạn sau (`FR-62` – `FR-63`)

| ID | Tên FR | Hành vi hệ thống | P |
|---|---|---|:---:|
| FR-62 | Automated Electronic Submission | Hỗ trợ nộp hồ sơ điện tử qua API hợp lệ, được ủy quyền sau khi chốt phiên bản và phê duyệt cuối. | C |
| FR-63 | Win Probability Prediction | Ước tính xác suất thắng kèm độ bất định khi có đủ dữ liệu lịch sử và mô hình đã kiểm định. | C |

### 3.3. Performance Requirements (Yêu cầu hiệu năng — `NFR-04` – `NFR-10`)

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-04 | Response time | Các màn hình nghiệp vụ thông thường phản hồi nhanh. | Thời gian tải trang (LCP / full interactive) **≤ 3,0 giây tại p95** dưới tải 20 active users trên kết nối broadband chuẩn (≥ 20 Mbps). |
| NFR-05 | API performance | Các API CRUD thông thường (không gồm tác vụ AI dài) có độ trễ thấp. | Response time **≤ 500 ms tại p50** và **≤ 1,0 giây tại p95** dưới tải 20 req/s. |
| NFR-06 | Search performance | Truy xuất tài liệu và tri thức nhanh trong workflow. | Keyword và semantic search **≤ 3,0 giây tại p95** trên tập dữ liệu pilot tối thiểu **1.000 tài liệu / 50.000 chunks**. |
| NFR-07 | Processing capacity | Xử lý hồ sơ dung lượng lớn đặc trưng trong đấu thầu. | Tiếp nhận tệp tối đa **50 MB/tệp**; xử lý PDF bản text 50 trang **≤ 2 phút tại p95**; PDF scan (OCR) 50 trang **≤ 5 phút tại p95**. |
| NFR-08 | Batch processing | Phân tích nhiều HSMT đồng thời mà không trộn lẫn dữ liệu. | Xử lý batch **≥ 10 HSMT** cùng lúc; thời gian hoàn thành **≤ 15 phút** cho batch 10 PDF 50 trang; **100%** bản ghi kết quả gắn đúng `tender_id`. |
| NFR-09 | Optimization performance | Trả về danh mục gói thầu tối ưu kịp thời cho mô phỏng tương tác. | Thời gian giải của solver **≤ 8 giây**, tổng thời gian từ API **≤ 12 giây**, với **20 gói thầu**, **100 tác vụ**, 5 nhân sự, 20 ngày làm việc và đầy đủ ràng buộc; nếu quá hạn trả về nghiệm tốt nhất kèm trạng thái `FEASIBLE` (chưa chứng minh tối ưu). |
| NFR-10 | Concurrency | Hỗ trợ nhiều thành viên cùng thao tác không gây sai lệch dữ liệu. | Chịu tải **20 người dùng hoạt động đồng thời** liên tục trong 30 phút với tỷ lệ lỗi HTTP 5xx **≤ 0,5%**, **0** bản ghi mất mát và **0** phân bổ trùng giờ công. |

### 3.4. Logical Database Requirements (Yêu cầu cơ sở dữ liệu logic)
* **Phân vùng & cô lập dữ liệu:** Mọi thực thể nghiệp vụ (tài liệu, năng lực, HSMT, yêu cầu, tác vụ, tri thức, audit log) phải mang định danh tổ chức (`tenant_id` / `workspace_id`) để đảm bảo tách biệt hoàn toàn giữa các doanh nghiệp.
* **Quản lý phiên bản & truy vết:** Hệ thống phải lưu lịch sử phiên bản đối với tài liệu, HSMT, nội dung hồ sơ dự thầu và tri thức xác minh; mọi bản ghi `Verified` phải giữ liên kết khóa ngoại tới tài liệu nguồn và phiên bản tương ứng.
* **Tính toàn vẹn & giao dịch đồng thời:** Cập nhật phân bổ nguồn lực, thay đổi trạng thái phê duyệt và chạy lại job trích xuất phải bảo đảm tính nguyên tử (ACID) và kiểm soát xung đột ghi (optimistic/pessimistic locking).
* **Nhật ký kiểm toán bất biến:** Bảng Audit Log vận hành theo cơ chế chỉ ghi thêm (*append-only*), không cho phép chỉnh sửa hoặc xóa từ giao diện người dùng thông thường.
* **Chính sách lưu giữ & xóa dữ liệu:** Hỗ trợ đánh dấu lưu trữ (archive), xóa mềm và xóa cứng vĩnh viễn khi hết hạn lưu giữ hoặc theo yêu cầu của doanh nghiệp.

### 3.5. Design Constraints (Ràng buộc thiết kế)

* **Ràng buộc bắt buộc từ định hướng đề bài / phạm vi:**
  * **DC-01:** Ưu tiên tích hợp dịch vụ **VNPT SmartReader** cho bài toán OCR và trích xuất tài liệu.
  * **DC-02:** Ưu tiên tích hợp dịch vụ **VNPT SmartBot** cho hiểu ngôn ngữ tự nhiên, trích xuất cấu trúc và tạo bản nháp trong phạm vi API được cung cấp. Nếu SmartBot không hỗ trợ đầu ra có cấu trúc, dùng LLM thay thế qua lớp adapter.
  * **DC-12:** Không yêu cầu huấn luyện mô hình nền tảng tùy chỉnh (custom model training) trong phạm vi MVP.
* **Định hướng công nghệ & kiến trúc đề xuất *(có thể điều chỉnh ở tài liệu thiết kế kiến trúc)*:**
  * **DC-03 – DC-08:** Embedding đa ngữ (vd. BGE-M3), gom cụm ngữ nghĩa (Cosine Similarity / Scikit-learn), Rule Engine xác định (Node.js/TypeScript, nơi duy nhất kết luận trạng thái đáp ứng), bộ giải tối ưu (OR-Tools CP-SAT), cơ sở dữ liệu quan hệ kết hợp tìm kiếm vector (PostgreSQL + pgvector) và kiến trúc RAG.
  * **DC-09 – DC-11, DC-13 – DC-14:** Frontend (React/TypeScript/Tailwind CSS), Backend nghiệp vụ (Node.js/TypeScript) kết hợp worker AI/tối ưu (Python) qua gRPC (chi tiết tại SDD mục 2), kiến trúc Modular Monolith cho MVP, hàng đợi xử lý nền (background worker) cho tác vụ AI dài và lớp adapter tách biệt nhà cung cấp AI.

### 3.6. Software System Attributes (Thuộc tính chất lượng hệ thống — 38 NFR)

#### 3.6.1. Tương thích, khả năng sử dụng & bản địa hóa (`NFR-01`–`03`, `37`–`38`, `45`)

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-01 | Compatibility | Tương thích với các trình duyệt desktop phổ biến. | **100%** core workflow hoạt động không lỗi trên **2 phiên bản chính gần nhất** của Chrome và Edge. |
| NFR-02 | Usability | Giao diện ưu tiên thao tác trên máy tính khi đọc nhiều tài liệu. | Hiển thị đầy đủ chức năng tại độ phân giải tối thiểu **1280 × 720** (không cắt nút/tràn khung ngang); người dùng pilot hoàn thành luồng cốt lõi đạt tỷ lệ **≥ 90%** hoặc điểm **SUS ≥ 70**. |
| NFR-03 | File compatibility | Hỗ trợ các định dạng tệp phổ biến trong đấu thầu. | Xử lý thành công **100%** tệp chuẩn `PDF` (text & scan), `DOCX`, `XLSX`, `JPG`, `PNG`; tệp `.zip/.rar`, `.doc/.xls` cũ hoặc PDF có mật khẩu được nhận diện và từ chối/yêu cầu giải nén với thông báo rõ ràng. |
| NFR-37 | Accessibility | Giao diện không truyền tải trạng thái chỉ bằng màu sắc. | **100%** nhãn trạng thái có văn bản/icon đi kèm; độ tương phản văn bản tối thiểu **4,5:1** và điều hướng được bằng bàn phím cho tác vụ chính (hướng tới **WCAG 2.2 AA**). |
| NFR-38 | Localization | Hỗ trợ Unicode tiếng Việt và tiếng Anh chuẩn nghiệp vụ Việt Nam. | **0** lỗi font tiếng Việt; thống nhất múi giờ **UTC+7** cho mọi deadline và quy ước rõ dấu phân cách hàng nghìn (`.`) / thập phân (`,`) cho tiền tệ `VNĐ` và thông số kỹ thuật. |
| NFR-45 | Interoperability | Trao đổi dữ liệu chuẩn hóa qua tệp tin và API. | **100%** tệp xuất (`XLSX`, `CSV` chuẩn **UTF-8 BOM**, `DOCX`, `PDF`) mở đúng cấu trúc/tiếng Việt trên Excel & Word; **100%** API endpoint có tài liệu schema chuẩn OpenAPI 3.0. |

#### 3.6.2. Độ chính xác AI & tính đúng đắn tối ưu (`NFR-11`–`16`, `41`, `43`)

> Các ngưỡng dưới đây là **mục tiêu**. MVP báo cáo số mẫu, tử số/mẫu số và khoảng tin cậy 95%; không tuyên bố đạt ngưỡng khi cỡ mẫu chưa đủ. Ví dụ: 0 lỗi trên 100 mẫu chỉ cho cận trên 95% khoảng 3%; để chứng minh FPR ≤ 1% cần khoảng 300 mẫu không lỗi.

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-11 | Extraction accuracy | Trích xuất chính xác yêu cầu từ HSMT có đối chứng. | **Precision ≥ 95%** và **F1-score ≥ 90%** theo quy tắc semantic-clause matching trên tập ground truth tối thiểu **300 requirement** (tách riêng báo cáo cho PDF text và ảnh scan/bảng biểu). |
| NFR-12 | Mandatory requirement recall | Hạn chế tối đa bỏ sót điều kiện bắt buộc. | **Recall ≥ 98%** trên tập tối thiểu **100 yêu cầu bắt buộc** được chuyên gia gán nhãn. |
| NFR-13 | Matching accuracy | Xác nhận đúng các yêu cầu đáp ứng mà không đẩy quá nhiều sang thủ công. | **Precision ≥ 95%** và **Recall ≥ 85%** đối với nhãn `Met` do AI đề xuất; tỷ lệ yêu cầu có đủ dữ liệu nguồn nhưng bị đẩy về `Unverified` **≤ 15%**. |
| NFR-14 | Reusability accuracy | Đề xuất tái sử dụng chính xác về nghiệp vụ, không chỉ giống câu chữ. | **Precision ≥ 95%** (≥ 95% đề xuất được chuyên gia duyệt đúng) và **Recall ≥ 80%** trên tập cặp yêu cầu có thể dùng chung đã gán nhãn. |
| NFR-15 | Evidence retrieval accuracy | Truy xuất đúng tài liệu minh chứng liên quan trong top đầu. | **Recall@5 ≥ 90%** trên tập kiểm thử có minh chứng chuẩn xác định sẵn. |
| NFR-16 | False compliance control | Chặn xác nhận sai yêu cầu thực sự không đáp ứng. | **FPR ≤ 1%** trên tập tối thiểu **100 yêu cầu `Not Met`** đã gán nhãn; **0** lỗi mức `Critical` trong bộ nghiệm thu MVP. |
| NFR-41 | Optimization correctness | Danh mục khả thi luôn tuân thủ mọi ràng buộc cứng đã khai báo. | **100%** nghiệm được gắn nhãn `Feasible` vượt qua bộ kiểm tra ràng buộc độc lập (*independent constraint checker*) với **0** vi phạm. |
| NFR-43 | AI robustness | An toàn khi gặp tài liệu mờ, thiếu thông tin hoặc mâu thuẫn. | **100%** kịch bản kiểm thử thiếu dữ liệu/mâu thuẫn/OCR kém được đánh dấu `Unverified` hoặc đẩy sang `Human Review`, **0** trường hợp tự suy đoán giá trị. |

#### 3.6.3. Minh bạch, truy vết & kiểm soát chất lượng AI (`NFR-17`, `35`–`36`, `42`, `44`)

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-17 | Traceability | Mọi kết luận đáp ứng truy vết được tới nguồn minh chứng gốc. | **100%** kết luận `Verified Met` liên kết tới tối thiểu 1 tài liệu nguồn (kèm số trang/vị trí/phiên bản) hoặc xác nhận của người có thẩm quyền. |
| NFR-35 | Explainability | Các đề xuất ảnh hưởng quyết định đều hiển thị căn cứ rõ ràng. | **100%** kết quả matching, gợi ý dùng chung và lựa chọn danh mục hiển thị lý do, nguồn tham chiếu và mức xác minh. |
| NFR-36 | Reproducibility | Lưu vết đầy đủ cấu hình tạo ra kết quả AI (*audit reproducibility*). | **100%** lần chạy AI/solver lưu đủ: phiên bản dữ liệu đầu vào, tên/version mô hình, phiên bản prompt, tập rule và cấu hình solver. |
| NFR-42 | Auditability | Truy vết được mọi thao tác nghiệp vụ nhạy cảm. | **100%** hành động tạo/sửa/xóa/duyệt/xuất/đổi quyền ghi log bất biến (*append-only*) chứa `actor_id`, `timestamp` (UTC+7), `action`, `entity_id` và `version`. |
| NFR-44 | Quality regression control | Ngăn suy giảm chất lượng khi thay đổi model, prompt hoặc rule. | Chạy tự động bộ regression test trước mỗi lần triển khai; chặn phát hành nếu chỉ số `NFR-11/12/16` giảm quá **2%** và hỗ trợ rollback cấu hình trong **≤ 15 phút**. |

#### 3.6.4. Bảo mật, quyền riêng tư & quản trị dữ liệu (`NFR-18`–`25`)

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-18 | Tenant isolation | Cách ly tuyệt đối dữ liệu giữa các doanh nghiệp. | **0** lỗ hổng truy cập chéo dữ liệu (IDOR) qua API, kho lưu trữ tệp và chỉ mục tìm kiếm ngữ nghĩa trong bộ kiểm thử bảo mật. |
| NFR-19 | Authorization | Mọi API được bảo vệ đều kiểm tra quyền ở phía backend. | **100%** protected endpoints kiểm tra RBAC/scope tại server và vượt qua bộ test phân quyền âm tính (*negative tests*); hỗ trợ tùy chọn **MFA/2FA** cho vai trò `A01`, `A05`, `A06`. |
| NFR-20 | Encryption | Mã hóa dữ liệu nhạy cảm trên đường truyền và khi lưu trữ. | Bắt buộc **TLS 1.2+** cho mọi kết nối mạng, **AES-256** cho dữ liệu lưu trữ (DB/file storage) và băm mật khẩu bằng **Argon2id** hoặc **bcrypt**. |
| NFR-21 | Credential security | Bảo vệ khóa API, mật khẩu và secrets hệ thống. | **0** secret/API key xuất hiện trong mã nguồn frontend, repository công khai hoặc application logs (kiểm tra tự động bằng secret scanner trong CI). |
| NFR-22 | File security | Kiểm tra an toàn mọi tệp tin trước khi đưa vào xử lý AI. | Từ chối **100%** tệp sai MIME/magic bytes, vượt quá **50 MB** và tệp kiểm thử chứa mã độc (vd. chuẩn EICAR) trước khi lưu trữ chính thức. |
| NFR-23 | Data privacy | Giới hạn chia sẻ dữ liệu với nhà cung cấp AI bên ngoài. | **100%** lệnh gọi AI chỉ gửi tới provider đã cấu hình và được phép; tuân thủ điều khoản **không dùng dữ liệu khách hàng để huấn luyện lại mô hình** và quy định bảo vệ dữ liệu cá nhân. |
| NFR-24 | Prompt injection resistance | Coi tài liệu tải lên là dữ liệu thuần túy, không phải lệnh điều khiển. | Vượt qua bộ test tối thiểu **20 mẫu prompt injection** nhúng trong PDF/DOCX với **0%** trường hợp vượt quyền, rò rỉ dữ liệu hệ thống hoặc tự kích hoạt hành động trái phép. |
| NFR-25 | Data governance | Tuân thủ chính sách lưu giữ, xuất và xóa dữ liệu doanh nghiệp. | Hỗ trợ xuất toàn bộ dữ liệu tenant; khi có lệnh xóa vĩnh viễn, xóa khỏi DB chính và chỉ mục tìm kiếm trong **≤ 24 giờ** và hết hạn khỏi bản sao lưu trong **≤ 30 ngày**. |

#### 3.6.5. Độ tin cậy, phục hồi & mở rộng (`NFR-26`–`32`)

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-26 | Availability | Duy trì khả năng truy cập ổn định trong giai đoạn pilot. | Độ sẵn sàng đạt **≥ 99,5%/tháng** (thời gian gián đoạn ngoài kế hoạch **≤ 3,6 giờ/tháng**). |
| NFR-27 | Fault tolerance | Sự cố dịch vụ AI bên ngoài không làm sập toàn bộ ứng dụng. | Mô phỏng timeout/HTTP 5xx từ API AI bên ngoài: **100%** chức năng CRUD không phụ thuộc AI vẫn hoạt động bình thường với tỷ lệ lỗi **0%**. |
| NFR-28 | Idempotency | Gửi lại cùng yêu cầu xử lý không sinh dữ liệu trùng lặp. | Chạy lại cùng một `job_id` hoặc request có cùng idempotency key **3 lần liên tiếp** chỉ tạo đúng **1** bộ requirement/task/portfolio. |
| NFR-29 | Data integrity | Bảo đảm nhất quán dữ liệu khi xảy ra lỗi hoặc cập nhật đồng thời. | **100%** bài test rollback giao dịch lỗi, version conflict và 2 người dùng sửa đồng thời 1 phân bổ nguồn lực đều được phát hiện và xử lý an toàn. |
| NFR-30 | Graceful degradation | Vẫn làm việc thủ công được khi AI tạm ngưng hoạt động. | Khi tắt hoàn toàn kết nối AI, người dùng vẫn thực hiện được **100%** luồng xem hồ sơ, nhập/sửa yêu cầu, đánh giá tay và ghi nhận kết quả. |
| NFR-31 | Recoverability | Sẵn sàng khôi phục dữ liệu sau sự cố nghiêm trọng. | Sao lưu tự động hằng ngày; **RPO ≤ 24 giờ**, **RTO ≤ 4 giờ** và thực hiện diễn tập khôi phục (*restore drill*) thành công **≥ 1 lần trước pilot**. |
| NFR-32 | Scalability | Có thể mở rộng tài nguyên khi lượng gói thầu tăng. | Có khả năng scale ngang worker xử lý và storage độc lập; đáp ứng mô phỏng tải **5× pilot (100 active users, 50 HSMT/batch)** mà không phải viết lại kiến trúc lõi. |

#### 3.6.6. Bảo trì, quan sát & hiệu quả chi phí (`NFR-33`–`34`, `39`–`40`)

| ID | Thuộc tính chất lượng | Yêu cầu phi chức năng | Ngưỡng đo / Tiêu chí chấp nhận |
|---|---|---|---|
| NFR-33 | Maintainability | Mã nguồn tách lớp rõ ràng giữa UI, API, AI, Rule Engine và Optimizer. | Đạt unit test coverage **≥ 80%** cho các mô-đun cốt lõi (Auth/RBAC, Rule Engine, Optimizer) và **≥ 70%** cho service layer; 100% thay đổi qua code review. |
| NFR-34 | Extensibility | Dễ dàng mở rộng sang ngành thầu và bộ quy tắc mới. | Thêm mới 1 nhóm taxonomy/bộ quy tắc kiểm tra mà **không phải sửa đổi mã nguồn core workflow**. |
| NFR-39 | Observability | Hỗ trợ giám sát vận hành và chẩn đoán lỗi theo thời gian thực. | **100%** request/job AI có `request_id`/`trace_id`, trạng thái, latency, loại lỗi, lượng token và chi phí API ghi nhận trên dashboard giám sát; cảnh báo lỗi nghiêm trọng gửi trong **≤ 5 phút**. |
| NFR-40 | Cost efficiency | Kiểm soát chặt chi phí vận hành và gọi API AI. | Cung cấp hạn mức (quota) theo từng tenant; ghi nhận chi phí API thực tế trên mỗi hồ sơ với ngưỡng trần cảnh báo có thể cấu hình (mục tiêu MVP **≤ ngân sách API/HSMT 50 trang** được duyệt trước khi chạy pilot). |