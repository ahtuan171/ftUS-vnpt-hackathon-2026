"""Máy chủ gRPC cho backend. Không giữ trạng thái, không ghi database.

    uv run --env-file ../demo/.env python server.py
"""

import logging
import os
import signal
import time
from concurrent.futures import ThreadPoolExecutor

import ai_worker_pb2_grpc as rpc
import grpc
from services import cluster, extract, match, solver  # phải đứng trước `engine`: gói này thêm đường dẫn tới demo

from engine.extract.ocr import OcrNotReady
from engine.extract.provider import ProviderBusy, ProviderNotReady

log = logging.getLogger("ai-worker")

DEFAULT_ADDRESS = "127.0.0.1:50051"
MAX_MESSAGE_BYTES = 52 * 1024 * 1024  # PDF tối đa 50 MB cộng phần bao, giống backend


def status_of(error: Exception) -> grpc.StatusCode:
    """Backend chỉ tự thử lại khi nhận UNAVAILABLE, nên mã này dành riêng cho lỗi tạm thời."""
    if isinstance(error, ProviderBusy):
        return grpc.StatusCode.UNAVAILABLE
    if isinstance(error, (ProviderNotReady, OcrNotReady)):
        return grpc.StatusCode.FAILED_PRECONDITION
    if isinstance(error, TimeoutError):
        return grpc.StatusCode.CANCELLED
    if isinstance(error, ValueError):
        return grpc.StatusCode.INVALID_ARGUMENT
    return grpc.StatusCode.INTERNAL


def handle(name: str, work, request, context):
    started = time.monotonic()
    try:
        response = work()
    except Exception as e:
        code = status_of(e)
        unexpected = code == grpc.StatusCode.INTERNAL
        log.error("%s %s: %s %s", name, request.meta.request_id, code.name, e, exc_info=unexpected)
        context.abort(code, "Lỗi trong worker, xem log" if unexpected else str(e))
    log.info("%s %s: xong sau %.1f giây", name, request.meta.request_id, time.monotonic() - started)
    return response


class Worker(rpc.AIWorkerServiceServicer):
    def ExtractRequirements(self, request, context):
        return handle("Extract", lambda: extract.extract(request, still_wanted=context.is_active), request, context)

    def MatchCapabilities(self, request, context):
        return handle("Match", lambda: match.match(request), request, context)

    def ClusterRequirements(self, request, context):
        return handle("Cluster", lambda: cluster.cluster(request), request, context)

    def OptimizePortfolio(self, request, context):
        return handle("Optimize", lambda: solver.optimize(request), request, context)


def start(address: str) -> tuple[grpc.Server, int]:
    """Trả máy chủ và cổng thật (hữu ích khi `address` dùng cổng 0)."""
    server = grpc.server(
        ThreadPoolExecutor(8),
        options=[
            ("grpc.max_receive_message_length", MAX_MESSAGE_BYTES),
            ("grpc.max_send_message_length", MAX_MESSAGE_BYTES),
            ("grpc.so_reuseport", 0),  # cổng đang bị worker khác dùng thì báo lỗi, không chạy chồng
        ],
    )
    rpc.add_AIWorkerServiceServicer_to_server(Worker(), server)
    port = server.add_insecure_port(address)
    server.start()
    return server, port


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    server, port = start(os.environ.get("WORKER_ADDRESS") or DEFAULT_ADDRESS)
    log.info("Worker AI đang nghe ở cổng %s, AI_PROVIDER=%s", port, os.environ.get("AI_PROVIDER") or "vnpt")
    for s in (signal.SIGINT, signal.SIGTERM):
        signal.signal(s, lambda *_: server.stop(grace=5))
    server.wait_for_termination()
