# BidScale AI: luồng làm việc của bản demo hiện tại

Cập nhật ngày 26/12/2026. Tài liệu này mô tả đúng những gì `demo/` đang chạy, không phải thiết kế mục tiêu.

## 1. Luồng tổng thể

```mermaid
flowchart TD
    subgraph P1["Từng gói: 6 bước"]
        B1["1. Tìm gói"] --> B2["2. Tải HSMT<br/>đọc yêu cầu"]
        B2 --> B3["3. Xác nhận<br/>từng yêu cầu"]
        B3 --> Q1{"Đủ điều kiện<br/>bắt buộc?"}
        Q1 -->|"Chưa"| B4["4. Xử lý thiếu sót<br/>gia hạn, xin giấy, đổi sản phẩm"]
        B4 -->|"Có minh chứng mới"| Q1
        Q1 -->|"Rồi"| B5["5. Lập danh sách việc<br/>việc và giờ công"]
        B5 --> B6["6. Quyết định<br/>duyệt tham gia"]
    end
    subgraph P2["Cả đội: Tối ưu danh mục, Gom việc, Thực hiện"]
        G0["Tối ưu danh mục<br/>mô phỏng gói kịp làm"] --> G1["Tách yêu cầu thành việc"] --> G2["Tìm nhóm việc<br/>dùng chung"]
        G2 --> G3["Luật kiểm tra<br/>từng gói trong nhóm"]
        G3 --> G4["Duyệt nhóm"]
        G4 --> D1["Kế hoạch chung<br/>chọn gói, xếp lịch"]
        D1 --> D2["Duyệt kế hoạch"]
        D2 --> D3["Làm việc chung một lần"]
        D3 --> D4["Kiểm tra riêng<br/>cho từng gói"]
    end
    subgraph P3["Từng gói: Hoàn thiện hồ sơ"]
        H1["Tạo checklist, ma trận,<br/>bản nháp, báo giá"] --> Q2{"Còn lỗi chặn?"}
        Q2 -->|"Còn"| H2["Sửa hồ sơ"]
        H2 --> Q2
        Q2 -->|"Hết"| H3["Duyệt để nộp<br/>xuất Word, Excel"]
        H3 --> H4["Người dùng tự nộp<br/>ghi mã và kết quả"]
    end
    Q1 -->|"Rồi"| G0
    B6 --> H1
    D4 --> H1
    D4 --> K["Kho tri thức"]
    K -.->|"Gói mới dùng lại<br/>sau khi kiểm tra lại"| H1
```

Hai nhánh sau khi gói đủ điều kiện chạy độc lập: **duyệt tham gia** là quyết định của từng gói, **duyệt kế hoạch** là quyết định của cả đội. Hồ sơ cần cả hai thì mới duyệt để nộp được, vì phải có kết quả chung đã kiểm tra cho gói đó.

## 2. Từng chặng

Bước 2 đến 6 của một gói mở trong khung bên phải, trang đang xem ở phía sau giữ nguyên.

| Chặng | Trang | Đầu vào | Kết quả | Xong khi |
|---|---|---|---|---|
| 1. Tìm gói | `#/discover` | Tin World Bank, CSV hoặc tự nhập | Gói được theo dõi | Đã bấm "Theo dõi" hoặc tự thêm |
| 2. Tải HSMT | `#/new/T1` | File PDF | Yêu cầu kèm câu gốc và số trang | Gói có danh sách yêu cầu |
| 3. Xác nhận | `#/confirm/T1` | Yêu cầu máy đọc | Yêu cầu đã được người kiểm tra | Không còn yêu cầu chờ xác nhận |
| 4. Xử lý thiếu sót | `#/fix/T1` | Yêu cầu chưa đạt | Cách bù, email, minh chứng mới | Mọi điều kiện bắt buộc đã đạt |
| 5. Lập danh sách việc | `#/decide/T1` | Yêu cầu của gói | Việc và giờ công của gói; T1–T3 có sẵn | Gói có danh sách việc |
| 6. Quyết định | `#/decide/T1` | Kết quả các bước trên | Duyệt tham gia, báo cáo | Đã duyệt tham gia |
| Tối ưu danh mục | `#/portfolio/plan` | Mọi gói đủ điều kiện, giờ của đội, tồn kho và sức lắp đặt | Gói đề xuất, lịch, 6 kiểm tra độc lập, khả năng giao hàng. Chưa duyệt đủ nhóm thì số là mô phỏng | Đã xác nhận danh mục: các gói được ghi nhận duyệt tham gia và hệ thống tự tìm nhóm việc |
| Gom việc | `#/portfolio/shared` | Yêu cầu của các gói được chọn | Nhóm việc kèm kiểm tra từng gói, việc còn thiếu giờ công | Đã duyệt nhóm và duyệt kế hoạch; còn cảnh báo thì phải ghi lý do |
| Thực hiện | `#/portfolio/work` | Kế hoạch đã duyệt | Kết quả chung, kiểm tra riêng từng gói | Mọi việc đã xác minh |
| Hoàn thiện hồ sơ | `#/bid/T1` | Yêu cầu, minh chứng, kết quả chung | Checklist, ma trận, bản nháp, báo giá | Đã duyệt để nộp |
| Kho tri thức | `#/knowledge` | Kết quả chung đã dùng cho ít nhất một gói | Kết quả dùng lại được | Không áp dụng |
| Bài học | `#/knowledge`, `#/bid/T1` | Kết quả thầu và ghi chú của người dùng | Ghi chú đọc lại được ở gói sau | Không áp dụng |
| Hiệu quả (trong Tổng quan) | `#/impact` | Dữ liệu của mọi chặng | Số liệu tổng hợp | Không áp dụng |

