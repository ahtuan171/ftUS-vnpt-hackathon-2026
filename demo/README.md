# Demo BidScale AI

Bản demo cho video nộp ngày 26/12. Tính năng và tiêu chí nghiệm thu: [DEMO_FEATURES.md](../docs/demo/DEMO_FEATURES.md).

## Chạy

Cần `uv`, Node.js 20.19 trở lên và `make`.

```bash
make setup   # lần đầu
make setup-ocr   # chỉ khi HSMT có trang scan: thêm PaddleOCR-VL, tải vài GB
make dev     # phát triển: http://localhost:5173
make start   # quay video: http://localhost:8000
make test    # nghiệm thu 3 kịch bản, luật và luồng chặn lỗi
```

## Trích xuất bằng AI

Chép `.env.example` thành `.env`, điền `OPENROUTER_API_KEY`, rồi chạy lại `make dev`. Văn bản HSMT được gửi tới OpenRouter, nên chỉ dùng HSMT công khai.

Chạy trước một HSMT để soát tay (in thời gian, token và chi phí, không ghi vào `data/`):

```bash
uv run --env-file .env python -m engine.extract.pipeline HSMT_T1.pdf --tender T1 > T1.json
```

Nút "Chia việc bằng AI" ở tab BidWin gửi thiếu sót và minh chứng của công ty giả lập tới OpenRouter. Chạy bằng dòng lệnh:

```bash
uv run --env-file .env python -m engine.triage --tender T2
```

## Ai giữ phần nào

| Thư mục | Người | Nội dung |
|---|---|---|
| `app/server/` | A | API, trạng thái trong bộ nhớ, xuất XLSX |
| `app/web/` | A | Giao diện React, 4 tab |
| `engine/rules.py` | B | Luật Đạt / Chưa đạt / Chưa xác minh, danh sách lỗi |
| `engine/solver.py` | B | Chọn danh mục bằng CP-SAT |
| `engine/extract/` | B | Đọc PDF (trang scan qua PaddleOCR-VL), gọi AI, kiểm tra trích dẫn |
| `engine/match.py` | B | Ghép yêu cầu với minh chứng cùng thuộc tính |
| `engine/triage.py` | B | Chia việc cho các thiếu sót, chọn AI hay người làm, viết nháp |
| `data/` | B | Dữ liệu demo |

## Còn phải làm

- **B:** chạy provider OpenRouter trên HSMT thật và soát tay kết quả. VNPT thêm vào `engine/extract/provider.py` khi có quyền API.
- **B:** thay 3 HSMT giả lập trong `data/` bằng HSMT thật và đặt `is_synthetic: false`. Không sửa câu gốc của HSMT thật.
- **A:** kiểm tra ở 1920×1080, phóng 125% trước khi quay.

Yêu cầu lấy từ trang scan luôn có nhãn "Cần xem lại": OCR có thể đọc sai số hoặc dấu, phải soát với ảnh gốc trong PDF.

Sửa `requirements.json` hoặc `company.json` thì chạy `uv run python -m engine.match` để ghép lại `matches.json`. Hai file này phải dùng chung tên `attribute` và đơn vị (`GB`, `tháng`, `tỷ VND`).

Sửa file trong `data/` xong thì bấm "Đặt lại" trên giao diện để nạp lại.
