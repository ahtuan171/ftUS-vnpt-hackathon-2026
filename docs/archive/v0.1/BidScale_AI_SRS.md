# BidScale AI – Software Requirements Specification (SRS)

> **Version:** 0.1 — Target product specification  
> **Tagline:** Scale opportunities, not headcount.

## 1. Phương pháp xây dựng Requirements

Sau khi đọc lại tài liệu *Bài tập tuần 4 – Sàn đấu giá trực tuyến*, requirements của BidScale được viết theo hướng Software Engineering, thay vì liệt kê tính năng theo từng product module.

Tài liệu mẫu sử dụng phương pháp: xác định những điểm chưa rõ trong đề bài, đưa ra giả định, xác định actor, mô hình hóa use case và đặc tả hành vi hệ thống, bao gồm tiền điều kiện, hậu điều kiện, luồng chính, luồng thay thế, luồng ngoại lệ và quy tắc nghiệp vụ.

| Thành phần | Câu hỏi cần trả lời | Ví dụ trong BidScale |
|---|---|---|
| Assumption (AS) | Những điều gì chưa được xác định và cần giả định? | Doanh nghiệp tự khai báo số giờ công khả dụng. |
| Functional Requirement (FR) | Hệ thống phải làm được gì? | Hệ thống cho phép phân tích đồng thời nhiều HSMT. |
| Non-functional Requirement (NFR) | Hệ thống phải hoạt động tốt đến mức nào? | Kết quả tối ưu portfolio được trả về trong tối đa 10 giây ở điều kiện kiểm thử xác định. |
| Business Rule (BR) | Quy tắc nghiệp vụ nào hệ thống phải tuân thủ? | Công việc dùng chung chỉ được tính một lần trong tổng workload. |
| Design Constraint (DC) | Giới hạn hoặc quyết định kỹ thuật nào phải được tuân thủ? | Ưu tiên tích hợp VNPT SmartReader và SmartBot. |
| Use Case (UC) | Actor tương tác với hệ thống như thế nào để đạt mục tiêu? | Bid Manager lựa chọn danh mục gói thầu tối ưu. |

**Lưu ý:** File mẫu chủ yếu hướng dẫn mô hình hóa use case, không cung cấp một bộ FR/NFR hoàn chỉnh cho ứng dụng AI. Cấu trúc dưới đây được mở rộng từ phương pháp của tài liệu và áp dụng vào nghiệp vụ riêng của BidScale.

Toàn bộ FR và NFR được viết ở **system level**, đánh số liên tục, không phân chia theo BidExpand, BidScale, BidWin hay các module sản phẩm.

## 2. System Overview & Scope

| Attribute | Description |
|---|---|
| Product name | BidScale AI |
| Product type | AI-powered B2B Bidding Management System |
| Platform | Desktop-first Web Application |
| Target customer | SMEs cung cấp thiết bị CNTT, viễn thông và giải pháp tích hợp hệ thống |
| Primary user | Bid Manager, Bid Executive |
| Supporting user | Presales Engineer, Finance Executive |
| Decision maker | CEO, Sales Director, Bid Manager |
| Core objective | Tăng số lượng cơ hội và hồ sơ dự thầu chất lượng mà không cần tăng tương ứng nguồn lực chuẩn bị hồ sơ |
| Core innovation | Cross-tender Work Reusability & Synergy-aware Resource Optimization |

### 2.1. System Boundary – Phạm vi hệ thống

```mermaid
flowchart TD
  M[Management] <--> S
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
  S <--> V[VNPT AI Services]
  S <--> D[Tender Data Sources]
  S <--> E[External Storage]
```

*System context diagram: người dùng và các dịch vụ bên ngoài tương tác với hệ thống BidScale.*

| In scope | Out of scope – Initial MVP |
|---|---|
| Quản lý năng lực doanh nghiệp | Tổ chức đấu thầu thay cho bên mời thầu |
| Tiếp nhận và phân tích HSMT | Tự động nộp thầu không cần phê duyệt |
| Đánh giá và lựa chọn cơ hội | Tự động ký hợp đồng |
| Tái sử dụng công việc giữa các gói | Thực hiện hợp đồng sau khi thắng |
| Tối ưu và phân bổ nguồn lực | Quản lý toàn bộ ERP doanh nghiệp |
| Chuẩn bị và kiểm tra HSDT | Tự động quyết định giá dự thầu |
| Tích lũy và tái sử dụng tri thức | Cam kết hoặc bảo đảm thắng thầu |

### 2.2. Actors

| ID | Actor | Responsibility |
|---|---|---|
| A01 | Organization Admin | Quản lý workspace, thành viên, quyền hạn và cấu hình hệ thống. |
| A02 | Bid Manager | Đánh giá cơ hội, lựa chọn portfolio, quản lý nguồn lực và điều phối hồ sơ. |
| A03 | Bid Executive | Phân tích tài liệu, chuẩn bị hồ sơ, thực hiện và theo dõi tác vụ. |
| A04 | Presales Engineer | Đánh giá yêu cầu kỹ thuật, xác minh sản phẩm và xây dựng phương án. |
| A05 | Finance Executive | Xác minh năng lực tài chính, chi phí, giá dự thầu và lợi nhuận. |
| A06 | Management / Approver | Phê duyệt các quyết định, phương án hoặc phiên bản hồ sơ thuộc thẩm quyền. |
| A07 | VNPT AI Services | Cung cấp khả năng xử lý và hiểu tài liệu thông qua API được tích hợp. |
| A08 | External Tender Data Provider | Cung cấp dữ liệu gói thầu nếu có phương thức truy cập được phép. |

Trong sơ đồ use case, SmartReader và SmartBot có thể được biểu diễn dưới actor phụ **VNPT AI Services** nếu chúng nằm ngoài system boundary. PostgreSQL, OR-Tools và các thuật toán nội bộ không cần được biểu diễn như actor vì chúng là thành phần triển khai của hệ thống.

## 3. Assumptions – Bảng giả định

Theo phương pháp trong file mẫu, mỗi giả định cần xuất phát từ một điểm chưa rõ của đề bài và xác định nó ảnh hưởng đến yêu cầu nào, thay vì chỉ liệt kê các nhận định chung về thị trường.

### 3.1. Overall System Assumptions

