# BidScale AI – Business Rules & Core Formulas

> **Phiên bản:** 0.4 — Đồng bộ với `01_SRS.md` (`FR-01` – `FR-63`)
>
> **Vai trò tài liệu:** Quy định các luật nghiệp vụ và công thức tính toán độc lập với công nghệ mà backend, Rule Engine, Optimizer và giao diện người dùng phải tuân thủ (kể cả khi AI đưa ra đề xuất khác).

## 1. Quy tắc về điều kiện tham gia & đánh giá năng lực (BR-01 – BR-04, BR-23)

| ID | Quy tắc nghiệp vụ (Business Rule) | Liên kết FR |
|---|---|---|
| **BR-01** | Một cơ hội chỉ được xác nhận `Qualified` khi tất cả điều kiện bắt buộc áp dụng tại giai đoạn qualification đã được xác minh đáp ứng (`Verified Met`). | FR-17, FR-21 |
| **BR-02** | Matching score cao không đồng nghĩa với việc đủ điều kiện tham gia hoặc có khả năng thắng thầu cao. | FR-15, FR-20 |
| **BR-03** | AI không được tạo giả chứng chỉ, hợp đồng, báo cáo tài chính, thông số kỹ thuật hoặc bất kỳ minh chứng năng lực nào. | FR-18, FR-41 |
| **BR-04** | Trường hợp không tìm thấy minh chứng phải được phân loại là `Unverified`, không mặc nhiên kết luận là `Not Met`. | FR-17, FR-18 |
| **BR-23** | Nếu dữ liệu giữa các nguồn mâu thuẫn, hệ thống phải yêu cầu người dùng xác minh thay vì tự chọn một nguồn làm sự thật. | FR-16, FR-45 |

## 2. Quy tắc về tái sử dụng công việc liên gói thầu (BR-05 – BR-06)

| ID | Quy tắc nghiệp vụ (Business Rule) | Liên kết FR |
|---|---|---|
| **BR-05** | Các yêu cầu tương đồng về ngữ nghĩa không mặc nhiên có thể dùng chung cùng một kết quả (`output`). Phải kiểm tra điều kiện kỹ thuật, hiệu lực và phạm vi riêng của từng gói thầu trước khi tái sử dụng. | FR-28, FR-29 |
| **BR-06** | `Shared task` chỉ được tính một lần trong tổng khối lượng công việc chung (`workload`), nhưng thời gian tùy chỉnh (`customization`) và kiểm tra riêng (`review effort`) vẫn phải được tính riêng theo thực tế của từng gói. | FR-30, FR-31 |

## 3. Quy tắc về nguồn lực, tối ưu danh mục & phân công tác vụ (BR-07 – BR-11, BR-25 – BR-29)

