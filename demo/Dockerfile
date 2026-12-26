# Một cổng duy nhất: FastAPI phục vụ cả API và giao diện đã build. Không kèm OCR (nặng vì PyTorch).
FROM node:24-slim AS web
WORKDIR /web
COPY app/web/package.json app/web/package-lock.json ./
RUN npm ci
COPY app/web/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
RUN useradd --create-home app
WORKDIR /demo
ENV PYTHONUNBUFFERED=1 PATH="/demo/.venv/bin:$PATH"
COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-cache --python /usr/local/bin/python3
COPY engine/ engine/
COPY app/server/ app/server/
# SQLite ghi vào data/ nên thư mục này phải thuộc về user chạy app
COPY --chown=app:app data/ data/
RUN chown app:app data
COPY --from=web /web/dist app/web/dist
USER app
EXPOSE 8000
# Chỉ một tiến trình: trạng thái nằm trong bộ nhớ. Render tự đặt PORT.
CMD ["sh", "-c", "exec uvicorn app.server.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