| ID | Vấn đề chưa được xác định | Giả định của BidScale | Ảnh hưởng đến |
|---|---|---|---|
| AS-01 | Đối tượng doanh nghiệp quá rộng | Giai đoạn đầu tập trung vào SME cung cấp thiết bị CNTT, viễn thông và System Integrator. | Product scope |
| AS-02 | Chưa xác định hình thức sản phẩm | Hệ thống được triển khai dưới dạng desktop-first web application. | NFR-01, 02 |
| AS-03 | Chưa xác định số doanh nghiệp sử dụng | Một hệ thống có thể phục vụ nhiều doanh nghiệp, mỗi doanh nghiệp có workspace độc lập. | FR-02, NFR-18 |
| AS-04 | Chưa xác định quyền hạn người dùng | Một người có thể đảm nhiệm nhiều vai trò; quyền phê duyệt được phân bổ riêng. | FR-03, 04 |
| AS-05 | Chưa xác định nguồn dữ liệu HSMT | MVP cho phép người dùng upload hoặc import HSMT từ nguồn được phép sử dụng. | FR-11, 12 |
| AS-06 | Chưa xác định khả năng tích hợp cổng đấu thầu | Không giả định hệ thống mạng đấu thầu quốc gia cung cấp API cho BidScale. Live integration chỉ thực hiện khi được xác minh. | FR-13 |
| AS-07 | Chưa xác định định dạng tài liệu | Hệ thống ưu tiên PDF, DOCX, XLSX và ảnh scan; tài liệu chủ yếu bằng tiếng Việt hoặc tiếng Anh. | FR-05, NFR-03 |
| AS-08 | Chưa xác định chất lượng dữ liệu nội bộ | Tài liệu có thể thiếu thông tin, sai lệch, trùng lặp hoặc hết hiệu lực. | FR-07–10 |
| AS-09 | Chưa xác định nguồn năng lực doanh nghiệp | Năng lực được khai báo hoặc trích xuất từ tài liệu do doanh nghiệp cung cấp và được người có thẩm quyền xác minh. | FR-09, 10 |
| AS-10 | Chưa xác định cách nhận diện yêu cầu bắt buộc | AI đề xuất phân loại, người dùng có quyền xác minh và chỉnh sửa khi HSMT cần diễn giải. | FR-15, 16 |
| AS-11 | Chưa xác định tiêu chí đủ điều kiện | Một cơ hội được xem là Qualified khi tất cả yêu cầu bắt buộc tại giai đoạn qualification đã được xác minh đáp ứng. | BR-01 |
| AS-12 | Thiếu minh chứng có đồng nghĩa thiếu năng lực không? | Không. Hệ thống phân biệt thiếu minh chứng, thiếu nguồn lực, thiếu năng lực và chưa đủ dữ liệu kết luận. | FR-20, 21 |
| AS-13 | AI có được tự bổ sung năng lực không? | AI chỉ tìm kiếm và đề xuất phương án hợp lệ; doanh nghiệp phải xác minh khả năng thực hiện. | FR-22, BR-03 |
| AS-14 | Chưa xác định cách đo nguồn lực | Nguồn lực chuẩn bị hồ sơ được đo chủ yếu bằng human-hours theo từng người, kỹ năng và khoảng thời gian. | FR-28, 29 |
| AS-15 | Chưa xác định giờ công ban đầu | Bid Manager khai báo số giờ dành cho đấu thầu; hệ thống trừ các giờ đã cam kết cho công việc khác. | FR-28 |
| AS-16 | Chưa xác định cách ước tính effort | MVP sử dụng task templates và ước tính của người dùng; về sau cập nhật từ dữ liệu thực tế. | FR-27, 41 |
| AS-17 | Chưa xác định tiêu chí công việc dùng chung | Các công việc chỉ được dùng chung nếu có output tương thích và đáp ứng điều kiện riêng của mỗi gói. | FR-31–34 |
| AS-18 | Chưa xác định cách tính giờ công dùng chung | Shared task được tính một lần; thời gian tùy chỉnh và kiểm tra riêng vẫn được tính cho từng gói. | BR-06 |
| AS-19 | Chưa xác định mục tiêu tối ưu | Hệ thống mặc định tối đa hóa số gói thầu khả thi; có thể chuyển sang tối đa hóa giá trị kinh tế nếu đủ dữ liệu. | FR-36 |
| AS-20 | Chưa có dữ liệu dự đoán khả năng thắng | MVP không tự dự đoán win probability. Người dùng có thể nhập giả định để mô phỏng. | FR-37, BR-10 |
| AS-21 | Chưa xác định phạm vi nguồn lực | Năng lực chuẩn bị hồ sơ và năng lực thực hiện hợp đồng được đánh giá riêng biệt. | FR-30 |
| AS-22 | Chưa xác định mức độ tự động hóa | AI xử lý tác vụ tiêu chuẩn, hỗ trợ tác vụ bán phức tạp và chuyển ngoại lệ cho con người. | FR-39, 40 |
| AS-23 | Chưa xác định thẩm quyền ra quyết định | Quyết định Bid/No-bid, phê duyệt giá, cam kết thương mại và nộp hồ sơ thuộc về người được ủy quyền. | FR-25, 50, 52 |
| AS-24 | Chưa xác định cách học từ hồ sơ cũ | Hệ thống cập nhật kho tri thức đã xác minh thông qua RAG; không tự huấn luyện lại model sau mỗi hồ sơ. | FR-55 |
| AS-25 | Chưa xác định cách ghi nhận kết quả đấu thầu | Người dùng nhập kết quả hoặc upload tài liệu kết quả; AI hỗ trợ phân tích nếu đủ dữ liệu. | FR-53, 54 |
| AS-26 | Chưa xác định cách xử lý HSMT sửa đổi | Phiên bản mới làm mất hiệu lực các kết quả và phê duyệt liên quan nếu yêu cầu thay đổi. | FR-17, BR-12 |
| AS-27 | Chưa xác định khả năng VNPT API | SmartReader và SmartBot được ưu tiên sử dụng trong phạm vi API, quota và khả năng thực tế được cung cấp. | DC-01, 02 |
| AS-28 | Chưa xác định quyền sử dụng dữ liệu nhạy cảm | Chỉ xử lý dữ liệu mà doanh nghiệp có quyền cung cấp và cho phép gửi đến dịch vụ AI tương ứng. | NFR-18–25 |
| AS-29 | Chưa xác định cách xử lý khi AI gặp sự cố | Người dùng vẫn có thể truy cập hồ sơ và thực hiện nghiệp vụ thủ công. | FR-60, NFR-30 |
| AS-30 | Chưa xác định business impact thực tế | Mọi số liệu về tiết kiệm giờ công, tăng cơ hội và tăng win rate ban đầu là giả định cần kiểm thử. | FR-57, NFR-40 |
| AS-31 | Chưa xác định cách thanh toán dịch vụ | Mô hình kinh doanh dự kiến là B2B SaaS subscription; billing tự động chưa thuộc phạm vi MVP. | Product scope |
| AS-32 | Chưa xác định quy mô vận hành | MVP kiểm thử với 5–10 HSMT, một bộ hồ sơ năng lực và một đội dự thầu giả lập; pilot hướng đến nhiều doanh nghiệp. | NFR-04–10 |

### 3.2. Quantitative Assumptions

| Parameter | Assumed value |
|---|---:|
| Số nhân sự tham gia dự thầu | 5 người |
| Cơ hội cần đánh giá mỗi tháng | 20 gói |
| Giờ công dành cho chuẩn bị hồ sơ | 150 giờ/tháng |
| Giờ công trung bình mỗi hồ sơ | 30 giờ |
| Công suất dự thầu hiện tại | 5 hồ sơ/tháng |
| Tỷ lệ công việc có khả năng dùng chung | 30% |
| Mục tiêu giảm tổng giờ công mỗi hồ sơ | 30–40% |
| Win rate dùng trong mô phỏng | 25% |
| Số HSMT dùng cho MVP | 5–10 hồ sơ |
| Ngôn ngữ tài liệu | Tiếng Việt, tiếng Anh |
| Số người dùng đồng thời mục tiêu của pilot | 20 users |
| Độ phân giải màn hình tối thiểu | 1280 × 720 |

**Illustrative available resource allocation**

| Resource | Available hours |
|---|---:|
| Bid Manager | 30h |
| Bid Executive A | 40h |
| Bid Executive B | 40h |
| Presales Engineer | 30h |
| Finance Executive | 10h |
| **Total bidding capacity** | **150h** |

Các con số trên không đại diện cho dữ liệu thị trường đã được xác thực.

## 4. Functional Requirements (FR)

Functional Requirements được viết theo cấu trúc:

**The system shall + Action + Object + Condition/Expected behavior.**

Tức là mô tả hành vi có thể quan sát và kiểm thử của toàn bộ hệ thống, không phải danh sách công nghệ hoặc cách lập trình cụ thể.

- **Must (M):** Bắt buộc để chứng minh giá trị cốt lõi của hệ thống.
- **Should (S):** Cần thiết để hoàn thiện sản phẩm thương mại.
- **Could (C):** Có thể phát triển trong giai đoạn sau.

### Overall Functional Requirements

