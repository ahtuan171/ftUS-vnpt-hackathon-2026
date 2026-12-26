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
make samples # tạo lại file giả lập trong data/samples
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
| `engine/discovery.py` | A | Lấy tin mời thầu từ World Bank hoặc CSV, lọc sơ bộ theo ngành hàng |
| `app/server/feed.py` | A | Kho tin mời thầu (SQLite), tự cập nhật mỗi 6 giờ |
| `engine/patterns.py` | A | Đọc HSMT và tài liệu công ty theo mẫu câu, dùng khi chưa có AI |
| `engine/copilot.py` | A | Trợ lý demo: nhận dạng câu hỏi theo từ khóa, trả lời từ dữ liệu thật |
| `data/` | B | Dữ liệu demo |
| `data/samples/` | A | File giả lập để thử, sinh từ `engine/make_samples.py` |

## Luồng chính

Menu có 4 mục: Việc cần làm, Tìm gói, Gói của tôi, Công ty. Mỗi gói đi qua 6 bước, thanh bước luôn hiện ở đầu trang của gói:

| Bước | Trang | Xong khi |
|---|---|---|
| 1 Tìm gói | `#/discover` | Đã bấm "Theo dõi" hoặc tự thêm gói |
| 2 Tải HSMT | `#/new/T1`, `#/run/<mã>` | Gói có danh sách yêu cầu |
| 3 Xác nhận | `#/confirm/T1` | Không còn yêu cầu nào chờ xác nhận |
| 4 Xử lý thiếu sót | `#/fix/T1` | Mọi điều kiện bắt buộc đã đạt |
| 5 Xếp nguồn lực | `#/resources/T1` | Đội đủ giờ; gói chưa có giờ công thì bỏ qua được |
| 6 Quyết định | `#/decide/T1`, `#/report/T1` | Đã phê duyệt |

Trợ lý AI là nút trên thanh bước (`#/copilot/T1`). Gói đang ở bước nào và việc cần làm tiếp được suy ra ở `app/web/src/steps.ts`.

Giao diện gọi `POST /api/analyses/{id}/step` cho từng công đoạn trong 8 công đoạn của bước 2. Mỗi công đoạn chạy rất nhanh nên giao diện giữ ít nhất 0,5 giây để đọc kịp.

| Phần | Chạy thật | Soạn sẵn hoặc thay thế tạm |
|---|---|---|
| Tải file, đọc chữ PDF, kiểm tra câu gốc đúng trang | Có | |
| Kết luận Đạt / Chưa đạt, rủi ro, chọn gói, phân công | Có | |
| Tự chọn người làm từng việc ở bước 5, máy xếp phần còn lại | Có, mất khi tải lại trang | |
| Báo cáo PDF (qua hộp thoại in), Excel | Có | |
| Trích xuất yêu cầu | AI đọc, khi có khóa | Không có khóa: phát lại, mẫu câu, hoặc yêu cầu soạn sẵn của T1–T3 |
| Tìm việc trùng | AI đề xuất, khi có khóa | Không có khóa: ghép theo loại yêu cầu. Trước khi bấm tìm: danh sách soạn sẵn |
| Ghép minh chứng | Theo loại tài liệu với file tải lên | T1–T3 dùng kết quả ghép soạn sẵn |
| Chia việc xử lý thiếu sót | AI đề xuất việc và viết nháp, luật chọn AI hay người làm | Không có khóa: mỗi thiếu sót thành một việc cho người |
| Trợ lý AI | Tra dữ liệu thật | Chưa có mô hình ngôn ngữ |

## File giả lập để thử

Mọi tên, mã và số liệu đều bịa; mỗi trang PDF ghi rõ là tài liệu giả lập. Tất cả nằm trong `data/samples/`.

