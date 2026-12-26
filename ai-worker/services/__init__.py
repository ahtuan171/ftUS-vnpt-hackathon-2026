"""Bốn chức năng của worker. Mỗi file nhận và trả message trong proto/ai_worker.proto."""

import sys
from pathlib import Path

# Đọc PDF, OCR, gọi LLM và chuẩn hóa đơn vị dùng chung code với demo, để chỉ phải sửa một nơi.
sys.path.append(str(Path(__file__).resolve().parents[2] / "demo"))
