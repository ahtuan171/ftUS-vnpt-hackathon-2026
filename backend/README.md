# Backend (Round 2)

Người giữ: A. Node.js + TypeScript, theo [SDD](../docs/requirements/03_system_design_document_technical_use_cases.md) và [EER](../docs/requirements/04_EER.md). Chưa có code; bắt đầu sau khi nộp bài 26/12.

| Thư mục | Task trong [plan](../docs/planning/planandphancong.md) |
|---|---|
| `db/migrations/` | `001_core.sql` (2), `002_assessment.sql` (13), `003_portfolio.sql` (16), `004_package.sql` (21) |
| `db/seed/` | Công ty và HSMT mẫu (6), C giữ |
| `src/modules/` | `auth` (7), `tender` (8), `extraction` (9), `assessment` (13), `portfolio` (16), `package` (21) |

Rule Engine chỉ đặt ở đây. Logic đã chạy trong [demo/engine/rules.py](../demo/engine/rules.py) dùng làm bản tham chiếu.
