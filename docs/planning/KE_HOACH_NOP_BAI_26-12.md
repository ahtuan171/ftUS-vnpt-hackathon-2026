# BidScale AI: kế hoạch nộp bài trước 18h ngày 26/12

**Mục tiêu:** nộp lúc **16:30**, còn 1,5 giờ dự phòng.
**Sản phẩm nộp:** slide song ngữ Việt–Anh, video demo khoảng 3 phút.
**Nguyên tắc:** demo nhỏ nhưng chạy thật. Bản này thay cho plan 4 tuần đến khi nộp xong; plan 4 tuần dùng cho Round 2.

> **Kiểm tra ngay trong thể lệ (C, trước 17:30):** giới hạn thời lượng video, định dạng và số trang slide, cách nộp (file hay link), có bắt buộc song ngữ cả video không.

## 1. Phân công

Mỗi người giữ một phần riêng để không phải chờ hay sửa chung file.

| Người | Phần chính | Slide phụ trách |
|---|---|---|
| **A** | App demo (toàn bộ giao diện và API) | 7, 13, 14, 15, 16 |
| **B** | Trích xuất, đối chiếu, solver; xuất kết quả ra JSON | 8, 9, 10, 11, 12, 17 |
| **C** | Ghép và thiết kế slide, kịch bản, quay dựng video, nộp bài | 1, 2, 3, 4, 5, 6, 18 |

## 2. Phạm vi demo

Chi tiết từng màn hình, dữ liệu mẫu, API và tiêu chí nghiệm thu: [DEMO_FEATURES.md](../demo/DEMO_FEATURES.md).

**Công nghệ demo:** FastAPI + một trang React, dữ liệu JSON, chạy trên máy A. Không dùng Node.js, PostgreSQL, gRPC, đăng nhập. Slide 13 ghi rõ đâu là kiến trúc mục tiêu, đâu là phần đã chạy.

| Màn hình | Phải có |
|---|---|
| **1. Trích xuất** | Danh sách yêu cầu của 3 HSMT, mỗi yêu cầu có số trang và câu trích dẫn |
| **2. BidExpand** | Đạt / Chưa đạt / Chưa xác minh, kèm minh chứng. Có ít nhất 1 chứng chỉ hết hạn |
| **3. BidScale** | Việc dùng chung giữa 3 gói, giờ trước và sau, thanh kéo số giờ để solver chọn lại danh mục |
| **4. BidWin** | Bảng đáp ứng, 1 lỗi nghiêm trọng chặn nút "Sẵn sàng nộp", xuất XLSX |

**Dữ liệu:** 3 HSMT CNTT công khai có yêu cầu trùng nhau, và 1 công ty giả lập có 5 nhân sự. Màn hình luôn hiện nhãn "Dữ liệu công ty giả lập".

**Giao ước giữa A và B, chốt lúc 17:30:** theo mục 4 và 5 của [DEMO_FEATURES.md](../demo/DEMO_FEATURES.md). B gửi bản mẫu các file JSON trước 18:30 để A dựng giao diện ngay.

## 3. Lịch

### Tối 25/12

| Giờ | A | B | C |
|---|---|---|---|
| 16:30–17:30 | Cả nhóm: chốt phạm vi, giao ước JSON, chọn 3 HSMT | | Đọc lại thể lệ |
| 17:30–20:00 | Khung app, màn hình 1 và 2 với JSON mẫu | Thử VNPT API (tối đa 90 phút), trích xuất HSMT đầu tiên | Slide 2–5: số liệu có nguồn |
| 20:00–22:00 | Màn hình 3, nối `/optimize` | Solver chạy, trích xuất 2 HSMT còn lại | Slide 1, 6, 18; chọn mẫu thiết kế |
| **22:00** | **Mốc 1: app chạy hết 4 màn hình bằng JSON, solver trả kết quả thật** | | |
| 22:00–00:30 | Màn hình 4, xuất XLSX | Đối chiếu, soát tay kết quả, slide 8–12 | Ghép slide, chốt lời thoại video |

### Ngày 26/12

| Giờ | A | B | C |
|---|---|---|---|
| 07:30–09:30 | Sửa lỗi, slide 7, 13–16 | Ghi số đo thật, slide 12, 17 | Dịch EN, chỉnh thiết kế |
| **09:30** | **Mốc 2: khóa app, không thêm tính năng** | | |
| 09:30–11:30 | Quay màn hình cùng C, ít nhất 2 lượt | Soát số liệu giữa slide và app | Quay, thu giọng |
| 11:30–14:00 | Chèn ảnh app vào slide | Soát phần tech và bản EN | Dựng video, phụ đề |
| **14:00** | **Mốc 3: khóa slide và video bản đầu** | | |
| 14:00–15:30 | Cả nhóm soát theo mục 6 và sửa | | |
| 15:30–16:30 | Kiểm tra link bằng cửa sổ ẩn danh | Đọc lại lần cuối | Xuất file, **nộp lúc 16:30** |

