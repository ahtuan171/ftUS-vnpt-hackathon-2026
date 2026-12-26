"""Gọi mô hình ngôn ngữ qua API kiểu OpenAI, dùng được với Gemini, Qwen và các dịch vụ tương thích.

Cấu hình trong demo/.env (mẫu: .env.example). Mỗi câu trả lời được lưu vào data/ai_cache, để khi mất mạng
hoặc hết lượt miễn phí vẫn phát lại được đúng kết quả AI đã trả cho đúng đầu vào đó. Kết quả phát lại luôn ghi rõ là đã lưu.
"""

import hashlib
import json
import os
import urllib.error
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

DEMO_DIR = Path(__file__).resolve().parents[1]
ENV_FILE = DEMO_DIR / ".env"
CACHE_DIR = DEMO_DIR / "data" / "ai_cache"
DEMO_FILE = DEMO_DIR / "data" / "ai_demo.json"  # câu trả lời AI soạn trước cho kịch bản demo, sinh từ app/make_ai_demo.py
DEFAULT_URL = "https://generativelanguage.googleapis.com/v1beta/openai"
DEFAULT_MODEL = "gemini-flash-latest"
TIMEOUT_SECONDS = 80  # đường hầm chia sẻ demo cắt kết nối ở khoảng 100 giây


class AIUnavailable(RuntimeError):
    """Không có câu trả lời từ AI, kể cả bản đã lưu. Nội dung lỗi hiện được cho người dùng."""


@dataclass
class Reply:
    data: dict
    model: str
    saved_at: str | None  # None: vừa gọi thật
    preset: bool = False  # soạn trước cho kịch bản demo, không phải app gọi AI

    @property
    def by(self) -> str:
        return "preset" if self.preset else "ai"

    @property
    def label(self) -> str:
        if self.preset:
            return "Câu trả lời có sẵn cho kịch bản demo, không gọi AI lúc này"
        return f"Mô hình {self.model}" + (f", kết quả đã lưu lúc {self.saved_at}" if self.saved_at else "")


def _settings() -> dict:
    values = {}
    if ENV_FILE.is_file():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            name, sep, value = line.partition("=")
            if sep and not name.lstrip().startswith("#"):
                values[name.strip()] = value.strip().strip("\"'")
    get = lambda name, default="": os.environ.get(name) or values.get(name) or default
    return {"key": get("AI_API_KEY"), "url": get("AI_BASE_URL", DEFAULT_URL).rstrip("/"), "model": get("AI_MODEL", DEFAULT_MODEL),
            "embed": get("AI_EMBED_MODEL"), "provider": get("AI_PROVIDER", "llm"), "off": get("AI_PROVIDER") == "off"}


def provider_name() -> str:
    return _settings()["provider"]


def status() -> dict:
    s = _settings()
    return {"connected": bool(s["key"]) and not s["off"], "model": s["model"] if s["key"] else None,
            "saved": 0 if s["off"] else sum(1 for _ in CACHE_DIR.glob("*.json"))}


def _call(s: dict, system: str, user: str) -> dict:
    body = {"model": s["model"], "temperature": 0, "response_format": {"type": "json_object"},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    request = urllib.request.Request(f"{s['url']}/chat/completions", json.dumps(body).encode(),
                                     {"Content-Type": "application/json", "Authorization": f"Bearer {s['key']}"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            content = json.load(response)["choices"][0]["message"]["content"]
        data = json.loads(content.strip().removeprefix("```json").removesuffix("```"))
    except urllib.error.HTTPError as e:
        # Không đưa nội dung lỗi của nhà cung cấp ra ngoài, vì có thể lặp lại một phần khóa.
        reason = {400: "yêu cầu không hợp lệ hoặc khóa sai", 401: "khóa API sai", 403: "khóa API không có quyền",
                  404: f"không có mô hình {s['model']}", 429: "hết lượt gọi, thử lại sau"}.get(e.code, "dịch vụ AI lỗi")
        raise AIUnavailable(f"{reason} (mã {e.code})") from None
    except (OSError, TimeoutError):
        raise AIUnavailable("không kết nối được dịch vụ AI") from None
    except (KeyError, IndexError, TypeError, AttributeError, ValueError):
        raise AIUnavailable("AI trả về nội dung không đọc được") from None
    if not isinstance(data, dict):
        raise AIUnavailable("AI trả về sai định dạng")
    return data


def embed(texts: list[str]) -> tuple[list[list[float]], str]:
    """Vector ngữ nghĩa qua API /embeddings kiểu OpenAI. Chỉ chạy khi có khóa và đã đặt AI_EMBED_MODEL."""
    s = _settings()
    if s["off"] or not s["key"] or not s["embed"]:
        raise AIUnavailable("chưa cấu hình mô hình embedding")
    request = urllib.request.Request(f"{s['url']}/embeddings", json.dumps({"model": s["embed"], "input": texts}).encode(),
                                     {"Content-Type": "application/json", "Authorization": f"Bearer {s['key']}"})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            vectors = [[float(x) for x in row["embedding"]] for row in json.load(response)["data"]]
    except (OSError, KeyError, TypeError, ValueError):
        raise AIUnavailable("dịch vụ embedding lỗi") from None
    if len(vectors) != len(texts):
        raise AIUnavailable("dịch vụ embedding trả thiếu kết quả")
    return vectors, s["embed"]


def key_of(system: str, user: str) -> str:
    return hashlib.sha256(f"{system}\0{user}".encode()).hexdigest()[:24]


def ask_json(system: str, user: str) -> Reply:
    s = _settings()
    if s["off"]:
        raise AIUnavailable("dịch vụ AI đang tắt")
    path = CACHE_DIR / (key_of(system, user) + ".json")
    problem = "chưa có khóa API"
    if s["key"]:
        try:
            data = _call(s, system, user)
        except AIUnavailable as e:
            problem = str(e)
        else:
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            saved = {"model": s["model"], "at": datetime.now().strftime("%H:%M %d/%m/%Y"), "data": data}
            path.write_text(json.dumps(saved, ensure_ascii=False, indent=1), encoding="utf-8")
            return Reply(data, s["model"], None)
    if path.is_file():
        saved = json.loads(path.read_text(encoding="utf-8"))
        return Reply(saved["data"], saved["model"], saved["at"])
    if DEMO_FILE.is_file() and (data := json.loads(DEMO_FILE.read_text(encoding="utf-8")).get(key_of(system, user))):
        return Reply(data, "", None, preset=True)
    raise AIUnavailable(problem)
