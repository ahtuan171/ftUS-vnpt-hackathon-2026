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
make ai-demo # tạo lại câu trả lời viết sẵn cho kịch bản quay demo
make test    # nghiệm thu 3 kịch bản, luật và luồng chặn lỗi
make eval    # đo bộ đọc theo mẫu câu, không dùng AI
make samples # tạo lại file giả lập trong data/samples
```

## Ai giữ phần nào

| Thư mục | Người | Nội dung |
|---|---|---|
| `app/server/` | A | API (`main.py`), luồng tải file và phân tích (`workflow.py`), trạng thái (`state.py`), lưu xuống SQLite (`persist.py`), xử lý thiếu sót (`remedies.py`), danh mục tới hồ sơ (`delivery.py`), dựng sẵn kịch bản (`demo.py`) |
| `app/web/` | A | Giao diện React;  chữ ở `text.ts`, luật khuyến nghị ở `decision.ts` |
| `engine/rules.py` | B | Luật Đạt / Chưa đạt / Chưa xác minh, danh sách lỗi |
| `engine/solver.py` | B | Chọn danh mục bằng CP-SAT |
| `engine/extract/` | B | Đọc PDF (trang scan qua PaddleOCR-VL), gọi AI, kiểm tra trích dẫn |
| `engine/match.py` | B | Ghép yêu cầu với minh chứng cùng thuộc tính |
| `engine/discovery.py` | A | Lấy tin mời thầu từ World Bank hoặc CSV, lọc sơ bộ theo ngành hàng |
| `app/server/feed.py` | A | Kho tin mời thầu (SQLite), tự cập nhật mỗi 6 giờ |
| `engine/remedy.py` | A | Đề xuất cách bù điều kiện thiếu, tính kịp hạn, trạng thái đủ điều kiện |
| `engine/cluster.py` | A | Tách yêu cầu thành việc, tìm nhóm dùng chung, kiểm tra từng gói trong nhóm |
| `engine/planning.py` | A | Phân loại việc dùng chung, xếp lịch, kiểm tra độc lập kế hoạch |
| `engine/execution.py` | A | Kết quả chung, kiểm tra dùng được cho từng gói |
| `engine/bidfile.py` | A | Checklist, bản nháp, báo giá và các mục kiểm tra trước khi nộp |
| `engine/supply.py` | A | Cộng số lượng các gói, so với tồn kho, hàng về và sức lắp đặt |
| `engine/breakdown.py` | A | Gợi ý bước làm cho việc chưa có định mức, không đưa ra giờ |
| `engine/patterns.py` | A | Đọc HSMT và tài liệu công ty theo mẫu câu, dùng khi chưa có AI |
| `engine/assist.py` | A | Soạn email và viết lại bản nháp; bỏ bản AI thêm số liệu, địa chỉ hoặc làm mất nguồn |
| `engine/copilot.py` | A | Trợ lý demo: nhận dạng câu hỏi theo từ khóa, trả lời từ dữ liệu thật |
| `data/` | B | Dữ liệu demo |
| `data/samples/` | A | File giả lập để thử, sinh từ `engine/make_samples.py` |

## Luồng chính

Sơ đồ đầy đủ từ tìm gói tới kho tri thức: [WORKFLOW.md](../docs/demo/WORKFLOW.md).

Menu có 4 mục:

- **Tổng quan:** việc nên làm tiếp theo, các việc đang chờ, bảng gói đang theo dõi, số liệu hiệu quả và nút dựng sẵn kịch bản demo.
- **Cơ hội thầu:** gói đang theo dõi, tìm gói mới, tối ưu danh mục (`#/portfolio/plan`).
- **Không gian dự thầu:** ba bước Gom việc (`#/portfolio/shared`), Thực hiện (`#/portfolio/work`), Hoàn thiện hồ sơ (`#/bid/T1`). Kế hoạch được duyệt ở cuối bước Gom việc.
- **Năng lực công ty:** tài liệu, sản phẩm, nhân sự, kho tri thức.

