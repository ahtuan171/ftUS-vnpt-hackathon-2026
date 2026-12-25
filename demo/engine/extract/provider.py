"""Adapter AI. Pipeline chỉ biết `Provider`, nên đổi VNPT sang LLM khác không ảnh hưởng phần còn lại."""

import os
from typing import Protocol


class ProviderNotReady(RuntimeError):
    """Chưa cấu hình được dịch vụ AI. App báo lỗi rõ ràng, không trả dữ liệu giả."""


class Provider(Protocol):
    def extract_requirements(self, pages: list[str]) -> list[dict]:
        """Nhận văn bản từng trang (pages[0] là trang 1).

        Trả các dict có: text, type, attribute, operator, value, unit, mandatory, page, quote.
        `quote` phải chép nguyên văn từ trang `page`. Không chắc giá trị thì để `value` là None.
        """
        ...


class VNPTProvider:
    def extract_requirements(self, pages: list[str]) -> list[dict]:
        # TODO(B): gọi SmartReader/SmartBot khi có quyền API. Quá 19:30 ngày 25/12 thì
        # viết provider LLM khác và thêm vào get_provider().
        raise ProviderNotReady("Chưa tích hợp VNPT API, đang chờ quyền truy cập")


def get_provider() -> Provider:
    name = os.environ.get("AI_PROVIDER", "vnpt")
    if name == "vnpt":
        return VNPTProvider()
    raise ProviderNotReady(f"AI_PROVIDER không hỗ trợ: {name}")
