# Backend (Round 2)

Người giữ: A. Node.js 24 + TypeScript + Express 5, theo [SDD](../docs/requirements/03_system_design_document_technical_use_cases.md) và [EER](../docs/requirements/04_EER.md).

## Chạy

```bash
cp .env.example .env          # ở gốc repo
cd backend
npm install
npm run demo:up  # bật Postgres, chạy migration, nạp dữ liệu mẫu
npm run dev      # http://localhost:3000/health
```

Trước khi mở PR: `npm run lint && npm run typecheck && npm test`.

Test cần Postgres đang chạy; mỗi lần test tạo lại database `bidscale_test`, không đụng tới `bidscale`.

**Migration:** thêm file `db/migrations/NNN_ten.sql`, không sửa file đã merge. `npm run db:reset` xóa hết dữ liệu trên máy rồi dựng lại và nạp dữ liệu mẫu.

**Dữ liệu mẫu:** `npm run db:seed` đọc `demo/data/*.json`. Bản ghi đã có thì giữ nguyên, nên sửa file mẫu xong phải chạy `db:reset`. Năng lực công ty, cặp đối chiếu và công việc sẽ nạp cùng migration `002`, `003`.

**Người dùng minh họa** (cần `DEMO_AUTH=true`): lấy `user_id` từ `GET /api/v1/demo-users`, gửi trong header `X-Demo-User`. Đây không phải bảo mật, chỉ dùng với dữ liệu giả lập hoặc công khai.

```bash
curl localhost:3000/api/v1/demo-users
curl -H "X-Demo-User: <user_id>" localhost:3000/api/v1/me
```

Node 24 chạy thẳng file `.ts` nên không có bước build. Import phải ghi đủ đuôi `.ts`, không dùng `enum` hay `constructor(private x)`.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `src/lib/` | Phần dùng chung: lỗi |
| `src/db/` | Kết nối, transaction, chạy migration |
| `src/modules/<tên>/` | `routes` (HTTP), `service` (nghiệp vụ, transaction), `repo` (SQL), `rules` (hàm thuần) |
| `db/migrations/`, `db/seed/` | Schema SQL và dữ liệu mẫu |

Lỗi luôn trả dạng `{ code, message, details }`: `409` vi phạm nghiệp vụ, `422` sai đầu vào, `503` worker không sẵn sàng.

Rule Engine chỉ đặt ở đây. Logic đã chạy trong [demo/engine/rules.py](../demo/engine/rules.py) dùng làm bản tham chiếu.
