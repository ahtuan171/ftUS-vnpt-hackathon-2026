# Cấu hình AI nằm trong .env (không commit), mẫu ở .env.example
-include .env
export AI_PROVIDER OPENROUTER_API_KEY OPENROUTER_MODEL

.PHONY: setup setup-ocr dev start test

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

test:
	uv run pytest -q
