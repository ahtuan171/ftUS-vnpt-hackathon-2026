"""Phần chung khi gọi LLM: mức dùng gửi về backend."""

import hashlib
import time

import ai_worker_pb2 as pb


def prompt_version(*prompts: str) -> str:
    """Đổi chữ trong prompt thì phiên bản tự đổi theo."""
    return hashlib.sha256("\n".join(prompts).encode()).hexdigest()[:12]


def usage_of(provider, version: str, started: float) -> pb.AIUsageMetrics:
    """`started` lấy từ `time.monotonic()`."""
    usage = getattr(provider, "usage", {})
    return pb.AIUsageMetrics(
        provider=type(provider).__name__.removesuffix("Provider").lower(),
        model_version=getattr(provider, "model", ""),
        prompt_version=version,
        input_tokens=usage.get("input_tokens", 0),
        output_tokens=usage.get("output_tokens", 0),
        latency_ms=round((time.monotonic() - started) * 1000),
        estimated_cost_usd=usage.get("cost_usd", 0),
    )