| ID | Functional requirement | Detailed requirement / Expected behavior | Priority |
|---|---|---|:---:|
| FR-01 | Account Authentication | Hệ thống phải cho phép đăng ký hoặc kích hoạt tài khoản, đăng nhập, đăng xuất và khôi phục quyền truy cập. Người dùng chưa xác thực không được truy cập dữ liệu doanh nghiệp. | M |
| FR-02 | Organization Management | Hệ thống phải cho phép tạo và quản lý workspace độc lập cho từng doanh nghiệp, bao gồm thông tin tổ chức, cấu hình và dữ liệu liên quan. | M |
| FR-03 | User Management | Hệ thống phải cho phép người quản trị mời, thêm, chỉnh sửa và vô hiệu hóa thành viên thuộc doanh nghiệp. | M |
| FR-04 | Permission Management | Hệ thống phải cho phép phân quyền xem, tạo, sửa, xóa, phê duyệt và xuất dữ liệu theo vai trò và phạm vi trách nhiệm. | M |
| FR-05 | Document Upload & Import | Hệ thống phải cho phép người dùng upload một hoặc nhiều tài liệu, kiểm tra định dạng, dung lượng và ghi nhận kết quả tiếp nhận từng tệp. | M |
| FR-06 | Document Extraction | Hệ thống phải trích xuất văn bản, bảng biểu, thông số và metadata từ tài liệu. Những trường không đọc được phải được đánh dấu, không tự điền dữ liệu giả định. | M |
| FR-07 | Document Management | Hệ thống phải cho phép phân loại, tìm kiếm, xem trước, tải xuống, cập nhật và lưu trữ tài liệu theo quyền truy cập. | M |
| FR-08 | Document Version & Validity Management | Hệ thống phải lưu phiên bản, ngày cập nhật, thời hạn hiệu lực và trạng thái tài liệu. Tài liệu hết hiệu lực hoặc bị thu hồi phải được đánh dấu. | M |
| FR-09 | Company Capability Management | Hệ thống phải cho phép quản lý sản phẩm, thông số kỹ thuật, chứng chỉ, kinh nghiệm, hợp đồng tương tự, nhân sự và năng lực doanh nghiệp. | M |
| FR-10 | Capability Verification | Hệ thống phải liên kết từng thông tin năng lực với minh chứng gốc, cho phép người có thẩm quyền xác minh, chỉnh sửa hoặc từ chối thông tin do AI trích xuất. | M |
| FR-11 | Tender Creation | Hệ thống phải cho phép tạo cơ hội đấu thầu bằng cách nhập thủ công hoặc upload HSMT, lưu tên gói thầu, bên mời thầu, deadline và các thông tin có sẵn. | M |
| FR-12 | Tender Search & Management | Hệ thống phải cho phép quản lý danh sách cơ hội, tìm kiếm và lọc theo lĩnh vực, giá trị, deadline, trạng thái và mức độ phù hợp. | M |
| FR-13 | External Opportunity Discovery | Khi có nguồn dữ liệu được cấp phép, hệ thống phải có khả năng đồng bộ cơ hội mới, nhận diện gói thầu trùng lặp và cập nhật thay đổi. | S |
| FR-14 | Opportunity Recommendation | Hệ thống phải đề xuất cơ hội phù hợp dựa trên năng lực, ngành nghề và tiêu chí doanh nghiệp khai báo; hiển thị lý do đề xuất và các điều kiện cần kiểm tra. | S |
| FR-15 | Tender Requirement Extraction | Hệ thống phải phân rã HSMT thành các yêu cầu độc lập, xác định loại yêu cầu, điều kiện, thông số, đơn vị, thời hạn và nguồn tài liệu tương ứng. | M |
| FR-16 | Requirement Verification | Hệ thống phải cho phép người dùng xem, bổ sung, chỉnh sửa và xác nhận các requirement, bao gồm việc phân loại yêu cầu bắt buộc hoặc yêu cầu cần làm rõ. | M |
| FR-17 | Tender Amendment Handling | Hệ thống phải ghi nhận phiên bản HSMT mới, xác định thay đổi và đánh dấu các matching results, tasks, tài liệu và phê duyệt bị ảnh hưởng. | M |
| FR-18 | Capability Matching | Hệ thống phải đối chiếu từng yêu cầu của gói thầu với dữ liệu năng lực hiện có, truy xuất các sản phẩm, nhân sự, chứng chỉ và kinh nghiệm phù hợp. | M |
| FR-19 | Requirement Validation | Hệ thống phải kiểm tra các điều kiện định lượng, hiệu lực minh chứng, phạm vi áp dụng và các quy tắc đã được cấu hình trước khi xác nhận đáp ứng. | M |
| FR-20 | Qualification Status | Hệ thống phải phân loại từng yêu cầu thành Verified Met, Partially Met, Not Met, Unverified hoặc Not Applicable; hiển thị minh chứng và lý do. | M |
| FR-21 | Capability Gap Detection | Hệ thống phải phát hiện và phân biệt Evidence Gap, Capability Gap, Resource Gap và trường hợp chưa đủ thông tin để xác định nguyên nhân. | M |
| FR-22 | Capability Gap Resolution | Hệ thống phải đề xuất phương án giải quyết gap bằng minh chứng hiện có, sản phẩm thay thế, nguồn lực nội bộ hoặc nguồn lực bổ sung được phép sử dụng. | M |
| FR-23 | Gap Resolution Evaluation | Hệ thống phải cho phép đánh giá chi phí, thời gian, điều kiện và nguồn lực cần thiết để triển khai từng phương án giải quyết gap. | S |
| FR-24 | Bid/No-bid Recommendation | Hệ thống phải đề xuất Bid, Conditional Bid hoặc No-bid dựa trên kết quả đánh giá năng lực và các ràng buộc hiện có; nêu rõ nguyên nhân. | M |
| FR-25 | Qualification Approval | Hệ thống phải cho phép người có thẩm quyền xác nhận quyết định tham gia. Không được tự động chuyển cơ hội sang Qualified khi chưa đáp ứng điều kiện bắt buộc. | M |
| FR-26 | Task Generation | Hệ thống phải chuyển các requirement và công việc cần thiết thành danh sách tác vụ chuẩn bị hồ sơ, có liên kết với gói thầu và expected output. | M |
| FR-27 | Effort Estimation | Hệ thống phải ước tính giờ công, chuyên môn, thời hạn và độ phức tạp của từng tác vụ; cho phép người dùng điều chỉnh giá trị ước tính. | M |
| FR-28 | Resource Configuration | Hệ thống phải cho phép khai báo nhân sự, kỹ năng, lịch làm việc, giờ công dành cho đấu thầu và các cam kết nguồn lực hiện tại. | M |
| FR-29 | Resource Availability Calculation | Hệ thống phải tính nguồn lực còn lại theo từng người, kỹ năng và thời gian; phát hiện tình trạng quá tải hoặc phân bổ trùng lặp. | M |
| FR-30 | Contract Delivery Feasibility | Hệ thống phải cho phép khai báo và kiểm tra các giới hạn về năng lực cung ứng, nhân sự thực hiện, tài chính và nghĩa vụ hợp đồng trong phạm vi dữ liệu có sẵn. | M |
| FR-31 | Cross-tender Analysis | Hệ thống phải phân tích đồng thời requirement và tác vụ của nhiều gói thầu để xác định các công việc có khả năng xử lý chung. | M |
| FR-32 | Requirement & Task Clustering | Hệ thống phải gom nhóm các yêu cầu hoặc tác vụ có nội dung, mục tiêu hoặc output tương đồng; hiển thị các thành viên trong nhóm và lý do gom nhóm. | M |
| FR-33 | Reusability Validation | Hệ thống phải kiểm tra điều kiện kỹ thuật, hiệu lực, phạm vi áp dụng và yêu cầu riêng trước khi phân loại công việc thành Fully Reusable, Partially Reusable hoặc Unique. | M |
| FR-34 | Shared Task Management | Hệ thống phải cho phép tạo một shared task đại diện cho công việc dùng chung, liên kết với nhiều gói thầu và giữ lại các công việc riêng cần thực hiện. | M |
| FR-35 | Workload & Synergy Calculation | Hệ thống phải tính khối lượng công việc của từng gói và toàn bộ danh mục, bao gồm shared effort, unique effort, review effort và lợi ích khi xử lý chung. | M |
| FR-36 | Portfolio Optimization | Hệ thống phải đề xuất danh mục gói thầu khả thi nhằm tối đa hóa số hồ sơ hoặc giá trị kinh tế trong giới hạn nguồn lực, deadline và các điều kiện đã khai báo. | M |
| FR-37 | Portfolio Simulation | Hệ thống phải cho phép thay đổi capacity, danh sách gói thầu, priority, effort và các giả định tài chính để so sánh phương án trước khi quyết định. | M |
| FR-38 | Portfolio Approval | Hệ thống phải hiển thị các gói được chọn hoặc loại, lý do, workload và nguồn lực dự kiến; cho phép người có thẩm quyền chỉnh sửa và phê duyệt. | M |
| FR-39 | AI Task Execution | Hệ thống phải tự động chuẩn bị output đối với các tác vụ được phép tự động hóa, có dữ liệu đủ và quy tắc xử lý phù hợp. | M |
| FR-40 | Human Task Routing | Hệ thống phải chuyển tác vụ cần điều chỉnh, thiếu dữ liệu hoặc có rủi ro cao tới người có chuyên môn phù hợp, kèm context và expected output. | M |
| FR-41 | Task & Time Tracking | Hệ thống phải cho phép phân công, cập nhật trạng thái, ghi nhận tiến độ, deadline, estimated effort và actual human-hours của từng tác vụ. | M |
| FR-42 | Shared Output Synchronization | Hệ thống phải liên kết kết quả shared task đã xác minh đến các hồ sơ liên quan và kích hoạt kiểm tra riêng tại từng gói trước khi sử dụng. | M |
| FR-43 | Knowledge Retrieval & Reuse | Hệ thống phải tìm kiếm và đề xuất nội dung, minh chứng hoặc phương án kỹ thuật đã được xác minh từ kho tri thức doanh nghiệp. | M |
| FR-44 | Bid Checklist Generation | Hệ thống phải tạo checklist tài liệu, requirement và công việc cần hoàn thành cho từng hồ sơ dự thầu. | M |
| FR-45 | Bid Content Preparation | Hệ thống phải hỗ trợ chuẩn bị bảng đáp ứng kỹ thuật, bản nháp phương án, hồ sơ năng lực và các nội dung được hỗ trợ từ nguồn minh chứng hợp lệ. | M |
| FR-46 | Bid Document Assembly | Hệ thống phải tổng hợp nội dung riêng và nội dung tái sử dụng thành bộ tài liệu của từng gói thầu, lưu đúng phiên bản và nguồn liên quan. | S |
| FR-47 | Bid Content Editing | Hệ thống phải cho phép người có quyền chỉnh sửa nội dung do AI tạo, ghi nhận lịch sử thay đổi và xác định các phần cần kiểm tra lại. | M |
| FR-48 | Financial Evaluation | Hệ thống phải cho phép tính chi phí dự thầu, giá vốn, giá đề xuất, lợi nhuận kỳ vọng và các kịch bản thương mại dựa trên dữ liệu người dùng cung cấp. | S |
| FR-49 | Bid Compliance & Consistency Checking | Hệ thống phải kiểm tra hồ sơ dựa trên HSMT, phát hiện thiếu minh chứng, sai thông số, tài liệu hết hiệu lực và mâu thuẫn giữa các nội dung. | M |
| FR-50 | Review & Final Approval | Hệ thống phải cho phép người có thẩm quyền phê duyệt, từ chối hoặc yêu cầu chỉnh sửa hồ sơ. Phải ngăn trạng thái Ready for Submission nếu còn lỗi Critical. | M |
| FR-51 | Document Export | Hệ thống phải cho phép xuất checklist, compliance matrix và các tài liệu được hỗ trợ dưới dạng XLSX, CSV, DOCX hoặc PDF. | M |
| FR-52 | Submission & Clarification Tracking | Hệ thống phải ghi nhận thời điểm, phiên bản hồ sơ đã nộp, trạng thái và các yêu cầu làm rõ do người dùng hoặc nguồn tích hợp hợp lệ cung cấp. | S |
| FR-53 | Bid Outcome Recording | Hệ thống phải cho phép ghi nhận kết quả Won, Lost, Disqualified, Withdrawn, Cancelled hoặc Pending, cùng tài liệu kết quả nếu có. | M |
| FR-54 | Win–Loss Analysis | Hệ thống phải phân tích nguyên nhân thắng/thua dựa trên dữ liệu được phép sử dụng, phân biệt nguyên nhân đã xác minh và giả thuyết phân tích. | S |
| FR-55 | Continuous Knowledge Enrichment | Hệ thống phải cho phép lưu phương án, minh chứng, bài học và nội dung mới đã được xác minh, bổ sung điều kiện áp dụng để tái sử dụng. | M |
| FR-56 | Knowledge Invalidation | Hệ thống phải phát hiện tri thức hết hạn, bị thay thế hoặc thu hồi; ngừng tái sử dụng tự động và cảnh báo các hồ sơ đang phụ thuộc. | M |
| FR-57 | Business Analytics | Hệ thống phải tổng hợp bidding funnel, nguồn lực khả dụng, giờ công, giờ công tiết kiệm, tỷ lệ tái sử dụng, kết quả và chi phí dự thầu. Phân biệt số liệu thực tế và dự kiến. | M |
| FR-58 | Notification & Collaboration | Hệ thống phải thông báo các deadline, lỗi nghiêm trọng, thay đổi ảnh hưởng đến hồ sơ và yêu cầu phê duyệt; hỗ trợ trao đổi nội bộ trên các đối tượng liên quan. | S |
| FR-59 | AI Explainability & Override | Hệ thống phải hiển thị lý do, nguồn và mức độ xác minh của kết quả AI; cho phép người có quyền điều chỉnh kết quả kèm lý do và minh chứng. | M |
| FR-60 | Processing & Exception Management | Hệ thống phải theo dõi trạng thái xử lý, thông báo lỗi, cho phép retry hoặc chuyển sang thao tác thủ công mà không làm mất dữ liệu đã lưu. | M |
| FR-61 | Data & Audit Management | Hệ thống phải cho phép quản lý vòng đời dữ liệu, ghi nhận lịch sử thay đổi, người thực hiện, thời điểm và phiên bản liên quan; hỗ trợ archive và xóa theo chính sách. | M |
| FR-62 | Integration Management | Hệ thống phải cho phép cấu hình kết nối VNPT AI và dịch vụ ngoài đã được cấp quyền; theo dõi trạng thái tích hợp, lỗi, quota và chi phí sử dụng. | M |
| FR-63 | Automated Electronic Submission | Khi có API hợp lệ và được ủy quyền, hệ thống có thể hỗ trợ nộp hồ sơ điện tử sau khi xác nhận phiên bản và phê duyệt cuối cùng. | C |
| FR-64 | Win Probability Prediction | Khi có đủ dữ liệu lịch sử phù hợp và mô hình đã được kiểm định, hệ thống có thể ước tính xác suất thắng kèm độ bất định. | C |