Vai đang dùng chọn một lần ở góc dưới menu, áp dụng cho mọi trang. Nhấn Ctrl K để tìm nhanh gói, trang hoặc tài liệu.

Bấm vào một gói ở bất cứ đâu thì thông tin gói mở trong khung bên phải, trang đang xem ở phía sau giữ nguyên. Khung có bốn thẻ (Tổng quan, Yêu cầu và minh chứng, HSMT và tài liệu, Quyết định và báo cáo) và một nút cho việc tiếp theo ở cuối. Nhóm việc, công việc, tin thầu và tài liệu công ty cũng mở trong khung này. Bấm ra ngoài, nhấn Esc hoặc nút quay lại để đóng.

BidScale Copilot là cột bên phải ở mọi trang, thu gọn được. Mỗi gói đi qua 6 bước:

| Bước | Đường dẫn | Xong khi |
|---|---|---|
| 1 Tìm gói | `#/discover` | Đã bấm "Theo dõi" hoặc tự thêm gói |
| 2 Tải HSMT | `#/new/T1`, `#/run/<mã>` | Gói có danh sách yêu cầu |
| 3 Xác nhận | `#/confirm/T1` | Không còn yêu cầu nào chờ xác nhận |
| 4 Xử lý thiếu sót | `#/fix/T1` | Mọi điều kiện bắt buộc đã đạt |
| 5 Lập danh sách việc | `#/decide/T1` | Gói có việc và giờ công; T1–T3 có sẵn. Phân bổ giờ của đội xem ở `#/resources/T1` |
| 6 Quyết định | `#/decide/T1`, `#/report/T1` | Đã duyệt tham gia |

Khung **Trợ lý AI** (`app/web/src/Assist.tsx`) đứng cạnh khung gói thầu; màn hình hẹp hơn 1240px thì đè lên khung. Gói đang ở bước nào và việc cần làm tiếp được suy ra ở `app/web/src/steps.ts`.

Giao diện gọi `POST /api/analyses/{id}/step` cho từng công đoạn trong 8 công đoạn của bước 2. Mỗi công đoạn chạy rất nhanh nên giao diện giữ ít nhất 0,5 giây để đọc kịp.

| Phần | Chạy thật | Soạn sẵn hoặc thay thế tạm |
|---|---|---|
| Tải file, đọc chữ PDF, kiểm tra câu gốc đúng trang | Có | |
| Kết luận Đạt / Chưa đạt, rủi ro, chọn gói, phân công | Có | |
| Báo cáo PDF (qua hộp thoại in), Excel | Có | |
| Trích xuất yêu cầu | AI đọc, khi có khóa | Không có khóa: phát lại, mẫu câu, hoặc yêu cầu soạn sẵn của T1–T3 |
| Tìm việc trùng | AI đề xuất, khi có khóa | Không có khóa: ghép theo loại yêu cầu. Trước khi bấm tìm: danh sách soạn sẵn |
| Ghép minh chứng | Theo loại tài liệu với file tải lên | T1–T3 dùng kết quả ghép soạn sẵn |
| Soạn email bù điều kiện (bước 4), viết lại mục bản nháp | AI viết, khi có khóa | Không có khóa: dùng mẫu, có ghi nhãn |
| Trợ lý hỏi đáp | Luật tra dữ liệu, AI diễn đạt lại khi có khóa | Không có khóa: câu của luật. Nhận câu hỏi theo từ khóa |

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
| `cong-ty/*.pdf` | Mục Công ty, "Mở file" | 8 file gốc của 12 tài liệu công ty |

Sửa nội dung trong `engine/make_samples.py` rồi chạy `make samples` (cần phông Liberation Serif). Script dừng nếu bộ đọc theo mẫu câu hoặc `requirements.json` không còn khớp với PDF.

## Xử lý điều kiện còn thiếu

