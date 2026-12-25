# BidScale AI: tính năng cần có cho demo

Dùng cho video nộp ngày 26/12. Người làm app (A) và người làm engine (B) theo cùng một bản này.

**Câu chuyện demo:** một đội 5 người, 3 gói thầu CNTT cùng hạn nộp. Làm riêng từng hồ sơ thì chỉ kịp 2 gói. BidScale tìm việc dùng chung nên kịp cả 3.

## 1. Phạm vi

| Mức | Tính năng |
|---|---|
| **Bắt buộc** | F1 Trích xuất có nguồn · F2 Đối chiếu năng lực · F3 Việc dùng chung · F4 Chọn danh mục · F5 Chặn hồ sơ còn lỗi |
| **Nên có** | F6 Xuất XLSX · F7 Tải lên 1 HSMT và trích xuất trực tiếp |
| **Không làm** | Đăng nhập, cơ sở dữ liệu, chia lô, 2 túi hồ sơ, AI viết nháp, dashboard, kho tri thức, nộp thầu |

**Công nghệ:** FastAPI + một trang React, đọc file JSON. OR-Tools chạy thật khi bấm nút.

**Bố cục:** thanh trên có tên sản phẩm, 4 tab theo thứ tự câu chuyện và nhãn cố định **"Prototype · Dữ liệu công ty giả lập"**. Giao diện tiếng Việt, cỡ chữ tối thiểu 16px để đọc được trong video.

## 2. Tính năng theo màn hình

### Tab 1. Yêu cầu (F1, F7)

| Thành phần | Chi tiết |
|---|---|
| 3 thẻ gói thầu | Tên, hạn nộp, số yêu cầu, số yêu cầu bắt buộc |
| Bảng yêu cầu | Nội dung, loại, ngưỡng (ví dụ `RAM ≥ 16 GB`), bắt buộc hay không, trang |
| Bộ lọc | Theo gói; chỉ hiện yêu cầu bắt buộc |
| Khung nguồn bên phải | Bấm một dòng thì hiện tên tài liệu, số trang và câu gốc nguyên văn |
| Nút "Tải HSMT" (F7) | Tải 1 PDF, hiện tiến trình, thêm kết quả vào bảng |

**Đạt khi:**
- Mọi yêu cầu đều có số trang và câu gốc.
- B mở PDF soát tay ít nhất 10 yêu cầu mỗi gói; câu gốc khớp nguyên văn.
- Yêu cầu máy không chắc hiện nhãn "Cần xem lại", không tự điền giá trị.

### Tab 2. BidExpand: đối chiếu năng lực (F2)

| Thành phần | Chi tiết |
|---|---|
| Tóm tắt mỗi gói | Số yêu cầu Đạt / Chưa đạt / Chưa xác minh; đề xuất `Bid`, `Conditional Bid` hoặc `No-bid` |
| Bảng đối chiếu | Yêu cầu, minh chứng tìm được, trạng thái, lý do |
| Chi tiết | Bấm một dòng để xem yêu cầu và minh chứng cạnh nhau |

**Luật kết luận trạng thái (code thường, không dùng LLM):**

| Điều kiện | Trạng thái | Lý do hiển thị |
|---|---|---|
| Không tìm thấy minh chứng | Chưa xác minh | "Chưa có minh chứng" |
| Minh chứng hết hạn trước hạn nộp | Chưa đạt | "Hết hạn ngày dd/mm/yyyy" |
| Giá trị không thỏa ngưỡng, cùng đơn vị | Chưa đạt | "16 GB < 32 GB" |
| Khác đơn vị hoặc thiếu giá trị | Chưa xác minh | "Không so sánh được" |
| Còn hạn và thỏa ngưỡng | Đạt | Tên minh chứng |

**Đề xuất:**
- Mọi yêu cầu bắt buộc đều Đạt: `Bid`.
- Có yêu cầu bắt buộc chưa Đạt nhưng bổ sung được (thiếu giấy tờ, giấy tờ hết hạn, đổi được cấu hình): `Conditional Bid`.
- Có yêu cầu bắt buộc không thể bổ sung kịp: `No-bid`.

**Đạt khi:** có đủ cả 3 trạng thái trong dữ liệu; chứng chỉ hết hạn của gói T2 hiện Chưa đạt.

### Tab 3. BidScale: việc dùng chung và danh mục (F3, F4)

Đây là màn hình quan trọng nhất của video.

**Phần trên, việc dùng chung (F3):**

| Thành phần | Chi tiết |
|---|---|
| 3 số lớn | Làm riêng **90 giờ** → Dùng chung **66,5 giờ** → Tiết kiệm **26%** |
| Bảng 5 việc dùng chung | Tên, các gói áp dụng, giờ làm một lần, giờ kiểm tra riêng từng gói |
| Ví dụ mở rộng | Khảo sát laptop: T1 cần 16 GB, T2 cần 32 GB, T3 cần 16 GB. Dùng chung khảo sát, kiểm tra ngưỡng riêng từng gói |

**Phần dưới, chọn danh mục (F4):**

