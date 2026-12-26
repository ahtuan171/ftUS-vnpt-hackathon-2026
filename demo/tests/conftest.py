import pytest

from app.server import feed
from engine import llm


@pytest.fixture(autouse=True)
def no_real_ai(monkeypatch, tmp_path):
    """Test không bao giờ đọc khóa thật, gọi ra ngoài hay ghi vào kho kết quả AI."""
    monkeypatch.setattr(llm, "ENV_FILE", tmp_path / ".env")
    monkeypatch.setattr(llm, "CACHE_DIR", tmp_path / "ai_cache")
    monkeypatch.setattr(feed, "DB_FILE", tmp_path / "discovery.db")
    for name in ("AI_API_KEY", "AI_BASE_URL", "AI_MODEL", "AI_PROVIDER", "OPENROUTER_API_KEY", "OPENROUTER_MODEL"):
        monkeypatch.delenv(name, raising=False)