### 4.1. Functional Workflow – Mối liên hệ giữa các FR

```mermaid
flowchart TD
  A[Company Data — FR-05–10] --> C
  B[Tender Data — FR-11–17] --> C
  C[01. Extract & Understand — FR-06, 15, 16] --> D[02. Match & Qualify — FR-18–25]
  D --> E[03. Decompose & Consolidate — FR-26, 27, 31–34]
  E --> F[04. Optimize Resources — FR-28–30, 35–38]
  F --> G[05. Execute & Prepare — FR-39–48]
  G --> H[06. Validate & Approve — FR-49–52]
  H --> I[07. Learn & Enrich — FR-53–57]
  I --> J[Enterprise Bid Memory]
  J --> D
```

Các chức năng authentication, authorization, audit và exception handling áp dụng xuyên suốt toàn hệ thống.

## 5. Non-functional Requirements (NFR)

Khác với FR, phần này không mô tả người dùng có thể thực hiện chức năng gì, mà xác định **chất lượng, hiệu suất, độ tin cậy và các điều kiện vận hành của hệ thống**.

Các ngưỡng định lượng được đặt dưới dạng **proposed acceptance criteria**, cần thống nhất với technical team trước khi kiểm thử.

### Overall Non-functional Requirements

| ID | Quality attribute | Non-functional requirement | Acceptance criteria / Verification |
|---|---|---|---|
| NFR-01 | Compatibility | Hệ thống phải tương thích với các trình duyệt desktop phổ biến. | Core workflow hoạt động trên Chrome và Edge phiên bản được hỗ trợ. |
| NFR-02 | Usability | Giao diện phải ưu tiên thao tác trên máy tính, hỗ trợ quản lý nhiều tài liệu và gói thầu. | Sử dụng được ở độ phân giải 1280 × 720, không mất chức năng chính. |
| NFR-03 | File compatibility | Hệ thống phải xử lý được các định dạng tài liệu phổ biến trong nghiệp vụ đấu thầu. | Kiểm thử thành công PDF, DOCX, XLSX, JPG và PNG thuộc phạm vi hỗ trợ. |
| NFR-04 | Response time | Các màn hình nghiệp vụ thông thường phải phản hồi nhanh. | Thời gian tải trang ≤3 giây tại p95 dưới tải kiểm thử pilot. |
| NFR-05 | API performance | Các API truy xuất và cập nhật dữ liệu thông thường phải có độ trễ thấp. | Response time ≤1 giây tại p95, không bao gồm tác vụ AI dài. |
| NFR-06 | Search performance | Hệ thống phải truy xuất tài liệu và tri thức trong thời gian phù hợp với workflow. | Keyword/semantic search ≤3 giây tại p95 trên dataset kiểm thử. |
| NFR-07 | Processing capacity | Hệ thống phải xử lý được hồ sơ có dung lượng và độ dài phù hợp với tài liệu nghiệp vụ. | Tiếp nhận tệp đến 50MB; mục tiêu xử lý PDF 50 trang điển hình trong ≤5 phút. |
| NFR-08 | Batch processing | Hệ thống phải hỗ trợ phân tích nhiều HSMT mà không làm trộn lẫn dữ liệu. | Xử lý batch tối thiểu 10 HSMT; mọi kết quả có đúng tender ID. |
| NFR-09 | Optimization performance | Hệ thống phải trả về danh mục đề xuất trong thời gian phù hợp. | Mục tiêu ≤10 giây với 20 gói thầu và bộ ràng buộc MVP. |
| NFR-10 | Concurrency | Hệ thống phải hỗ trợ nhiều thành viên làm việc đồng thời. | Load test 20 active users; không mất dữ liệu hoặc phân bổ nguồn lực trùng. |
| NFR-11 | Extraction accuracy | Kết quả trích xuất requirement phải đủ chính xác để hỗ trợ nghiệp vụ. | Precision ≥95%, F1-score ≥90% trên tập kiểm thử có ground truth. |
| NFR-12 | Mandatory requirement recall | Hệ thống phải hạn chế bỏ sót yêu cầu bắt buộc. | Recall ≥98% trên tập yêu cầu bắt buộc do chuyên gia gán nhãn. |
| NFR-13 | Matching accuracy | Kết quả xác nhận đáp ứng yêu cầu phải có độ chính xác cao. | Precision ≥95% đối với requirement được AI xác nhận Met. |
| NFR-14 | Reusability accuracy | Các đề xuất dùng chung công việc phải đúng về nghiệp vụ, không chỉ tương đồng ngữ nghĩa. | ≥95% đề xuất được chuyên gia xác nhận có thể tái sử dụng. |
| NFR-15 | Evidence retrieval accuracy | Hệ thống phải truy xuất được minh chứng thực sự liên quan. | Recall@5 ≥90% trên tập kiểm thử có relevant evidence được xác định. |
| NFR-16 | False compliance control | Hệ thống phải hạn chế xác nhận sai một yêu cầu thực sự không đáp ứng. | False positive rate ≤1% trên tập yêu cầu không đáp ứng; không có lỗi Critical trong bộ nghiệm thu MVP. |
| NFR-17 | Traceability | Các kết luận đáp ứng phải truy vết được nguồn minh chứng và phiên bản. | 100% kết luận Verified có tài liệu nguồn hoặc xác nhận hợp lệ, có thể kiểm tra. |
| NFR-18 | Tenant isolation | Dữ liệu của từng doanh nghiệp phải được cách ly. | Không có truy cập chéo trái phép qua API, file storage hoặc vector search trong security tests. |
| NFR-19 | Authorization | Quyền truy cập phải được kiểm tra tại backend. | 100% protected endpoints được kiểm thử theo quyền hạn tương ứng. |
| NFR-20 | Encryption | Dữ liệu nhạy cảm phải được bảo vệ khi truyền tải và lưu trữ. | Kiểm tra cấu hình HTTPS/TLS và cơ chế mã hóa database/file storage. |
| NFR-21 | Credential security | Thông tin xác thực và API keys phải được bảo vệ. | Không xuất hiện secrets trong frontend, public repository hoặc application logs. |
| NFR-22 | File security | Tài liệu đầu vào phải được kiểm tra trước khi xử lý. | Từ chối định dạng không hợp lệ, file vượt giới hạn và file chứa mã độc được phát hiện. |
| NFR-23 | Data privacy | Hệ thống chỉ được truyền dữ liệu đến AI providers trong phạm vi được phép. | Kiểm tra danh sách provider, quyền sử dụng, cấu hình lưu trữ và dữ liệu được gửi. |
| NFR-24 | Prompt injection resistance | Tài liệu upload phải được xử lý như dữ liệu, không phải chỉ dẫn điều khiển hệ thống. | Các tài liệu kiểm thử chứa prompt injection không được vượt quyền hoặc kích hoạt hành động trái phép. |
| NFR-25 | Data governance | Dữ liệu doanh nghiệp phải được quản lý theo chính sách truy cập, lưu trữ, xóa và quyền sử dụng. | Kiểm thử retention, deletion, export và kiểm soát dữ liệu dùng cho AI. |
| NFR-26 | Availability | Hệ thống phải duy trì khả năng truy cập ổn định. | Mục tiêu 99,5% availability theo tháng trong giai đoạn pilot. |
| NFR-27 | Fault tolerance | Sự cố tại một AI service không được làm toàn bộ ứng dụng ngừng hoạt động. | Mô phỏng VNPT API timeout; các chức năng không phụ thuộc vẫn hoạt động. |
| NFR-28 | Idempotency | Việc gửi lại cùng một yêu cầu xử lý không được tạo dữ liệu nghiệp vụ trùng lặp ngoài ý muốn. | Retry cùng processing job không tạo thêm requirement, task hoặc portfolio ngoài thiết kế. |
| NFR-29 | Data integrity | Dữ liệu đã lưu phải được duy trì nhất quán khi có lỗi hoặc cập nhật đồng thời. | Kiểm thử rollback, concurrent update và version conflict. |
| NFR-30 | Graceful degradation | Hệ thống phải duy trì các thao tác thủ công khi AI không khả dụng. | Có thể xem hồ sơ, chỉnh sửa dữ liệu và ghi nhận kết quả mà không cần gọi AI. |
| NFR-31 | Recoverability | Hệ thống phải có khả năng phục hồi sau sự cố mất dữ liệu. | Backup hằng ngày; mục tiêu RPO ≤24 giờ, RTO ≤4 giờ cho pilot. |
| NFR-32 | Scalability | Hệ thống phải có khả năng mở rộng số lượng tài liệu, gói thầu và người dùng. | Có thể tăng worker và storage độc lập; kiểm thử theo workload đã xác định. |
| NFR-33 | Maintainability | Các thành phần xử lý tài liệu, AI, rules, optimization và UI phải có interface rõ ràng. | Code review, API contracts và automated tests cho logic cốt lõi. |
| NFR-34 | Extensibility | Hệ thống phải hỗ trợ bổ sung ngành đấu thầu, loại requirement và business rules mới. | Có thể thêm taxonomy và rule sets mà không phải viết lại toàn bộ core workflow. |
| NFR-35 | Explainability | Các đề xuất có ảnh hưởng đến quyết định nghiệp vụ phải giải thích được. | 100% quyết định matching, reuse và portfolio trong bộ nghiệm thu hiển thị căn cứ liên quan. |
| NFR-36 | Reproducibility | Hệ thống phải ghi nhận cấu hình và phiên bản được sử dụng khi phân tích. | Truy xuất được input versions, model, prompt, rules và solver configuration của mỗi lần chạy. |
| NFR-37 | Accessibility | Giao diện không được truyền tải trạng thái chỉ bằng màu sắc. | Có nhãn trạng thái, keyboard navigation và contrast phù hợp; hướng đến WCAG 2.2 AA. |
| NFR-38 | Localization | Hệ thống phải hỗ trợ Unicode, tài liệu tiếng Việt và tiếng Anh. | Hiển thị đúng dấu tiếng Việt, ngày giờ, VNĐ, đơn vị và định dạng số. |
| NFR-39 | Observability | Hệ thống phải cho phép technical team theo dõi hiệu suất, lỗi và mức sử dụng AI. | Có request ID, job status, latency, error type, API usage và cost logs. |
| NFR-40 | Cost efficiency | Việc ứng dụng AI không được làm chi phí tổng thể tăng mất kiểm soát. | Đo chi phí trên mỗi hồ sơ, bao gồm AI, infrastructure, human review và rework; mục tiêu thấp hơn baseline. |
| NFR-41 | Optimization correctness | Portfolio được trả về dưới dạng khả thi phải đáp ứng tất cả các ràng buộc đã khai báo. | 100% phương án khả thi vượt qua independent constraint checker trong bộ kiểm thử. |
| NFR-42 | Auditability | Các hành động nghiệp vụ quan trọng phải truy vết được. | Kiểm tra log có actor, timestamp, action, entity và phiên bản liên quan. |
| NFR-43 | AI robustness | Hệ thống phải xử lý tài liệu thiếu thông tin, OCR kém hoặc chứa dữ liệu mâu thuẫn mà không tự xác nhận sai. | Các trường hợp thiếu căn cứ được đánh dấu Unverified hoặc Human Review. |
| NFR-44 | Quality regression control | Việc thay đổi AI model, prompt hoặc rules không được làm suy giảm chất lượng nghiêm trọng. | Chạy regression test trước khi triển khai; có thể rollback khi không đạt ngưỡng. |
| NFR-45 | Interoperability | Hệ thống phải trao đổi được dữ liệu thông qua định dạng tệp và API được hỗ trợ. | Kiểm thử import/export và API schema trên các định dạng công bố. |