| Thành phần | Chi tiết |
|---|---|
| Thanh kéo giờ của 5 nhân sự | Mặc định theo mục 3 |
| Công tắc "Dùng chung việc" | Tắt: 2 gói. Bật: 3 gói |
| Nút "Tối ưu" | Gọi `POST /api/optimize`, hiện thời gian giải |
| Kết quả | Gói được chọn, gói bị loại kèm lý do, giờ của từng người trên giờ hiện có |

**Đạt khi:** cả 3 kịch bản ở mục 3 cho đúng số; kéo thanh rồi bấm nút thì solver chạy thật, không đọc kết quả lưu sẵn.

### Tab 4. BidWin: kiểm tra trước khi nộp (F5, F6)

| Thành phần | Chi tiết |
|---|---|
| Chọn gói | Mặc định T2 |
| Bảng đáp ứng | Yêu cầu, giá trị chào, minh chứng, trạng thái |
| Danh sách lỗi | `Nghiêm trọng` hoặc `Cảnh báo`, mô tả, cách sửa |
| Nút "Sẵn sàng nộp" | Bị khóa khi còn lỗi nghiêm trọng, ghi rõ còn mấy lỗi |
| Nút "Cập nhật minh chứng" | Thay chứng chỉ hết hạn bằng bản mới, bảng được tính lại |
| Nút "Phê duyệt" | Chỉ mở khi hết lỗi nghiêm trọng; hiện tên người duyệt |
| Nút "Xuất XLSX" (F6) | Bảng đáp ứng kèm trang và câu gốc |

**Đạt khi:** T2 bị chặn vì chứng chỉ hết hạn; cập nhật xong thì lỗi mất và nút mở. Backend cũng phải từ chối khi còn lỗi, không chỉ khóa nút trên giao diện.

## 3. Kịch bản mẫu

Đã chạy bằng OR-Tools CP-SAT. Giờ công là số giả định để minh họa, không phải số đo thực tế.

**Nhân sự**

| Mã | Vai trò | Kỹ năng | Giờ có |
|---|---|---|---:|
| NV1 | Bid Manager | `manage`, `bid` | 20 |
| NV2 | Bid Executive | `bid` | 20 |
| NV3 | Bid Executive | `bid` | 20 |
| NV4 | Presales Engineer | `tech` | 25 |
| NV5 | Finance Executive | `finance` | 12 |

**Việc dùng chung cho cả T1, T2, T3**

| Mã | Việc | Kỹ năng | Làm (phút) | Kiểm tra mỗi gói (phút) |
|---|---|---|---:|---:|
| S1 | Hồ sơ pháp lý, ISO 9001 | `bid` | 180 | 20 |
| S2 | Báo cáo tài chính 3 năm | `finance` | 120 | 20 |
| S3 | Hợp đồng tương tự | `bid` | 240 | 30 |
| S4 | Khảo sát cấu hình laptop | `tech` | 240 | 40 |
| S5 | Cam kết bảo hành | `tech` | 120 | 20 |

**Việc riêng của mỗi gói:** phương án kỹ thuật 300 phút `tech`; bảng giá 120 phút `finance`; soạn và ghép hồ sơ 360 phút `bid`; rà soát cuối 120 phút `manage`.

**Kết quả phải ra đúng**

| Kịch bản | Gói được chọn | Tổng giờ | Bị loại |
|---|---|---:|---|
| 1. Tắt dùng chung, giờ mặc định | T1, T2 | 60 | T3 |
| 2. Bật dùng chung, giờ mặc định | T1, T2, T3 | 66,5 | Không |
| 3. Bật dùng chung, NV4 còn 23 giờ | T1, T2 | 49,3 | T3: thiếu 1 giờ kỹ năng `tech` (cần 24, có 23) |

Tổng giờ nếu làm riêng cả 3 gói là 90. Tiết kiệm (90 − 66,5) / 90 = 26,1%. Khi các gói ngang nhau, ưu tiên T1, rồi T2, rồi T3.

**Yêu cầu cài sẵn để kể chuyện**

| Yêu cầu | T1 | T2 | T3 |
|---|---|---|---|
| RAM tối thiểu | 16 GB | 32 GB | 16 GB |
| Bảo hành tối thiểu | 36 tháng | 36 tháng | 24 tháng |
| ISO 9001 | Bắt buộc | Bắt buộc | Bắt buộc |
| ISO 27001 | Không | Bắt buộc, chứng chỉ của công ty **đã hết hạn** | Không |

Khi thay bằng HSMT thật, giữ nguyên yêu cầu và trích dẫn của HSMT. Không sửa nội dung HSMT thật cho khớp bảng này: nếu không đủ tình huống thì đổi dữ liệu công ty giả lập, hoặc dùng HSMT giả lập có nhãn rõ ràng.

## 4. Dữ liệu (`demo/data/`)