Thiếu giờ không chặn quyết định của từng gói; việc đó xử lý ở Tối ưu danh mục và Gom việc. Trang phân bổ nguồn lực (`#/resources/T1`) tính cả gói còn thiếu điều kiện và có ghi chú trên trang. Kế hoạch chính chỉ lấy gói đủ điều kiện; gói còn thiếu nằm trong kịch bản mô phỏng.

**Nhóm việc chưa duyệt thì chưa được tính tiết kiệm vào kế hoạch chính.** Số giờ ở trang phân bổ nguồn lực là mô phỏng, coi như mọi việc trùng đều làm chung.

Hệ thống ghép nhóm theo loại yêu cầu và sản phẩm chào. Câu chữ giống nhau chỉ để nêu cặp cần xem, không đủ để gom: ISO 9001 và ISO 27001 giống tới 95% nhưng là hai chứng chỉ khác nhau. Yêu cầu ngoài danh mục việc có sẵn thành việc mới và chờ người dùng nhập giờ, không tính là 0 giờ.

## 3. Ai quyết định việc gì

| Việc | Ai làm |
|---|---|
| Đọc HSMT, tìm việc trùng, soạn email, viết lại bản nháp, diễn đạt câu trả lời | AI đề xuất khi có khóa API |
| Đạt hay chưa đạt, kịp hạn, kiểm tra báo giá và hồ sơ | Luật |
| Chọn gói, phân công người | Bộ tối ưu CP-SAT |
| Xếp lịch theo ngày | Xếp lần lượt theo thứ tự phụ thuộc, chưa tối ưu |
| Xác nhận yêu cầu, duyệt kết quả, duyệt tham gia, duyệt kế hoạch, duyệt để nộp | Người |
| Nộp thầu | Người, ngoài hệ thống |

Vai đang dùng chọn một lần ở góc dưới menu, áp dụng cho mọi trang. Nhấn Ctrl K để tìm nhanh gói, trang hoặc tài liệu.

BidScale Copilot là cột bên phải ở mọi trang, mở sẵn khi vào web và thu gọn được; trên màn hẹp thì mở bằng nút "Hỏi Copilot". Copilot đổi phát hiện và câu gợi ý theo trang đang mở, còn hội thoại được giữ khi chuyển trang. Copilot chỉ đề xuất, người dùng bấm áp dụng thì dữ liệu mới đổi.

Mỗi phát hiện ghi nhóm (rủi ro, thiếu minh chứng, cần xác minh, cơ hội, đã xác minh), mức chắc chắn, nguồn kèm số trang và việc nên làm. Bấm vào nguồn để mở trang gốc với câu trích được tô sáng. Bấm vào ô số ở đầu Copilot để lọc theo nhóm. Trang Tổng quan có bốn ô tóm tắt: rủi ro lớn nhất, thiếu minh chứng, sẵn sàng dự thầu và việc nên xử lý trước.

**Trong bản quay demo chưa có khóa API.** Email, việc trùng, bản viết lại và câu trả lời gợi ý của T1–T3 là nội dung viết sẵn trong `demo/data/ai_demo.json`, giao diện gắn nhãn "Demo soạn sẵn". Ngoài kịch bản đó, hệ thống dùng luật và mẫu.

