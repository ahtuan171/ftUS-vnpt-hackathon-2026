.PHONY: setup setup-ocr dev start test eval ai-check ai-demo samples

setup:
	uv sync
	cd app/web && npm ci

# Chỉ cần khi HSMT có trang scan. Tải vài GB; nên có GPU NVIDIA.
setup-ocr:
	uv sync --group ocr

# Khi phát triển: API ở cổng 8000, giao diện ở http://localhost:5173
dev:
	@trap 'trap - INT TERM EXIT; kill 0' INT TERM EXIT; \
	uv run uvicorn app.server.main:app --port 8000 --reload --reload-dir app/server --reload-dir engine & \
	(cd app/web && npm run dev) & \
	wait

# Khi quay video: một cổng duy nhất, http://localhost:8000
start:
	cd app/web && npm run build
	uv run uvicorn app.server.main:app --port 8000

# Gọi AI thật với 3 HSMT giả lập, so kết quả và lưu lại để phát khi mất mạng
ai-check:
	uv run python -m engine.check_ai

ai-demo:
	uv run python -m app.make_ai_demo

test:
	uv run pytest -q

# Đo bộ đọc theo mẫu câu trên HSMT giả lập và câu diễn đạt khác
eval:
	uv run --with reportlab python -m engine.evaluate

# Tạo lại HSMT, tài liệu công ty và CSV giả lập trong data/samples
samples:
	uv run --with reportlab python -m engine.make_samples