Bước 4 đề xuất cách bù cho từng yêu cầu chưa đạt. Toàn bộ do luật tính, không dùng AI.

- **Đề xuất không đổi kết luận.** Bấm "Nhận làm" chỉ ghi tiến độ. Yêu cầu chỉ thành Đạt khi có minh chứng mới và luật chạy lại.
- **Kịp hạn** tính tới mốc 3 ngày trước hạn nộp (`REVIEW_DAYS`). Chưa biết số ngày thì ghi "Chưa rõ", không coi là 0.
- **Trạng thái gói:** Đủ điều kiện, Có thể đủ nếu bổ sung, Chưa rõ, Không khả thi. Thiếu tài liệu là "Chưa rõ", không phải "Không khả thi".
- **Sản phẩm:** mỗi gói chào một sản phẩm, không ghép RAM của máy này với SSD của máy khác. Đổi sản phẩm thì khảo sát cấu hình và cam kết bảo hành phải làm riêng, nên giờ công tăng và phê duyệt cũ hết hiệu lực.
- Sản phẩm, đối tác, thời gian gia hạn nằm ở `data/catalog.json`. Số ngày là số giả định.

Bước 5 vẫn xét cả gói chưa đủ điều kiện. Kế hoạch chính ở tab "Tối ưu danh mục" chỉ lấy gói đã đủ điều kiện.

## Từ danh mục tới hồ sơ

| Trang | Làm gì |
|---|---|
| `#/portfolio/plan` | So làm chung với làm riêng, lịch dự kiến, 6 kiểm tra độc lập, duyệt kế hoạch |
| `#/portfolio/shared` | Tách việc, xem nhóm dùng chung, kiểm tra từng gói, sửa và duyệt nhóm. Nhóm chưa duyệt thì chưa tính vào kế hoạch |
| `#/portfolio/work` | Tạo kết quả chung một lần, duyệt, rồi kiểm tra riêng cho từng gói |
| `#/bid/T1` | Checklist, ma trận đáp ứng, bản nháp, báo giá, kiểm tra, duyệt để nộp, xuất Word và Excel |
| `#/knowledge` | Kết quả đã duyệt để dùng lại; mỗi lần dùng đều kiểm tra lại |
| `#/impact` | Số liệu hiệu quả và nút dựng sẵn kịch bản demo |

**Dựng nhanh để quay:** cuối trang "Hiệu quả" có 4 mốc. Mỗi mốc **xóa dữ liệu hiện tại**, rồi chạy các thao tác thật tới bước đó.

**Vài quy tắc cần nhớ khi trình bày:**

- Checklist có bốn mức: thiếu minh chứng, có minh chứng, đã làm, đã kiểm tra. Chỉ mức cuối mới tính là xong. Yêu cầu không có việc trong kế hoạch thì người dùng kiểm tra tay.
- Kế hoạch còn việc thiếu giờ công, hoặc chưa chắc giao được hàng, thì phải ghi lý do mới duyệt được.
- Việc dùng chung một phần có phần điều chỉnh riêng cho từng gói, đi kèm file Word của gói.
- Giờ thực tế tách thành làm, kiểm tra và sửa lại. Trang Hiệu quả để riêng giờ người dùng ghi và giờ giả lập.
- "Lợi nhuận nếu trúng" là số người dùng nhập, không phải dự đoán khả năng trúng.

Kết quả kiểm thử theo kế hoạch v3: [TEST_V3.md](../docs/demo/TEST_V3.md).

Phần đơn giản hóa hoặc giả lập:

- Tồn kho, hàng về mỗi tuần, sức lắp đặt (`data/catalog.json`) và lợi nhuận mẫu (`data/tenders.json`) là số giả lập.
- Bản nháp đầu và kết quả chung ghép theo mẫu từ minh chứng, không dùng AI.
- Đơn giá, nội dung chuyên gia và giờ thực tế trong kịch bản dựng sẵn là giả lập, có ghi nhãn.
- Lịch giả định 4 giờ mỗi người mỗi ngày (`DAY_MINUTES`), xếp lần lượt, không phải lịch tối ưu.
- Quyền theo vai được chọn ở góc dưới menu, chưa có đăng nhập.
- Hệ thống không nộp thầu. Mã xác nhận nộp do người dùng nhập.