| ID | Quy tắc nghiệp vụ (Business Rule) | Liên kết FR |
|---|---|---|
| **BR-07** | Một nhân sự không được phân bổ vượt quá số giờ khả dụng hoặc thực hiện đồng thời các công việc không tương thích về lịch. | FR-25, FR-32, FR-37 |
| **BR-08** | Nguồn lực thuộc các nhóm chuyên môn khác nhau (ví dụ: kỹ thuật vs. tài chính) không được tự động thay thế cho nhau. | FR-25, FR-36, FR-37 |
| **BR-09** | Tất cả danh mục gói thầu (`portfolio`) được đề xuất là khả thi phải đáp ứng đầy đủ deadline, nguồn lực, ngân sách và các điều kiện cứng đã xác định. | FR-32 |
| **BR-10** | Không được trình bày xác suất thắng giả định (do người dùng nhập để mô phỏng) như một kết quả dự đoán đã được kiểm định. | FR-33, FR-63 |
| **BR-11** | Năng lực chuẩn bị hồ sơ dự thầu và năng lực thực hiện hợp đồng sau khi thắng thầu phải được xem xét và đánh giá tách biệt. | FR-26 |
| **BR-25** | Khi các gói người dùng đánh dấu "bắt buộc theo đuổi" không thể thực hiện cùng nhau, hệ thống phải báo rõ phần thiếu (kỹ năng, số giờ, thời điểm). Với mỗi gói bị loại, hệ thống phải nêu lý do. Tuyệt đối không tự nới lỏng điều kiện bắt buộc. | FR-32, FR-34 |
| **BR-26** | Đề xuất phân công tự động của hệ thống chỉ có trạng thái `Proposed`; phải được `Bid Manager (A02)` kiểm tra, điều chỉnh (nếu cần) và phê duyệt mới chuyển thành `Assigned` chính thức. | FR-36, FR-37 |
| **BR-27** | Với `shared task` liên kết nhiều gói thầu, hệ thống chỉ gán **1 người phụ trách chính** (owner) cho phần việc dùng chung để tránh trùng lặp; các tác vụ tùy chỉnh (`customization`) và kiểm duyệt (`review`) được phân công riêng theo từng gói. | FR-30, FR-37, FR-38 |
| **BR-28** | Khi `A02` điều chỉnh tay sang một nhân sự khác không thỏa điều kiện `BR-07` (quá tải) hoặc `BR-08` (sai chuyên môn), hệ thống phải cảnh báo rõ ràng và yêu cầu ghi lý do xác nhận nếu vẫn muốn ghi đè (ngoại trừ trường hợp khóa cứng theo chính sách công ty). | FR-37, FR-58 |
| **BR-29** | Khi bàn giao/phân công lại (`reassignment`) tác vụ đang thực hiện dở hoặc khi tài khoản bị vô hiệu hóa (`FR-03`), toàn bộ giờ công đã thực hiện phải được bảo lưu cho người cũ; chỉ phần khối lượng còn lại được chuyển cho người nhận mới kèm lịch sử bàn giao. | FR-03, FR-37, FR-58 |

## 4. Quy tắc về vòng đời tài liệu, tri thức & phê duyệt (BR-12 – BR-18, BR-21, BR-24)

| ID | Quy tắc nghiệp vụ (Business Rule) | Liên kết FR |
|---|---|---|
| **BR-12** | Mọi thay đổi ở HSMT hoặc tài liệu minh chứng phải làm mất hiệu lực các kết quả đánh giá, tác vụ và phê duyệt phụ thuộc nếu ảnh hưởng đến tính đáp ứng. | FR-07, FR-14, FR-52 |
| **BR-13** | Tri thức chỉ được tự động tái sử dụng khi đã được xác minh, còn thời hạn hiệu lực và phù hợp với ngữ cảnh gói thầu. | FR-05, FR-39, FR-51 |
| **BR-14** | Khi một `shared output` mất hiệu lực hoặc bị sửa đổi, tất cả hồ sơ dự thầu đang sử dụng output đó phải được đánh dấu để đánh giá lại. | FR-38, FR-52 |
| **BR-15** | AI không được tự phê duyệt giá dự thầu, thay đổi cam kết thương mại hoặc tự quyết định nộp hồ sơ. | FR-44, FR-46 |
| **BR-16** | Hồ sơ dự thầu còn lỗi mức `Critical` hoặc còn điều kiện bắt buộc chưa được xác minh không được chuyển sang trạng thái `Ready for Submission`. | FR-45, FR-46 |
| **BR-17** | Nội dung hồ sơ đã được phê duyệt nếu có thay đổi quan trọng (như giá, cam kết, thông số chính) phải được thực hiện phê duyệt lại. | FR-43, FR-46 |
| **BR-18** | Người dùng chỉ được truy cập và sử dụng dữ liệu thuộc phạm vi workspace và quyền hạn được cấp. | FR-03, FR-06, FR-39 |
| **BR-21** | Chỉ ghi nhận trạng thái `Submitted` khi có xác nhận từ người có thẩm quyền hoặc từ hệ thống tiếp nhận điện tử hợp lệ. | FR-48, FR-62 |
| **BR-24** | Không tự động tái sử dụng nội dung của một hồ sơ dự thầu cũ chỉ vì hồ sơ đó đã từng thắng thầu; mọi tri thức đưa vào kho đều phải qua bước xác minh. | FR-51 |

