# Backend (Round 2)

Người giữ: A. Node.js 24 + TypeScript + Express 5, theo [SDD](../docs/requirements/03_system_design_document_technical_use_cases.md) và [EER](../docs/requirements/04_EER.md).

## Chạy

```bash
cp .env.example .env          # ở gốc repo
cd backend
npm install
npm run demo:up  # bật Postgres và Redis, chạy migration, nạp dữ liệu mẫu
npm run dev      # http://localhost:3000/health
```

Trước khi mở PR: `npm run lint && npm run typecheck && npm test`.

Test cần Postgres và Redis đang chạy; mỗi lần test tạo lại database `bidscale_test`, không đụng tới `bidscale`.

**Migration:** thêm file `db/migrations/NNN_ten.sql`, không sửa file đã merge. `npm run db:reset` xóa hết dữ liệu trên máy rồi dựng lại và nạp dữ liệu mẫu.

**Dữ liệu mẫu:** `npm run db:seed` đọc `demo/data/*.json`. Bản ghi đã có thì giữ nguyên, nên sửa file mẫu xong phải chạy `db:reset`.

**Người dùng minh họa** (cần `DEMO_AUTH=true`): lấy `user_id` từ `GET /api/v1/demo-users`, gửi trong header `X-Demo-User`. Đây không phải bảo mật, chỉ dùng với dữ liệu giả lập hoặc công khai.

```bash
curl localhost:3000/api/v1/demo-users
curl -H "X-Demo-User: <user_id>" localhost:3000/api/v1/me
```

Node 24 chạy thẳng file `.ts` nên không có bước build. Import phải ghi đủ đuôi `.ts`, không dùng `enum` hay `constructor(private x)`.

## Hợp đồng

| Hợp đồng | File | Cập nhật |
|---|---|---|
| API cho frontend | [openapi.json](openapi.json), sinh từ `src/contracts/` | `npm run openapi` |
| Worker AI | [proto/ai_worker.proto](../proto/ai_worker.proto) | `npm run proto:gen` |

Frontend chạy API giả từ hợp đồng, không cần backend hay database:

```bash
npx @stoplight/prism-cli mock backend/openapi.json --port 4010   # ở gốc repo
curl -H "X-Demo-User: demo" localhost:4010/tenders
```

API giả không có tiền tố `/api/v1`. Muốn xem trường hợp lỗi thì thêm header `Prefer: code=409`; muốn xem ví dụ khác thì `Prefer: example=thu_NV4_con_23_gio`.

`npm run worker:fake` chạy worker AI giả ở cổng 50051.

## Nhận HSMT

`POST /tenders/upload` lưu file vào `STORAGE_DIR` rồi xếp job vào hàng đợi BullMQ; chính tiến trình backend lấy job ra và gọi `ExtractRequirements`. Trạng thái thật nằm trong bảng `ai_processing_job`, Redis chỉ giữ thứ tự chạy, nên mất dữ liệu Redis hoặc tắt backend giữa chừng thì job tự được đưa lại.

Worker chưa bật thì thử 3 lần rồi thành `FAILED`; người dùng bấm thử lại. Bật worker giả thì file nào cũng ra 8 yêu cầu của gói T1.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `src/lib/` | Phần dùng chung: lỗi |
| `src/db/` | Kết nối, transaction, chạy migration |
| `src/contracts/` | Schema Zod của API và ví dụ, dùng chung cho kiểm tra đầu vào và OpenAPI |
| `src/worker/` | gRPC client, worker giả, code sinh từ `.proto` (không sửa tay) |
| `src/modules/<tên>/` | `routes` (HTTP), `service` (nghiệp vụ, transaction), `repo` (SQL), `rules` (hàm thuần) |
| `db/migrations/`, `db/seed/` | Schema SQL và dữ liệu mẫu |

Lỗi luôn trả dạng `{ code, message, details }`: `409` vi phạm nghiệp vụ, `422` sai đầu vào, `503` worker không sẵn sàng.

Rule Engine chỉ đặt ở đây. Logic đã chạy trong [demo/engine/rules.py](../demo/engine/rules.py) dùng làm bản tham chiếu.