| File | Dùng ở | Kết quả đúng |
|---|---|---|
| `goi-thau_gia-lap.csv` | Bước 1, "Nhập CSV" | 8 gói: 3 nên xem, 3 cần cân nhắc, 2 ngoài ngành hàng |
| `goi-thau-loi_gia-lap.csv` | Bước 1, "Nhập CSV" | Bị từ chối, nêu rõ dòng 2 và dòng 3 sai gì |
| `HSMT_T1`, `HSMT_T2`, `HSMT_T3` | Bước 2, gói mẫu | 8, 10, 9 yêu cầu |
| `HSMT_GL-2026-001` | Bước 2, gói cùng mã trong CSV | 9 yêu cầu, công ty đạt đủ điều kiện bắt buộc |
| `HSMT_GL-2026-002` | Bước 2, gói cùng mã trong CSV | 9 yêu cầu, chưa đạt 5: ISO 27001, doanh thu, hợp đồng, RAM, SSD |
| `giay-uy-quyen`, `iso27001-moi` | Bước 4, "Bổ sung tài liệu" | Gỡ điều kiện chặn của T3 và T2 |
| `cong-ty/*.pdf` | Mục Công ty, "Mở file" | 7 file gốc của 9 tài liệu công ty |

Sửa nội dung trong `engine/make_samples.py` rồi chạy `make samples` (cần phông Liberation Serif). Script dừng nếu bộ đọc theo mẫu câu hoặc `requirements.json` không còn khớp với PDF.

## Tìm gói thầu

Trang "Tìm gói" lưu tin mời thầu trong `data/discovery.db` (SQLite, không lên git). Kho này không mất khi khởi động lại hay "Đặt lại dữ liệu"; gói đã bấm "Theo dõi" thì vẫn nằm trong bộ nhớ như các gói khác.

- **World Bank:** API công khai, dữ liệu theo giấy phép CC BY 4.0. Server tự lấy khi khởi động nếu dữ liệu cũ hơn 6 giờ, hoặc bấm "Cập nhật ngay". Tin trùng mã thì cập nhật, tin bị gỡ ở nguồn thì ẩn. Đặt `DISCOVERY_SYNC=off` để tắt tự cập nhật.
- **Cổng đấu thầu quốc gia:** mỗi lượt tìm cần mã reCAPTCHA nên không lấy tự động. Tra cứu bằng tay rồi nhập CSV theo file mẫu trên trang; cột bắt buộc: Mã TBMT, Tên gói thầu, Hạn nộp.
- **Gợi ý:** so tên gói với mặt hàng, thị trường và số ngày còn lại, luôn kèm lý do. Tiêu chí mặc định ở `data/discovery_profile.json`, sửa được trên trang. Đạt hay chưa đạt chỉ có sau khi phân tích HSMT.

## Nối AI

AI làm ba việc: đọc HSMT thành yêu cầu (`engine/extract/provider.py`), tìm việc trùng giữa các gói (`engine/reuse.py`), chia việc xử lý thiếu sót và viết nháp (`engine/triage.py`). Tất cả gọi chung `engine/llm.py`, dùng API kiểu OpenAI nên đổi được giữa Gemini, Qwen và dịch vụ khác.

1. Lấy khóa miễn phí ở https://aistudio.google.com/apikey.
2. Chép `.env.example` thành `.env`, điền `AI_API_KEY`. Dùng Claude qua OpenRouter thì đặt `AI_PROVIDER=openrouter` và `OPENROUTER_API_KEY`. Không cần khởi động lại server.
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
- Chưa hỗ trợ: DOCX, lưu dữ liệu lâu dài, đăng nhập và phân quyền, giờ công riêng cho từng gói mới (đang dùng chung định mức giả định của gói mẫu).

Máy chưa chạy `make setup-ocr` thì trang scan bị bỏ qua, và bước "Đọc chữ trong PDF" nêu rõ là trang nào. File chỉ toàn trang scan thì bị từ chối.

Yêu cầu lấy từ trang scan luôn có nhãn "Cần xem lại": OCR có thể đọc sai số hoặc dấu, phải soát với ảnh gốc trong PDF.

Sửa `requirements.json` hoặc `company.json` thì chạy `uv run python -m engine.match` để ghép lại `matches.json`. Hai file này phải dùng chung tên `attribute` và đơn vị (`GB`, `tháng`, `tỷ VND`).

Khởi động lại server hoặc bấm "Đặt lại dữ liệu" sẽ xóa file đã tải, lần phân tích và mọi xác nhận. Sửa file trong `data/` xong cũng bấm nút này để nạp lại.