## 4. Trạng thái hồ sơ

```mermaid
stateDiagram-v2
    state "Chưa tạo" as NONE
    state "Đang chuẩn bị" as PREP
    state "Chờ duyệt" as REVIEW
    state "Sẵn sàng nộp" as READY
    state "Cần duyệt lại" as STALE
    state "Đã nộp" as DONE
    [*] --> NONE
    NONE --> PREP: Tạo hồ sơ
    PREP --> REVIEW: Hết mục chặn
    REVIEW --> PREP: Phát sinh lỗi
    REVIEW --> READY: Người duyệt
    READY --> STALE: Sửa hồ sơ hoặc dữ liệu đổi
    STALE --> READY: Hết lỗi và duyệt lại
    READY --> DONE: Ghi mã xác nhận nộp
```

Hồ sơ chỉ duyệt được khi mọi mục sau đạt:
- Đã duyệt tham gia ở bước 6 và đủ điều kiện bắt buộc.
- Mọi phần bắt buộc đã có người kiểm tra cho gói này. Có minh chứng thôi thì chưa đủ.
- Bản nháp không còn chỗ trống và khớp dữ liệu mới nhất.
- Báo giá đúng số lượng, thành tiền, tổng giá, thời gian bảo hành và hiệu lực hồ sơ.

Mục **chưa kiểm tra** cũng chặn duyệt như mục lỗi.

## 5. Khi dữ liệu thay đổi

| Thay đổi | Hệ thống làm gì |
|---|---|
| Sửa yêu cầu, đổi sản phẩm chào, đổi minh chứng đang dùng | Hủy duyệt tham gia, đối chiếu lại |
| Minh chứng có bản mới | Kết quả chung dùng bản cũ thành "Hết hiệu lực", phải tạo và kiểm tra lại |
| Yêu cầu, minh chứng, sản phẩm hoặc hạn nộp của một nhóm việc đổi sau khi duyệt nhóm | Nhóm hết hiệu lực, không được tính vào kế hoạch cho tới khi duyệt lại |
| Gói, minh chứng, giờ công hoặc khả năng giao hàng đổi sau khi duyệt kế hoạch | Báo cần duyệt lại kế hoạch |
| Sửa hồ sơ sau khi duyệt | Chuyển sang "Cần duyệt lại" |
| Dữ liệu đổi sau khi nộp | Hồ sơ đã nộp giữ nguyên |

## 6. Kịch bản demo T1–T3

| | T1 | T2 | T3 |
|---|---|---|---|
| Ban đầu | Đủ điều kiện | ISO 27001 hết hạn | Thiếu giấy ủy quyền của hãng |
| Cách bù | Không cần | Gia hạn, ước tính 14 ngày | Xin hãng, ước tính 7 ngày |
| Sau khi bù | Đủ điều kiện | Đủ điều kiện | Đủ điều kiện |

Khi cả ba đủ điều kiện, làm riêng chỉ kịp T1 và T2. Duyệt 5 nhóm việc chung rồi thì kịp cả ba, tổng giờ công từ 90 còn 66,5 giờ. Đây là giờ giả định, chưa phải số đo thực tế.

Phần "Khám phá demo nhanh" ở cuối trang Tổng quan có 4 nút dựng sẵn, mỗi nút xóa dữ liệu hiện tại rồi chạy tới một mốc:
1. T2, T3 đã đủ điều kiện.
2. Đã duyệt kế hoạch.
3. Đã làm xong việc.
4. Đã có hồ sơ; T1 cố ý có báo giá sai để thấy hệ thống chặn.

## 7. Giới hạn hiện tại

- HSMT T1–T3, dữ liệu công ty và đơn giá đều là giả lập.
- Chưa có đăng nhập; quyền theo vai được chọn ở góc dưới menu.
- Chưa xử lý HSMT sửa đổi.
- Khả năng giao hàng dùng số giả lập và coi như các gói ký hợp đồng cùng ngày. Hệ thống cảnh báo, chưa tự đổi gói được chọn theo khả năng giao.
- Đổi giờ của đội sau khi duyệt chưa làm kế hoạch hết hiệu lực.
- Bộ đọc theo mẫu câu bỏ sót nhiều cách diễn đạt lạ. Số đo ở [TEST_V3.md](TEST_V3.md).