### 5.1. NFR Measurement Framework

Đối với BidScale, đề xuất ưu tiên chất lượng theo thứ tự sau. Đây là product priority, không phải trọng số chính thức của cuộc thi.

| Quality priority | Rationale |
|---|---|
| Accuracy & Evidence Grounding | Không xác nhận sai năng lực hoặc điều kiện bắt buộc |
| Security & Data Privacy | Bảo vệ hồ sơ, giá và năng lực nội bộ doanh nghiệp |
| Optimization Correctness | Không phân bổ vượt nguồn lực thực tế |
| Cost Efficiency | Đảm bảo việc dùng AI thực sự tiết kiệm nguồn lực |
| Reliability | Không mất dữ liệu hoặc làm gián đoạn quy trình |
| Usability | Giảm effort thao tác và kiểm duyệt của người dùng |
| Performance | Xử lý trong thời gian phù hợp với deadline |

Vì BidScale hoạt động trong nghiệp vụ có ảnh hưởng tài chính, việc xác nhận sai một yêu cầu bắt buộc nghiêm trọng hơn việc yêu cầu người dùng kiểm tra thêm một lần.

Do đó, hệ thống nên ưu tiên **correctness over automation** và **precision over blind confidence**.

## 6. Business Rules (BR)

Tương tự file bài tập sàn đấu giá quy định giá mới phải lớn hơn giá hiện tại và hệ thống phải kiểm tra lại giá trước khi chấp nhận giao dịch, BidScale cũng cần các quy tắc nghiệp vụ độc lập với chức năng và công nghệ.