## Tìm gói thầu

Trang "Tìm gói" lưu tin mời thầu trong `data/discovery.db` (SQLite, không lên git). Kho này không mất khi khởi động lại hay "Đặt lại dữ liệu"; gói đã bấm "Theo dõi" thì bị xóa khi đặt lại, như các gói khác.

- **World Bank:** API công khai, dữ liệu theo giấy phép CC BY 4.0. Server tự lấy khi khởi động nếu dữ liệu cũ hơn 6 giờ, hoặc bấm "Cập nhật ngay". Tin trùng mã thì cập nhật, tin bị gỡ ở nguồn thì ẩn. Đặt `DISCOVERY_SYNC=off` để tắt tự cập nhật.
- **Cổng đấu thầu quốc gia:** mỗi lượt tìm cần mã reCAPTCHA nên không lấy tự động. Tra cứu bằng tay rồi nhập CSV theo file mẫu trên trang; cột bắt buộc: Mã TBMT, Tên gói thầu, Hạn nộp.
- **Gợi ý:** so tên gói với mặt hàng, thị trường và số ngày còn lại, luôn kèm lý do. Tiêu chí mặc định ở `data/discovery_profile.json`, sửa được trên trang. Đạt hay chưa đạt chỉ có sau khi phân tích HSMT.

## Nối AI

AI làm năm việc: đọc HSMT thành yêu cầu (`engine/extract/provider.py`), tìm việc trùng giữa các gói (`engine/reuse.py`), soạn email, viết lại mục bản nháp và diễn đạt câu trả lời của trợ lý (`engine/assist.py`). Tất cả gọi chung `engine/llm.py`, dùng API kiểu OpenAI nên đổi được giữa Gemini, Qwen và dịch vụ khác.

1. Lấy khóa miễn phí ở https://aistudio.google.com/apikey.
2. Chép `.env.example` thành `.env`, điền `AI_API_KEY`. Không cần khởi động lại server.
3. Chạy `make ai-check`: gọi AI thật với 3 HSMT giả lập, so với yêu cầu soạn sẵn và lưu kết quả.

- **AI không tự kết luận.** Câu gốc phải có thật trên đúng trang, mã yêu cầu phải có thật, và người dùng duyệt trước khi kết quả được tính.
- **Phát lại:** mỗi câu trả lời được lưu trong `data/ai_cache/` (không lên git). Khi mất mạng hoặc hết lượt, cùng một đầu vào sẽ dùng lại câu trả lời đã lưu, có ghi giờ lưu. Đặt lại dữ liệu không xóa kho này.
- **Dự phòng:** không có khóa và không có bản lưu thì dùng dữ liệu soạn sẵn hoặc mẫu câu. Giao diện ghi rõ lý do.
- **Dữ liệu gửi đi:** văn bản HSMT, và khi bấm soạn email hoặc viết lại thì cả tên công ty, tên tài liệu và nội dung mục đó, được gửi tới nhà cung cấp AI. Gói miễn phí của Gemini có thể dùng nội dung này để cải thiện sản phẩm, nên chỉ dùng hồ sơ giả lập hoặc công khai.
- **VNPT AI:** viết `VNPTProvider` trong `engine/extract/provider.py`, rồi đặt `AI_PROVIDER=vnpt`.
- **Copilot:** `engine/copilot.py` nhận câu hỏi theo từ khóa và kết luận bằng luật, AI chỉ diễn đạt lại. Hỏi theo gói dùng `/api/copilot`, hỏi về cả kho tài liệu dùng `/api/copilot/company`.
- **Đoạn trích trong file gốc:** `engine/extract/locate.py` tìm câu trích và trả vị trí trên trang. Bấm vào nguồn ở thẻ hoặc trong Copilot sẽ mở đúng trang và tô sáng câu đó. Không tìm thấy thì giao diện báo rõ, không tô chỗ khác.
- **Phát hiện trên trang:** `app/web/src/insights.ts` suy ra từ kết quả của luật, không gọi AI, và mang nhãn "Tính bằng luật".
- **Câu trả lời viết sẵn cho demo:** `data/ai_demo.json`, dùng khi không gọi được AI và chưa có bản lưu. Đây không phải kết quả app gọi AI; API trả `by: preset` và giao diện gắn nhãn "Demo soạn sẵn". Chỉ khớp khi dữ liệu đúng như kịch bản T1–T3, còn lại dùng luật và mẫu. Nội dung nằm ở `app/make_ai_demo.py`.

