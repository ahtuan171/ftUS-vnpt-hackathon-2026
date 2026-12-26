# AI worker (Round 2)

Người giữ: B. Python gRPC theo [ai_worker.proto](../proto/ai_worker.proto), không giữ trạng thái, không ghi thẳng vào cơ sở dữ liệu. Worker chỉ đề xuất; Rule Engine ở backend mới kết luận Đạt hay Chưa đạt.

## Chạy

Cần `uv`. Key AI đặt trong `demo/.env` (xem [demo/.env.example](../demo/.env.example)).

```bash
cd ai-worker
uv run --env-file ../demo/.env python server.py   # nghe ở 127.0.0.1:50051, thay cho `npm run worker:fake`
uv run pytest                                     # không gọi AI, không tốn tiền
```

Đổi cổng bằng biến `WORKER_ADDRESS`, giống backend. HSMT có trang scan thì cài thêm OCR: `uv sync --group ocr` (vài GB vì kèm PyTorch).

Sửa file `.proto` thì sinh lại code: `uv run python -m grpc_tools.protoc -I ../proto --python_out=. --pyi_out=. --grpc_python_out=. ../proto/ai_worker.proto`

## Bốn chức năng

| File | RPC | Cách làm | Gọi AI |
|---|---|---|---|
| `services/extract.py` | `ExtractRequirements` | Đọc chữ hoặc OCR, LLM tách yêu cầu và hạn nộp, code kiểm tra trích dẫn và đổi đơn vị | Có |
| `services/match.py` | `MatchCapabilities` | Cùng mã thuộc tính thì ghép bằng luật; yêu cầu không có mã mới hỏi AI | Khi cần |
| `services/cluster.py` | `ClusterRequirements` | Gom theo mã thuộc tính, vì backend chỉ cho dùng chung việc khi so được điều kiện | Không |
| `services/solver.py` | `OptimizePortfolio` | CP-SAT chọn gói và người theo kỹ năng, giờ trống, hạn nộp từng gói | Không |

Phần đọc PDF, OCR, gọi LLM và đổi đơn vị dùng thẳng code trong [demo/engine/extract/](../demo/engine/extract/).

## Mã lỗi

| Mã gRPC | Khi nào | Backend |
|---|---|---|
| `INVALID_ARGUMENT` | File hỏng, dữ liệu gửi sang sai | Báo lỗi ngay |
| `UNAVAILABLE` | Mạng lỗi hoặc dịch vụ AI quá tải | Tự thử lại |
| `FAILED_PRECONDITION` | Chưa có key, hết tiền, AI trả sai mẫu, chưa cài OCR | Báo lỗi ngay |

Ghép năng lực mà AI lỗi thì vẫn trả các cặp ghép bằng luật và ghi cảnh báo vào log.

## Chưa có

- `bbox` (tọa độ câu gốc trên trang) luôn để trống.
- Yêu cầu về nhân sự được xếp vào `EXPERIENCE` vì bộ loại của demo chưa có mục riêng.
- Solver chạy một luồng để cùng đầu vào ra cùng phân công. Từ khoảng 15 gói có thể hết 8 giây mà chưa chứng minh tối ưu, khi đó trả `FEASIBLE`.
- Việc chia cho AI hay người và viết nháp mới có ở demo, chưa có trong hợp đồng.
