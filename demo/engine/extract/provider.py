"""Adapter AI. Pipeline chỉ biết `Provider`, nên đổi VNPT sang LLM khác không ảnh hưởng phần còn lại."""

import os
from typing import Protocol


class ProviderNotReady(RuntimeError):
    """Không dùng được dịch vụ AI: chưa cấu hình hoặc gọi lỗi. App báo lỗi rõ ràng, không trả dữ liệu giả."""


class ProviderBusy(ProviderNotReady):
    """Lỗi tạm thời (mạng, quá tải), đã thử lại vài lần. Gọi lại sau có thể được."""


class Provider(Protocol):
    def extract_requirements(self, pages: list[str]) -> list[dict]:
        """Nhận văn bản từng trang (pages[0] là trang 1).

        Trả các dict có: text, type, attribute, operator, value, unit, mandatory, page, quote.
        `quote` phải chép nguyên văn từ trang `page`. Không chắc giá trị thì để `value` là None.
        """
        ...


class VNPTProvider:
    def extract_requirements(self, pages: list[str]) -> list[dict]:
        # TODO(B): gọi SmartReader/SmartBot khi có quyền API.
        raise ProviderNotReady("Chưa tích hợp VNPT API, đang chờ quyền truy cập")


def get_provider() -> Provider:
    name = os.environ.get("AI_PROVIDER") or "vnpt"
    if name == "vnpt":
        return VNPTProvider()
    if name == "openrouter":
        from .openrouter import DEFAULT_MODEL, OpenRouterProvider

        api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
        if not api_key:
            raise ProviderNotReady("Chưa đặt OPENROUTER_API_KEY")
        return OpenRouterProvider(api_key, os.environ.get("OPENROUTER_MODEL") or DEFAULT_MODEL)
    raise ProviderNotReady(f"AI_PROVIDER không hỗ trợ: {name}")