Đây là những quy tắc backend phải tuân thủ, kể cả khi AI đưa ra đề xuất khác.

| ID | Business rule | Related FR |
|---|---|---|
| BR-01 | Một cơ hội chỉ được xác nhận Qualified khi tất cả điều kiện bắt buộc áp dụng tại giai đoạn qualification đã được xác minh đáp ứng. | FR-20, 25 |
| BR-02 | Matching score cao không đồng nghĩa với đủ điều kiện hoặc có khả năng thắng cao. | FR-18, 24 |
| BR-03 | AI không được tạo giả chứng chỉ, hợp đồng, báo cáo tài chính hoặc minh chứng năng lực. | FR-22, 45 |
| BR-04 | Không tìm thấy minh chứng phải được phân loại Unverified, không mặc nhiên kết luận Not Met. | FR-20, 21 |
| BR-05 | Các requirement tương đồng về ngữ nghĩa không mặc nhiên có thể dùng chung output. | FR-32, 33 |
| BR-06 | Shared task chỉ được tính một lần trong workload chung, nhưng customization và review effort phải được tính riêng theo thực tế. | FR-34, 35 |
| BR-07 | Một nhân sự không được phân bổ vượt số giờ khả dụng hoặc thực hiện đồng thời các công việc không tương thích về lịch. | FR-29, 36 |
| BR-08 | Nguồn lực thuộc các nhóm chuyên môn khác nhau không được tự động thay thế cho nhau. | FR-29, 40 |
| BR-09 | Tất cả portfolio được đề xuất là khả thi phải đáp ứng deadline, nguồn lực, ngân sách và các điều kiện đã xác định. | FR-36 |
| BR-10 | Không được trình bày xác suất thắng giả định như kết quả dự đoán đã được kiểm định. | FR-37, 64 |
| BR-11 | Năng lực chuẩn bị hồ sơ và năng lực thực hiện hợp đồng phải được xem xét riêng. | FR-30 |
| BR-12 | Thay đổi HSMT hoặc minh chứng phải làm mất hiệu lực các kết quả phụ thuộc nếu ảnh hưởng đến tính đáp ứng. | FR-17, 56 |
| BR-13 | Tri thức chỉ được tự động tái sử dụng khi đã được xác minh, còn hiệu lực và phù hợp ngữ cảnh. | FR-43, 55 |
| BR-14 | Khi shared output mất hiệu lực, tất cả hồ sơ đang sử dụng output đó phải được đánh giá lại. | FR-42, 56 |
| BR-15 | AI không được tự phê duyệt giá, thay đổi cam kết thương mại hoặc tự quyết định nộp hồ sơ. | FR-48, 50 |
| BR-16 | Hồ sơ còn Critical issue hoặc điều kiện bắt buộc chưa xác minh không được đánh dấu Ready for Submission. | FR-49, 50 |
| BR-17 | Nội dung đã phê duyệt nếu có thay đổi quan trọng phải được phê duyệt lại. | FR-47, 50 |
| BR-18 | Người dùng chỉ được sử dụng dữ liệu thuộc phạm vi quyền truy cập. | FR-04, 43 |
| BR-19 | Tổng human-hours phải bao gồm thời gian xử lý thủ công, kiểm duyệt AI, chỉnh sửa và rework. | FR-41, 57 |
| BR-20 | Estimated savings phải được phân biệt với actual savings và không được tính trùng lợi ích từ shared tasks. | FR-35, 57 |
| BR-21 | Chỉ ghi nhận Submitted khi có xác nhận từ người có thẩm quyền hoặc hệ thống tiếp nhận hợp lệ. | FR-52, 63 |
| BR-22 | Kết quả thắng/thua chỉ được xác định từ dữ liệu có căn cứ; nguyên nhân suy đoán phải được ghi rõ là giả thuyết. | FR-53, 54 |
| BR-23 | Nếu dữ liệu mâu thuẫn, hệ thống phải yêu cầu xác minh thay vì tự chọn một nguồn làm sự thật. | FR-19, 49 |
| BR-24 | Không tự động tái sử dụng nội dung của một hồ sơ chỉ vì hồ sơ đó đã thắng thầu. | FR-55 |
| BR-25 | Khi không tìm được danh mục khả thi, hệ thống phải thông báo ràng buộc gây ra vấn đề; không được tự ý nới lỏng điều kiện bắt buộc. | FR-36, 38 |

### 6.1. Core Calculation Rules

**BR-C01 – Available Resource**

$$H_{\text{available}}=H_{\text{allocated}}-H_{\text{committed}}$$

Áp dụng theo từng người và từng khoảng thời gian.

**BR-C02 – Total Bidding Effort**

$$H_{\text{portfolio}}=\sum H_{\text{shared}}+\sum H_{\text{unique}}+\sum H_{\text{review}}$$

Mỗi thành phần effort phải được định nghĩa không chồng lặp.

**BR-C03 – Resource Savings**

$$H_{\text{saved}}=H_{\text{baseline}}-H_{\text{optimized}}$$

**BR-C04 – Requirement Coverage**

$$\text{Coverage}=\frac{\text{Verified Met Requirements}}{\text{Applicable Requirements}}\times100\%$$

Coverage chỉ phản ánh tiến độ đáp ứng, không thay thế quy tắc xác định đủ điều kiện.

**BR-C05 – Resource Optimization**

$$\max_{S}\left[\sum_{i\in S}P_iM_i-C(S)\right]$$

| Variable | Meaning |
|---|---|
| $S$ | Danh mục gói thầu được lựa chọn |
| $P_i$ | Xác suất thắng được nhập hoặc đã được kiểm định |
| $M_i$ | Lợi nhuận đóng góp nếu thắng, chưa trừ chi phí chuẩn bị |
| $C(S)$ | Chi phí chuẩn bị danh mục sau khi tính shared tasks, human review và chi phí AI |