## 4. Khi bị trễ

| Thời điểm | Nếu | Thì |
|---|---|---|
| 19:30 | Chưa gọi được VNPT API | Dùng LLM khác, ghi rõ trên slide "tích hợp VNPT qua adapter, đang chờ quyền API" |
| 22:00 | Trích xuất chưa ổn | Chỉ chạy tự động 1 HSMT, 2 bộ còn lại nhập tay và ghi rõ |
| 22:00 | App chưa đủ 4 màn hình | Bỏ xuất XLSX, gộp màn hình 4 thành bảng tĩnh từ `matches.json` |
| 09:30 | App vẫn lỗi | Quay các màn hình chạy được, phần còn lại dùng ảnh thiết kế có nhãn "Mockup" |
| 14:00 | Video chưa xong | Bỏ hiệu ứng, dùng một lượt quay liền kèm phụ đề |

Không cắt màn hình 3. Đây là điểm khác biệt của sản phẩm.

## 5. Slide: 18 trang

Rút từ dàn ý 35 trang. Phần còn lại vào phụ lục nếu kịp.

| # | Nội dung | Tiêu chí | Người |
|---:|---|---|---|
| 1 | Tóm tắt: vấn đề, giải pháp, tác động | 1.1 | C |
| 2 | Bối cảnh, TAM–SAM–SOM có nguồn và cách tính | 1.1, 2.2 | C |
| 3 | Khách hàng mục tiêu, người dùng chính | 1.2 | C |
| 4 | Phễu đấu thầu, 3 vấn đề, bằng chứng | 1.3 **(10đ)** | C |
| 5 | So sánh đối thủ và cách làm thủ công | 3.1, 3.2 | C |
| 6 | Giải pháp: BidExpand, BidScale, BidWin | 2.1 | C |
| 7 | Luồng sử dụng, ảnh app, link video | 5.1 | A |
| 8 | Vì sao cần AI; mỗi công nghệ: lý do, giới hạn, dự phòng | 4.1, 4.2 **(15đ)** | B |
| 9 | BidExpand: trích xuất có nguồn + luật kiểm tra | 4.2 | B |
| 10 | BidScale: gom cụm → kiểm tra tái sử dụng → CP-SAT | 4.2, 3.2 | B |
| 11 | BidWin: kiểm tra tuân thủ, con người phê duyệt | 4.2 | B |
| 12 | Đánh giá AI: chỉ số, cách đo, kết quả ban đầu | 4.3 | B |
| 13 | Kiến trúc: mục tiêu và phần đã chạy | 5.2 | A |
| 14 | Phạm vi MVP Round 2, lộ trình 4 tuần | 5.3 | A |
| 15 | Dữ liệu: nguồn, quyền sử dụng, cách xử lý | 6.1 | A |
| 16 | Rủi ro và biện pháp | 6.2 | A |
| 17 | Tác động: kịch bản 150 giờ, 5 → 8 hồ sơ, có giả định | 2.3 | B |
| 18 | Mô hình kinh doanh, tiếp cận thị trường | 3.3 | C |

**Lấy nội dung từ repo:** slide 8 từ SDD mục 2; slide 13 từ SDD mục 1; slide 15 từ `docs/data/`; slide 16 từ business rules và NFR bảo mật.

**Slide 4 cần bằng chứng thật:** tối nay C nhắn 3–5 người từng làm hồ sơ thầu, hỏi 3 câu: mất bao nhiêu giờ mỗi hồ sơ, việc nào lặp lại nhiều nhất, từng bỏ gói nào vì thiếu người chưa. Nếu không có phản hồi, dùng nguồn công khai và ghi "giả thuyết cần kiểm chứng". Không tự tạo kết quả phỏng vấn.

## 6. Kiểm tra trước khi nộp

