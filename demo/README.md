# Demo BidScale AI

Bản demo cho video nộp ngày 26/12. Tính năng và tiêu chí nghiệm thu: [DEMO_FEATURES.md](../docs/demo/DEMO_FEATURES.md).

## Chạy

Cần `uv`, Node.js và `make`.

```bash
make setup   # lần đầu
make setup-ocr   # chỉ khi HSMT có trang scan: thêm PaddleOCR-VL, tải vài GB
make dev     # phát triển: http://localhost:5173
make start   # quay video: http://localhost:8000
make ai-check # gọi AI thật, xem mục Nối AI
make test    # nghiệm thu 3 kịch bản, luật và luồng chặn lỗi
```

## Ai giữ phần nào

| Thư mục | Người | Nội dung |
|---|---|---|
| `app/server/` | A | API (`main.py`), luồng tải file và phân tích (`workflow.py`), trạng thái trong bộ nhớ (`state.py`) |
| `app/web/` | A | Giao diện React;  chữ ở `text.ts`, luật khuyến nghị ở `decision.ts` |
| `engine/rules.py` | B | Luật Đạt / Chưa đạt / Chưa xác minh, danh sách lỗi |
| `engine/solver.py` | B | Chọn danh mục bằng CP-SAT |
| `engine/extract/` | B | Đọc PDF (trang scan qua PaddleOCR-VL), gọi AI, kiểm tra trích dẫn |
| `engine/match.py` | B | Ghép yêu cầu với minh chứng cùng thuộc tính |
| `engine/patterns.py` | A | Đọc HSMT và tài liệu công ty theo mẫu câu, dùng khi chưa có AI |
| `engine/copilot.py` | A | Trợ lý demo: nhận dạng câu hỏi theo từ khóa, trả lời từ dữ liệu thật |
| `data/` | B | Dữ liệu demo |
| `data/samples/` | A | PDF giả lập để thử luồng tải file |

## Luồng chính

Phân tích hồ sơ mới → chọn hoặc tạo gói → tải HSMT → chọn tài liệu công ty → chạy 8 bước → xác nhận yêu cầu → xử lý rủi ro → hỏi trợ lý → xuất báo cáo.

Giao diện gọi `POST /api/analyses/{id}/step` cho từng bước. Mỗi bước chạy rất nhanh nên giao diện giữ ít nhất 0,5 giây để đọc kịp.

| Phần | Chạy thật | Soạn sẵn hoặc thay thế tạm |
|---|---|---|
| Tải file, đọc chữ PDF, kiểm tra câu gốc đúng trang | Có | |
| Kết luận Đạt / Chưa đạt, rủi ro, chọn gói, phân công | Có | |
| Báo cáo PDF (qua hộp thoại in), Excel | Có | |
| Trích xuất yêu cầu | AI đọc, khi có khóa | Không có khóa: phát lại, mẫu câu, hoặc yêu cầu soạn sẵn của T1–T3 |
| Tìm việc trùng | AI đề xuất, khi có khóa | Không có khóa: ghép theo loại yêu cầu. Trước khi bấm tìm: danh sách soạn sẵn |
| Ghép minh chứng | Theo loại tài liệu với file tải lên | T1–T3 dùng kết quả ghép soạn sẵn |
| Trợ lý AI | Tra dữ liệu thật | Chưa có mô hình ngôn ngữ |

## Nối AI

AI làm hai việc: đọc HSMT thành yêu cầu (`engine/extract/provider.py`) và tìm việc trùng giữa các gói (`engine/reuse.py`). Cả hai gọi chung `engine/llm.py`, dùng API kiểu OpenAI nên đổi được giữa Gemini, Qwen và dịch vụ khác.

1. Lấy khóa miễn phí ở https://aistudio.google.com/apikey.
2. Chép `.env.example` thành `.env`, điền `AI_API_KEY`. Không cần khởi động lại server.
3. Chạy `make ai-check`: gọi AI thật với 3 HSMT giả lập, so với yêu cầu soạn sẵn và lưu kết quả.

- **AI không tự kết luận.** Câu gốc phải có thật trên đúng trang, mã yêu cầu phải có thật, và người dùng duyệt trước khi kết quả được tính.
- **Phát lại:** mỗi câu trả lời được lưu trong `data/ai_cache/` (không lên git). Khi mất mạng hoặc hết lượt, cùng một đầu vào sẽ dùng lại câu trả lời đã lưu, có ghi giờ lưu. Đặt lại dữ liệu không xóa kho này.
- **Dự phòng:** không có khóa và không có bản lưu thì dùng dữ liệu soạn sẵn hoặc mẫu câu. Giao diện ghi rõ lý do.
- **Dữ liệu gửi đi:** văn bản HSMT được gửi tới nhà cung cấp AI. Gói miễn phí của Gemini có thể dùng nội dung này để cải thiện sản phẩm, nên chỉ dùng hồ sơ giả lập hoặc công khai.
- **VNPT AI:** viết `VNPTProvider` trong `engine/extract/provider.py`, rồi đặt `AI_PROVIDER=vnpt`.
- **Trợ lý:** vẫn theo từ khóa. Muốn dùng AI thì thay `engine/copilot.py:answer`, giữ nguyên dạng trả về của `POST /api/copilot`.

## Còn phải làm

- **B:** đo độ chính xác trích xuất trên HSMT thật.
- **B:** thay 3 HSMT giả lập trong `data/` bằng HSMT thật và đặt `is_synthetic: false`. Không sửa câu gốc của HSMT thật.
- **A:** kiểm tra ở 1920×1080, phóng 125% trước khi quay.
- Chưa hỗ trợ: DOCX, lưu dữ liệu lâu dài, đăng nhập và phân quyền, tự lập giờ công cho gói mới.

Yêu cầu lấy từ trang scan luôn có nhãn "Cần xem lại": OCR có thể đọc sai số hoặc dấu, phải soát với ảnh gốc trong PDF.

Sửa `requirements.json` hoặc `company.json` thì chạy `uv run python -m engine.match` để ghép lại `matches.json`. Hai file này phải dùng chung tên `attribute` và đơn vị (`GB`, `tháng`, `tỷ VND`).

Khởi động lại server hoặc bấm "Đặt lại dữ liệu" sẽ xóa file đã tải, lần phân tích và mọi xác nhận. Sửa file trong `data/` xong cũng bấm nút này để nạp lại.