```json
// tenders.json
[{ "id": "T1", "name": "...", "deadline": "2027-01-15", "priority": 3, "is_synthetic": true }]

// requirements.json
[{ "id": "T2-R01", "tender_id": "T2", "text": "RAM tối thiểu 32 GB", "type": "technical",
   "attribute": "ram", "operator": "gte", "value": 32, "unit": "GB",
   "mandatory": true, "page": 24, "quote": "RAM tối thiểu 32 GB",
   "document": "HSMT_T2.pdf", "needs_review": false }]

// company.json
{ "evidence": [{ "id": "E07", "type": "certificate", "attribute": "iso_27001", "name": "ISO 27001",
                 "value": null, "unit": null, "valid_until": "2026-11-30", "source": "iso27001.pdf" }],
  "staff": [{ "id": "NV4", "role": "Presales Engineer", "skills": ["tech"], "hours": 25 }] }

// matches.json: ứng viên minh chứng do AI đề xuất, chưa có trạng thái
[{ "requirement_id": "T2-R01", "evidence_id": "E03", "score": 0.87 }]

// tasks.json
[{ "id": "S4", "name": "Khảo sát cấu hình laptop", "tender_ids": ["T1", "T2", "T3"],
   "skill": "tech", "minutes": 240, "review_minutes": 40, "shared": true }]
```

- `operator`: `gte`, `lte`, `eq`, `exists`.
- File JSON thật không có dòng chú thích `//`.
- Trạng thái đáp ứng do backend tính từ luật ở Tab 2, không lưu trong `matches.json`.

## 5. API

| API | Trả về |
|---|---|
| `GET /api/tenders`, `GET /api/requirements?tender_id=` | Dữ liệu Tab 1 |
| `GET /api/assessment?tender_id=` | Trạng thái, lý do, đề xuất Bid/No-bid |
| `GET /api/tasks` | Việc dùng chung và việc riêng |
| `POST /api/optimize` | Danh mục và phân công |
| `GET /api/compliance?tender_id=` | Bảng đáp ứng, danh sách lỗi |
| `POST /api/evidence/{id}/renew` | Cập nhật hạn minh chứng |
| `POST /api/tenders/{id}/approve` | `409` nếu còn lỗi nghiêm trọng |
| `GET /api/export?tender_id=` | File XLSX |
| `POST /api/reset` | Đưa dữ liệu về ban đầu để quay lại |

```json
// POST /api/optimize
{ "sharing": true, "staff_hours": { "NV4": 23 } }

// Kết quả
{ "status": "OPTIMAL", "solve_ms": 12,
  "selected": ["T1", "T2"],
  "excluded": [{ "tender_id": "T3", "skill": "tech", "need_minutes": 1440, "have_minutes": 1380 }],
  "assignments": [{ "task_id": "S4", "staff_id": "NV4", "minutes": 240 }],
  "baseline_minutes": 3600, "optimized_minutes": 2960 }
```

`baseline_minutes` tính trên các gói được chọn. `solve_ms` ở trên chỉ là ví dụ.

## 6. Solver cho demo

Bản rút gọn của SDD mục 5.2: ba gói cùng hạn nên không chia theo ngày.

- Biến: `x_i` chọn gói, `a_j` làm task, `z_{j,r}` người phụ trách.
- Việc dùng chung: `a_j = max(x_i)`. Phần kiểm tra riêng là một task của từng gói.
- Tắt dùng chung: mỗi gói tự làm đủ 5 việc, không có phần kiểm tra.
- Mỗi task đúng một người có kỹ năng phù hợp; tổng phút mỗi người không vượt giờ có.
- Mục tiêu theo thứ tự: nhiều gói nhất, ít phút nhất, ưu tiên cao hơn.
- Dùng số nguyên (phút), cố định `random_seed`, giới hạn 8 giây.
- Lý do loại: cộng thêm gói bị loại, so tổng phút từng kỹ năng với giờ của người có kỹ năng đó. Nếu không kỹ năng nào thiếu theo cách này, ghi "Không xếp đủ người phù hợp".

## 7. Phần nào chạy thật

| Phần | Trong video | Phải ghi rõ |
|---|---|---|
| Trích xuất | Kết quả thật, chạy trước | Dịch vụ AI đã dùng; HSMT nào nhập tay |
| Đối chiếu, chặn lỗi | Chạy thật | Dữ liệu công ty giả lập |
| Tối ưu danh mục | Chạy thật khi bấm nút | Giờ công là giả định |
| VNPT SmartReader, SmartBot | Chỉ nói đã dùng nếu gọi được | Nếu chưa: "đang chờ quyền API" |

## 8. Nghiệm thu trước 09:30 ngày 26/12

- [ ] Đi hết 4 tab theo kịch bản video, không lỗi, 2 lần liên tiếp.
- [ ] 3 kịch bản ở mục 3 ra đúng số.
- [ ] T2 bị chặn, cập nhật chứng chỉ, rồi phê duyệt được.
- [ ] `POST /api/reset` đưa mọi thứ về ban đầu.
- [ ] 1920×1080, phóng 125%: không tràn, không cắt chữ.
- [ ] Nhãn "Prototype · Dữ liệu công ty giả lập" có ở mọi tab.
- [ ] Không có API key hay dữ liệu cá nhân trên màn hình và trong repo.

**Nếu trễ, cắt theo thứ tự:** F7, F6, bộ lọc ở Tab 1, khung chi tiết ở Tab 2. Không cắt Tab 3.