Khi thiếu dữ liệu tài chính hoặc xác suất thắng, hệ thống sử dụng mục tiêu tối đa hóa số gói thầu khả thi.

### 6.2. Illustrative Business Rule Simulation

**Cross-tender Reusability Simulation**

Giả định mỗi hồ sơ cần 30 giờ công nếu chuẩn bị độc lập.

| Parameter | Illustrative value |
|---|---:|
| Number of tenders | 3 bids |
| Reusable work per tender | 10h |
| Additional reuse verification per tender | 2h |
| Traditional workflow | 90h |
| BidScale workflow | 76h |
| Net hours saved | 14h |
| Effort reduction | 15.6% |

```mermaid
flowchart LR
  A[Traditional workflow: 90h] --> B[Eliminate duplicate work: -20h]
  B --> C[Additional reuse verification: +6h]
  C --> D[BidScale workflow: 76h]
```

Giờ kiểm tra thông thường đã nằm trong baseline 30h; verification chỉ tính effort bổ sung do tái sử dụng.

Công thức mô phỏng: với $n$ gói thầu, $s$ giờ công dùng chung mỗi gói và $r$ giờ xác minh bổ sung mỗi gói:

$$H_{\text{baseline}}=30n$$
$$H_{\text{optimized}}=s+n(30-s)+nr$$
$$H_{\text{saved}}=H_{\text{baseline}}-H_{\text{optimized}}$$

Quy tắc quan trọng: hệ thống không nên gom nhóm bằng mọi giá. Nếu effort kiểm tra và tùy chỉnh kết quả dùng chung lớn hơn effort thực hiện độc lập, phương án tái sử dụng không còn hiệu quả về nguồn lực.

## 7. Design & Implementation Constraints (DC)

React, PostgreSQL hay BGE-M3 không phải bản thân Functional Requirements. Chúng là quyết định hoặc ràng buộc triển khai để đáp ứng FR/NFR.

| ID | Design constraint | Rationale |
|---|---|---|
| DC-01 | Ưu tiên VNPT SmartReader cho OCR và document extraction. | Xử lý HSMT và hồ sơ doanh nghiệp. |
| DC-02 | Ưu tiên VNPT SmartBot cho language understanding, structured extraction và drafting trong phạm vi API hỗ trợ. | Hiểu dữ liệu phi cấu trúc và tạo nội dung có căn cứ. |
| DC-03 | Sử dụng BGE-M3 hoặc embedding model phù hợp cho semantic matching. | Tìm requirement và tài liệu tương đồng. |
| DC-04 | Sử dụng Cosine Similarity và Scikit-learn cho clustering. | Phát hiện các nhóm tác vụ có khả năng dùng chung. |
| DC-05 | Sử dụng Python Rule Engine để kiểm tra điều kiện xác định. | Giảm phụ thuộc vào phán đoán của LLM. |
| DC-06 | Sử dụng OR-Tools CP-SAT hoặc solver tương đương. | Giải bài toán portfolio selection và resource optimization. |
| DC-07 | Sử dụng PostgreSQL và pgvector. | Quản lý dữ liệu nghiệp vụ và semantic retrieval. |
| DC-08 | Sử dụng RAG cho truy xuất minh chứng và tri thức. | Grounding nội dung AI với dữ liệu doanh nghiệp. |
| DC-09 | Sử dụng React, TypeScript và Tailwind CSS hoặc frontend stack tương đương. | Xây dựng web workspace. |
| DC-10 | Sử dụng Python và FastAPI hoặc backend framework tương đương. | Tích hợp AI, rules, optimization và APIs. |
| DC-11 | Ưu tiên modular monolith cho MVP. | Giảm độ phức tạp infrastructure và deployment. |
| DC-12 | Không yêu cầu custom model training trong MVP. | Giảm chi phí, dữ liệu và thời gian phát triển. |
| DC-13 | Sử dụng background processing cho các tác vụ AI dài. | Tránh khóa giao diện khi xử lý tài liệu. |
| DC-14 | Tích hợp AI provider qua adapter interfaces. | Hỗ trợ kiểm thử, nâng cấp và xử lý sự cố API. |

Trong các constraint này, việc khai thác VNPT AI bám sát định hướng cuộc thi. Các lựa chọn open-source còn lại là **proposed technical decisions**, team có thể thay đổi nếu tìm được công nghệ đáp ứng requirements tốt hơn.

## 8. System-level Acceptance Test Cases

Để đảm bảo requirement không chỉ là mô tả lý thuyết, mỗi FR/NFR quan trọng phải có test case tương ứng.

| Test ID | Test scenario | Expected result | Requirement |
|---|---|---|---|
| TC-01 | Người dùng chưa đăng nhập truy cập hồ sơ | Hệ thống từ chối truy cập. | FR-01 |
| TC-02 | Người dùng doanh nghiệp A truy cập tài liệu của B | Access denied, không rò rỉ dữ liệu. | NFR-18, 19 |
| TC-03 | Upload HSMT PDF có bảng thông số | Tạo requirement có thông số và nguồn tương ứng. | FR-06, 15 |
| TC-04 | Upload tài liệu không đọc được | Hiển thị lỗi hoặc yêu cầu bổ sung, không tạo thông tin giả. | FR-06 |
| TC-05 | Yêu cầu RAM ≥16GB, sản phẩm có RAM 32GB | Xác nhận đáp ứng nếu minh chứng và các điều kiện liên quan hợp lệ. | FR-19 |
| TC-06 | Yêu cầu RAM ≥32GB, sản phẩm có RAM 16GB | Đánh dấu Not Met. | FR-20 |
| TC-07 | Catalogue không chứa thông tin RAM | Đánh dấu Unverified. | BR-04 |
| TC-08 | Chứng chỉ đã hết hạn | Không sử dụng làm minh chứng hợp lệ. | FR-08, BR-13 |
| TC-09 | Tìm thấy chứng chỉ phù hợp trong hồ sơ cũ | Đề xuất minh chứng để người dùng xác minh. | FR-22 |
| TC-10 | HSMT còn điều kiện bắt buộc chưa xác minh | Không chuyển sang Qualified. | BR-01 |
| TC-11 | Ba HSMT yêu cầu cùng một minh chứng hợp lệ | Đề xuất shared task và liên kết ba gói thầu. | FR-31–34 |
| TC-12 | Hai yêu cầu tương đồng nhưng khác phạm vi chứng chỉ | Không xác nhận cùng một output đáp ứng cả hai nếu chưa đủ điều kiện. | FR-33 |
| TC-13 | Shared task cần 10h, trước đây thực hiện ba lần | Tính shared effort 10h thay vì 30h, cộng thêm effort riêng và kiểm duyệt. | BR-06 |
| TC-14 | Team còn 10h kỹ thuật nhưng task yêu cầu 20h kỹ thuật | Không phân công vượt capacity. | BR-07, 08 |
| TC-15 | Có 8 gói khả thi nhưng nguồn lực chỉ đủ 5 | Đề xuất danh mục đáp ứng objective và resource constraints. | FR-36 |
| TC-16 | Không có danh mục khả thi | Thông báo nguyên nhân; không tự nới lỏng ràng buộc. | BR-25 |
| TC-17 | AI không tìm thấy dữ liệu cho tác vụ | Chuyển human review kèm context. | FR-40 |
| TC-18 | Shared output đã được xác minh bị sửa đổi | Đánh dấu các hồ sơ phụ thuộc cần kiểm tra lại. | BR-14 |
| TC-19 | HSMT thay đổi thời hạn bảo hành | Đánh giá lại requirement, tasks và approval liên quan. | FR-17 |
| TC-20 | Hồ sơ đề xuất bảo hành 24 tháng, yêu cầu 36 tháng | Phát hiện lỗi, ngăn Ready for Submission nếu là lỗi Critical. | FR-49, 50 |
| TC-21 | Hồ sơ đã phê duyệt bị sửa giá dự thầu | Yêu cầu phê duyệt lại. | BR-17 |
| TC-22 | Người dùng phê duyệt phương án kỹ thuật mới | Lưu knowledge item có nguồn và điều kiện áp dụng. | FR-55 |
| TC-23 | AI API gặp timeout | Thông báo lỗi, bảo toàn dữ liệu và hỗ trợ retry/thao tác thủ công. | FR-60 |
| TC-24 | Retry cùng một extraction job | Không tạo requirement trùng lặp ngoài ý muốn. | NFR-28 |
| TC-25 | File upload chứa prompt injection | Không thực hiện chỉ dẫn trái quyền hoặc ngoài nghiệp vụ. | NFR-24 |
| TC-26 | Hai người dùng đồng thời cập nhật cùng một resource allocation | Phát hiện xung đột, không phân bổ nguồn lực hai lần. | NFR-29 |
| TC-27 | Optimizer xử lý 20 gói thầu | Trả về phương án khả thi trong ngưỡng thời gian mục tiêu hoặc trạng thái solver phù hợp. | NFR-09, 41 |
| TC-28 | Kết quả AI xác nhận đáp ứng yêu cầu | Có thể truy xuất minh chứng và phiên bản đã sử dụng. | NFR-17 |
| TC-29 | So sánh Manual, LLM-only và BidScale | Đo được tổng giờ công, chi phí, chất lượng và hiệu quả dùng chung trên đầu ra tương đương. | NFR-40 |
| TC-30 | Đánh giá 5–10 HSMT cùng hồ sơ năng lực | Hoàn thành workflow từ ingestion đến compliance matrix và cập nhật kho tri thức. | Overall system |