## 5. Quy tắc về đo lường hiệu quả & kết quả đấu thầu (BR-19 – BR-20, BR-22)

| ID | Quy tắc nghiệp vụ (Business Rule) | Liên kết FR |
|---|---|---|
| **BR-19** | Tổng `human-hours` thực tế phải bao gồm đầy đủ thời gian xử lý thủ công, kiểm duyệt kết quả AI, chỉnh sửa và làm lại (`rework`). | FR-37, FR-53 |
| **BR-20** | Số giờ tiết kiệm ước tính (`estimated savings`) phải được phân biệt rõ với số giờ tiết kiệm thực tế (`actual savings`) và không được tính trùng lợi ích từ `shared tasks`. | FR-31, FR-53 |
| **BR-22** | Kết quả thắng/thua chỉ được xác định từ dữ liệu có căn cứ; các nguyên nhân do AI suy luận phải được gắn nhãn rõ là giả thuyết phân tích. | FR-49, FR-50 |

## 6. Các công thức tính toán cốt lõi (Core Calculation Rules)

### BR-C01 – Nguồn lực khả dụng (Available Resource)

$$
H_{\text{available}} = H_{\text{allocated}} - H_{\text{committed}}
$$

Áp dụng riêng theo từng nhân sự, nhóm kỹ năng và khoảng thời gian cụ thể.

### BR-C02 – Tổng khối lượng công việc danh mục (Total Bidding Effort)

$$
H_{\text{portfolio}} = \sum H_{\text{shared}} + \sum H_{\text{unique}} + \sum H_{\text{review}}
$$

Mỗi thành phần effort phải được định nghĩa rạch ròi, không tính chồng lặp giữa tác vụ dùng chung và tác vụ riêng.

### BR-C03 – Nguồn lực tiết kiệm (Resource Savings)

$$
H_{\text{saved}} = H_{\text{baseline}} - H_{\text{optimized}}
$$

Trong đó $H_{\text{baseline}}$ là tổng giờ công nếu chuẩn bị độc lập từng hồ sơ và $H_{\text{optimized}}$ là tổng giờ công sau khi áp dụng dùng chung cộng chi phí kiểm tra bổ sung.

### BR-C04 – Tỷ lệ đáp ứng yêu cầu (Requirement Coverage)

$$
\text{Coverage} = \frac{\text{Verified Met Requirements}}{\text{Applicable Requirements}} \times 100\%
$$

Chỉ số `Coverage` chỉ phản ánh tiến độ đáp ứng, **không** thay thế quy tắc xác định đủ điều kiện (`BR-01`).

### BR-C05 – Hàm mục tiêu tối ưu danh mục (Resource Optimization)

$$
\max_{S} \left[ \sum_{i \in S} P_i M_i - C(S) \right]
$$

| Biến | Ý nghĩa |
|---|---|
| $S$ | Danh mục các gói thầu được lựa chọn |
| $P_i$ | Xác suất thắng thầu của gói $i$ (do người dùng nhập giả định hoặc từ mô hình đã kiểm định) |
| $M_i$ | Lợi nhuận đóng góp nếu thắng gói $i$ (chưa trừ chi phí chuẩn bị hồ sơ) |
| $C(S)$ | Tổng chi phí chuẩn bị danh mục $S$ sau khi đã tính `shared tasks`, `human review` và chi phí AI |

*Lưu ý:* Khi thiếu dữ liệu tài chính hoặc xác suất thắng, hệ thống mặc định chuyển sang hàm mục tiêu tối đa hóa số lượng gói thầu khả thi trong phạm vi nguồn lực và deadline. Khi số gói bằng nhau, chọn danh mục có tổng giờ công nhỏ hơn.
