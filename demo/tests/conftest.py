import pytest

from app.server import feed, persist
from engine import llm


@pytest.fixture(autouse=True)
def no_real_ai(monkeypatch, tmp_path):
    """Test không bao giờ đọc khóa thật, gọi ra ngoài hay ghi vào kho kết quả AI."""
    monkeypatch.setattr(llm, "ENV_FILE", tmp_path / ".env")
    monkeypatch.setattr(llm, "CACHE_DIR", tmp_path / "ai_cache")
    monkeypatch.setattr(llm, "DEMO_FILE", tmp_path / "ai_demo.json")
    monkeypatch.setattr(feed, "DB_FILE", tmp_path / "discovery.db")
    monkeypatch.setattr(persist, "DB_FILE", tmp_path / "workspace.db")
    for name in ("AI_API_KEY", "AI_BASE_URL", "AI_MODEL", "AI_PROVIDER"):
        monkeypatch.delenv(name, raising=False)