## Đưa lên mạng

| Nơi | Chạy gì | Cấu hình |
|---|---|---|
| Render | Toàn bộ demo: API và giao diện, một container | [render.yaml](../render.yaml), [Dockerfile](Dockerfile) |
| Vercel (không bắt buộc) | Chỉ giao diện; `/api` được chuyển tiếp sang Render | [vercel.json](app/web/vercel.json) |

API không chạy trên Vercel được: trạng thái nằm trong bộ nhớ và SQLite, cần một tiến trình chạy liên tục.

1. **Render trước:** New → Blueprint → chọn repo này. `AI_API_KEY` để trống được.
2. Mở địa chỉ Render cấp. Nếu khác `https://bidscale-ftus.onrender.com` thì sửa `destination` trong `vercel.json` **trước khi** deploy Vercel, vì địa chỉ cũ có thể thuộc về người khác.
3. **Vercel:** Add New → Project → chọn repo, đặt Root Directory là `demo/app/web`.

Thử container trên máy:

```bash
docker build -t bidscale-demo . && docker run --rm -p 8000:8000 bidscale-demo
```

- **Chưa có đăng nhập, mọi người dùng chung một bộ dữ liệu.** Ai có link cũng sửa và đặt lại được. Chỉ dùng dữ liệu giả lập.
- **Gói miễn phí của Render** ngủ sau 15 phút không có truy cập, lần mở đầu sẽ chậm. Dữ liệu về ban đầu mỗi khi app khởi động lại.
- Container không có OCR nên bỏ qua trang scan.

## Còn phải làm

- **B:** đo độ chính xác trích xuất trên HSMT thật.
- **B:** thay 3 HSMT giả lập trong `data/` bằng HSMT thật và đặt `is_synthetic: false`. Không sửa câu gốc của HSMT thật.
- **A:** kiểm tra ở 1920×1080, phóng 125% trước khi quay.
- Chưa hỗ trợ: DOCX, đăng nhập và phân quyền, AI ước tính giờ công (giờ của gói mới do người dùng sửa từ định mức giả định).

Máy chưa chạy `make setup-ocr` thì trang scan bị bỏ qua, và bước "Đọc chữ trong PDF" nêu rõ là trang nào. File chỉ toàn trang scan thì bị từ chối.

Yêu cầu lấy từ trang scan luôn có nhãn "Cần xem lại": OCR có thể đọc sai số hoặc dấu, phải soát với ảnh gốc trong PDF.

Sửa `requirements.json` hoặc `company.json` thì chạy `uv run python -m engine.match` để ghép lại `matches.json`. Hai file này phải dùng chung tên `attribute` và đơn vị (`GB`, `tháng`, `tỷ VND`).

Trạng thái làm việc và file đã tải nằm trong `data/workspace.db` (không lên git), còn nguyên khi khởi động lại server. Bấm "Đặt lại dữ liệu" sẽ xóa hết và về dữ liệu mẫu. Sửa file trong `data/` xong phải bấm nút này để nạp lại.