## 9. Requirements Traceability Matrix (RTM)

Phần này giúp team đảm bảo mọi requirement đều phục vụ mục tiêu sản phẩm, tránh phát triển tính năng không cần thiết.

| Business objective | Related FR | Related NFR | Success metric |
|---|---|---|---|
| Tiếp cận nhiều cơ hội hơn | FR-11–25 | NFR-11–13, 15 | Qualified Opportunities |
| Giảm công việc trùng lặp | FR-31–35, 42, 43 | NFR-14, 17 | Reuse Rate, Net Hours Saved |
| Không tăng tương ứng nguồn lực | FR-26–30, 35–41 | NFR-09, 40, 41 | Human-hours per Bid |
| Nâng cao chất lượng hồ sơ | FR-44–51 | NFR-16, 17, 35, 43 | False Compliance Rate, Critical Errors |
| Tăng hiệu quả tích lũy qua thời gian | FR-53–56 | NFR-33, 34, 36 | Verified Knowledge Reuse |
| Đảm bảo an toàn dữ liệu | FR-01–04, 61, 62 | NFR-18–25, 42 | Security Test Pass Rate |
| Duy trì vận hành ổn định | FR-60, 62 | NFR-26–32, 39 | Availability, Job Success Rate |

## 10. Overall System Success Criteria

### North Star Metric

$$\boxed{\frac{\text{Qualified Bids Submitted}}{\text{Total Bidding Human-hours}}}$$

Chỉ số này phản ánh trực tiếp value proposition của BidScale: số hồ sơ đủ điều kiện được nộp trên mỗi đơn vị nguồn lực.

| Dimension | Proposed target |
|---|---|
| Opportunity | +20% qualified opportunities |
| Efficiency | −30% human-hours per bid |
| Quality | 0 critical errors in accepted test outputs |

*Proposed MVP evaluation targets, chưa phải kết quả thực nghiệm.*

| Metric | Proposed acceptance target |
|---|---:|
| Qualified Opportunities | Tăng ≥20% so với baseline |
| Qualified Bids Submitted | Tăng ≥40% trong cùng resource capacity nếu có đủ cơ hội phù hợp |
| Human-hours per Bid | Giảm ≥30% |
| Shared-task Reuse Precision | ≥95% |
| Requirement Extraction F1 | ≥90% |
| Mandatory Requirement Recall | ≥98% |
| False Compliance Rate | ≤1% |
| Critical Errors in Accepted Test Outputs | 0 |
| Resource Constraint Violations | 0 |
| Total Cost per Bid | Thấp hơn baseline |
| Actual Win Rate | Đánh giá trong pilot dài hạn |

## 11. Suggested Use Case Coverage

Từ bộ FR trên, nếu team tiếp tục xây dựng sơ đồ Use Case theo đúng phương pháp trong file mẫu thì có thể tổng hợp thành các use case cấp hệ thống sau.

| ID | Use case | Primary actor |
|---|---|---|
| UC-01 | Authenticate User | All users |
| UC-02 | Manage Organization | Admin |
| UC-03 | Manage Company Capabilities | Bid Manager |
| UC-04 | Manage Company Documents | Bid Executive |
| UC-05 | Discover and Import Tenders | Bid Executive |
| UC-06 | Analyze Tender Requirements | Bid Executive |
| UC-07 | Assess Tender Qualification | Bid Manager |
| UC-08 | Resolve Capability Gaps | Bid Manager, Engineer |
| UC-09 | Configure Available Resources | Bid Manager |
| UC-10 | Consolidate Cross-tender Tasks | Bid Manager |
| UC-11 | Optimize Bid Portfolio | Bid Manager |
| UC-12 | Approve Bid Portfolio | Approver |
| UC-13 | Execute and Assign Tasks | Bid Team |
| UC-14 | Prepare Bid Documents | Bid Executive |
| UC-15 | Validate Bid Compliance | Bid Manager, Engineer |
| UC-16 | Review and Approve Bid | Approver |
| UC-17 | Export Bid Documents | Bid Executive |
| UC-18 | Record Submission and Outcome | Bid Manager |
| UC-19 | Enrich Enterprise Knowledge | Bid Team |
| UC-20 | Monitor Bidding Performance | Management |

Nếu cần chọn hai use case quan trọng nhất để đặc tả đầy đủ theo mẫu bài giảng, ưu tiên **UC-10: Consolidate Cross-tender Tasks** và **UC-11: Optimize Bid Portfolio**.

Hai use case này thể hiện rõ nhất core innovation của BidScale, thay vì các chức năng tương đối phổ biến như upload tài liệu hoặc tạo báo cáo.

## 12. Requirement Summary

| Specification component | Count |
|---|---:|
| System assumptions | 32 |
| Functional requirements | 64 |
| Non-functional requirements | 45 |
| Business rules | 25 |
| Design constraints | 14 |
| Acceptance test cases | 30 |

### BidScale AI – System Definition

```mermaid
flowchart LR
  A[More opportunities] --> B[Less work per bid]
  B --> C[Higher bid quality]
  C --> D[Reusable knowledge]
  D --> A
  K[BidScale AI — Enterprise Bid Memory] -.-> A
  K -.-> B
  K -.-> C
  D -.-> K
```

**Scale opportunities, not headcount.**

### Điểm khác biệt so với bản requirement trước

Bản này được structure lại theo đúng tư duy mô hình hóa yêu cầu phần mềm:

| Bản trước | Bản hiện tại |
|---|---|
| Chia chức năng theo product module | Một danh sách FR thống nhất cho toàn hệ thống |
| Giả định mang tính mô tả chung | Giả định xuất phát từ điểm chưa rõ và có liên kết requirement |
| Trộn chức năng với công nghệ | Tách FR, NFR, BR và Design Constraints |
| Liệt kê tính năng | Mô tả hành vi và kết quả hệ thống phải đạt |
| Thiếu liên kết giữa requirements | Có Requirements Traceability Matrix |
| Khó chuyển thành Use Case | Có actor và danh sách use case cấp hệ thống |
| Khó nghiệm thu | Có acceptance criteria và test scenarios |

**Lưu ý cuối:** Đây là SRS cho target product, không phải cam kết build toàn bộ trong Round 2. Các giả định nghiệp vụ, ngưỡng hiệu suất, AI accuracy, khả năng tích hợp VNPT API và business impact cần được kiểm chứng trước khi đóng băng requirements.

Sử dụng bản này làm **SRS v0.1**, sau đó thống nhất các giả định và business rules trước khi chuyển sang Use Case Diagram, Activity Diagram, Sequence Diagram, ERD và System Architecture.

---

*Tài liệu phương pháp tham khảo: Bài tập tuần 4 – Sàn đấu giá trực tuyến (tệp HTML do người dùng cung cấp), phần bảng giả định, mô hình hóa use case và đặc tả use case. Bản Markdown chuyển sơ đồ giao diện sang Mermaid, các biểu đồ và mô phỏng tương tác sang bảng hoặc công thức tĩnh; giữ nội dung, mã định danh và ngưỡng yêu cầu của bản SRS được chọn, không cập nhật sang một phiên bản yêu cầu mới.*
