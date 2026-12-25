# Backend (Round 2)

Người giữ: A. Node.js 24 + TypeScript + Express 5, theo [SDD](../docs/requirements/03_system_design_document_technical_use_cases.md) và [EER](../docs/requirements/04_EER.md).

## Chạy

```bash
cd backend
npm install
npm run dev     # http://localhost:3000/health
```

Trước khi mở PR: `npm run lint && npm run typecheck && npm test`.

Node 24 chạy thẳng file `.ts` nên không có bước build. Import phải ghi đủ đuôi `.ts`, không dùng `enum` hay `constructor(private x)`.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `src/lib/` | Phần dùng chung: lỗi, kết nối |
| `src/modules/<tên>/` | `routes` (HTTP), `service` (nghiệp vụ, transaction), `repo` (SQL), `rules` (hàm thuần) |
| `db/migrations/`, `db/seed/` | Schema SQL và dữ liệu mẫu |

Lỗi luôn trả dạng `{ code, message, details }`: `409` vi phạm nghiệp vụ, `422` sai đầu vào, `503` worker không sẵn sàng.

Rule Engine chỉ đặt ở đây. Logic đã chạy trong [demo/engine/rules.py](../demo/engine/rules.py) dùng làm bản tham chiếu.
