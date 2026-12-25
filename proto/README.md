# Hợp đồng gRPC (Round 2)

[ai_worker.proto](ai_worker.proto) là hợp đồng giữa backend (A) và worker (B). Ghi chú trong file là một phần của hợp đồng. Sửa file này thì cả A và B cùng duyệt.

Hiện có 4 RPC của luồng chính. Ba RPC còn lại trong SDD (`ExtractDocument`, `GenerateDraft`, `EmbedTexts`) thêm khi có tính năng dùng tới; thêm RPC mới không làm hỏng bên đang chạy.

## Sinh code

```bash
# Node.js, chạy trong backend/
npm run proto:gen

# Python, chạy trong ai-worker/
uv run --with grpcio-tools python -m grpc_tools.protoc -I ../proto \
  --python_out=. --pyi_out=. --grpc_python_out=. ../proto/ai_worker.proto
```

Chưa có worker thật thì chạy `npm run worker:fake` trong `backend/`, nghe ở `127.0.0.1:50051`.

## Mã thuộc tính

`Constraint.attribute` và `CapabilityAttribute.attribute` dùng chung một bộ mã. Rule Engine chỉ so sánh khi mã và đơn vị giống hệt nhau.

| Mã | Ý nghĩa | Phép so | Đơn vị |
|---|---|---|---|
| `business_registration` | Đăng ký doanh nghiệp | `EXISTS` | |
| `iso_9001`, `iso_27001` | Chứng chỉ ISO | `EXISTS` | |
| `financial_report` | Báo cáo tài chính | `EXISTS` | |
| `annual_revenue` | Doanh thu bình quân năm | `GTE` | `tỷ VND` |
| `similar_contract` | Giá trị hợp đồng tương tự | `GTE` | `tỷ VND` |
| `manufacturer_authorization` | Ủy quyền của nhà sản xuất | `EXISTS` | |
| `ram`, `ssd` | Dung lượng | `GTE` | `GB` |
| `warranty` | Bảo hành | `GTE` | `tháng` |
| `energy_label` | Chứng nhận tiết kiệm năng lượng | `EXISTS` | |

Worker tự quy đổi về đơn vị trong bảng (1 TB thành 1024 GB). Cần mã mới thì thêm vào bảng này trước.

## Tính giờ việc dùng chung

| Số gói được chọn đang dùng việc | Số phút |
|---:|---|
| 0 | 0 |
| 1 | `work_minutes` |
| Từ 2 | `work_minutes` + tổng `review_minutes` của các gói được chọn |

Khác với `demo/engine/solver.py`: bản demo vẫn cộng phút kiểm tra khi chỉ còn 1 gói.

Bộ mẫu phải ra: tắt dùng chung 3600 phút (T1, T2); bật dùng chung 3990 phút (cả 3 gói); NV4 còn 23 giờ thì 2960 phút (T1, T2) và T3 thiếu `tech` 1440 so với 1380.
