# Backend (Round 2)

Người giữ: A. Node.js 24 + TypeScript + Express 5, theo [SDD](../docs/requirements/03_system_design_document_technical_use_cases.md) và [EER](../docs/requirements/04_EER.md).

## Chạy

```bash
cp .env.example .env          # ở gốc repo
docker compose --env-file .env -f infra/docker-compose.yml up -d postgres

cd backend
npm install
npm run db:migrate
npm run dev     # http://localhost:3000/health
```

Trước khi mở PR: `npm run lint && npm run typecheck && npm test`.

Test cần Postgres đang chạy; mỗi lần test tạo lại database `bidscale_test`, không đụng tới `bidscale`.

**Migration:** thêm file `db/migrations/NNN_ten.sql`, không sửa file đã merge. `npm run db:reset` xóa hết dữ liệu trên máy rồi dựng lại từ đầu.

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
