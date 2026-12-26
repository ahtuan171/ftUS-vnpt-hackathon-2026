# Thay đổi tài liệu

## 26/12/2026

Thêm trợ lý AI theo gói (`FR-64`, mức Should) cho Round 2. Chỉ đổi tài liệu, chưa có code.

- **SRS 0.4:** thêm FR-64, tổng 64 FR.
- **EER 0.6:** thêm 5 bảng `notice_fact`, `chat_thread`, `chat_message`, `advice`, `message_source` (mục 5.3, 5.4, 6.7), từ 72 lên 77 bảng; bảng P1 chuyển sang mục 6.8; mục 6.9 ghi đúng 9 file migration đã có.
- **SDD 0.6:** thêm RPC `GenerateAdvice` (8 RPC), nhóm API trợ lý và mục 5.4.
- **Plan Round 2:** thêm task 26–29, sửa task 4 và 22, hoãn màn hình so sánh kịch bản.

## 25/12/2026

- **SRS 0.3:** thống nhất Node.js + Python; tách thời gian giải của solver; ngưỡng AI ghi là mục tiêu; FR-26, 38, 39, 51, 52, 59, 60, 61 chuyển từ Must sang Should.
- **Business Rules 0.4:** viết lại BR-25; bổ sung mục tiêu mặc định ở BR-C05.
- **SDD 0.5:** bỏ sơ đồ ERD trùng, dẫn sang EER; 7 RPC thống nhất; adapter giữ trang và trích dẫn; mô hình CP-SAT mới có phân công người; RLS bắt buộc; bảng rủi ro VNPT API.
- **EER 0.5:** thêm `tenant_id` và RLS; thêm bảng chunk, embedding, chi phí AI, kết quả thầu; gộp bảng phê duyệt và tài liệu; 7 bảng chuyển sang P1. P0 từ 82 còn 72 bảng.
- **Phân rã chức năng:** đổi từ file 06 thành 05; mã FR theo bộ 63.
- **Yêu cầu dữ liệu:** mã FR theo bộ 63.
- **Plan Round 2:** thu hẹp phạm vi (FR-14, 41, 43 mức Must được hoãn), thêm tuần, thêm task 0 và 25, sửa mã yêu cầu, xếp lại thứ tự và phân công.
- **Docx:** cập nhật 2 dòng kiến trúc. Ảnh và số liệu slide chưa sửa.
- **Mới:** [tính năng demo](demo/DEMO_FEATURES.md), [kế hoạch nộp bài 26/12](planning/KE_HOACH_NOP_BAI_26-12.md).