- [ ] Số liệu thống nhất: 150 giờ, 30 → 18 giờ/hồ sơ, 5 → 8 hồ sơ. Bỏ biểu đồ 300 giờ.
- [ ] Số đo thật tách khỏi mục tiêu và mô phỏng.
- [ ] Số giờ trong video khớp với app. Nếu demo tiết kiệm khoảng 26% còn slide ghi 40%, slide 17 phải nói rõ: 26% là kịch bản demo chỉ tính dùng chung việc; 40% là mục tiêu của cả giải pháp.
- [ ] Không còn `[Verified figure]`, ảnh Holdstation, ảnh Enactus.
- [ ] Mỗi số liệu thị trường có nguồn.
- [ ] Không nói đã tích hợp VNPT API nếu chưa gọi được.
- [ ] Không lộ API key, email, dữ liệu cá nhân trong video.
- [ ] Mở được link video và file slide bằng tài khoản khác.

## 7. Video demo: khoảng 3 phút

Các số giờ dưới đây lấy từ kịch bản mẫu trong [DEMO_FEATURES.md](../demo/DEMO_FEATURES.md), đã chạy bằng CP-SAT. Đổi dữ liệu thì phải cập nhật lại lời thoại sau khi khóa app lúc 09:30. `[N]` là số yêu cầu trích xuất được thật.

| Thời gian | Hình | Lời thoại (VI) | Phụ đề (EN) |
|---|---|---|---|
| 0:00–0:20 | 3 bộ HSMT, đồng hồ deadline | Ba gói thầu, cùng một đội, cùng thời hạn. Doanh nghiệp nhỏ thường phải bỏ bớt, dù nhiều phần việc giống nhau. | Three tenders, one team, the same deadlines. Small firms often drop some, even when much of the work overlaps. |
| 0:20–0:35 | Logo, 3 engine | BidScale AI giúp cùng một đội chuẩn bị được nhiều hồ sơ hơn. | BidScale AI helps the same team prepare more bids. |
| 0:35–1:05 | Màn hình 1, bấm một yêu cầu để hiện trích dẫn | Hệ thống đọc hồ sơ mời thầu và tách thành [N] yêu cầu. Mỗi yêu cầu đều dẫn về đúng trang và câu gốc. | The system splits the tender documents into [N] requirements, each traced to its page and original wording. |
| 1:05–1:35 | Màn hình 2, mở chứng chỉ hết hạn | Từng yêu cầu được đối chiếu với năng lực công ty. Chứng chỉ này đã hết hạn, nên hệ thống không tính là đạt. | Each requirement is checked against company evidence. This certificate has expired, so it does not count as met. |
| 1:35–2:25 | Màn hình 3, hiện việc chung, rồi kéo giờ công | Đây là điểm khác biệt. BidScale tìm ra 5 việc làm một lần, dùng cho cả ba gói, giảm từ 90 xuống 66,5 giờ. Nếu làm riêng từng hồ sơ, đội chỉ kịp hai gói; nay kịp cả ba. Khi kỹ sư chỉ còn 23 giờ, hệ thống chọn lại danh mục và nêu rõ gói bị loại. | This is the difference. BidScale finds 5 tasks to do once for all three bids, cutting effort from 90 to 66.5 hours. Working separately, the team can finish only two bids; now it can finish all three. If the engineer has just 23 hours, it reselects the portfolio and shows what is excluded. |
| 2:25–2:48 | Màn hình 4, nút bị chặn, xử lý lỗi, xuất file | Hồ sơ còn lỗi nghiêm trọng thì không thể chuyển sang sẵn sàng nộp. Con người luôn là người duyệt cuối. | A bid with a critical issue cannot be marked ready. A person always gives final approval. |
| 2:48–3:05 | Kết quả, tagline | Trong kịch bản demo, đội tiết kiệm khoảng 26 phần trăm giờ công. BidScale AI: mở rộng cơ hội, không cần tăng nhân sự. | In this demo scenario, the team saves about 26 percent of its hours. BidScale AI: scale opportunities, not headcount. |

**Khi quay:**
- Quay 1920×1080, phóng trình duyệt 125%, tắt thông báo.
- Quay từng màn hình riêng rồi ghép. Thu giọng riêng.
- Chạy sẵn phần trích xuất. Nếu cắt đoạn chờ, ghi "đã tua nhanh".
- Góc màn hình luôn có nhãn "Prototype, dữ liệu công ty giả lập".

## 8. Dùng AI agent

- Mỗi người một nhánh và một thư mục: A `demo/app/`, B `demo/engine/` và `demo/data/`, C `slides/`.
- Giao từng việc nhỏ, kèm giao ước JSON và ví dụ đầu vào, đầu ra. Chạy thử xong mới giao việc tiếp.
- Người phụ trách tự soát mọi con số, trích dẫn và nguồn do AI viết.
- Commit sau mỗi màn hình chạy được, để luôn có bản quay được.
