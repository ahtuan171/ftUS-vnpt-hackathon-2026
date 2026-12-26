"""Gọi qua gRPC thật: mã lỗi phải đúng vì backend dựa vào đó để thử lại."""

import ai_worker_pb2 as pb
import ai_worker_pb2_grpc as rpc
import grpc
import pytest
import server
from engine.extract.ocr import OcrNotReady
from engine.extract.provider import ProviderBusy, ProviderNotReady


@pytest.fixture(scope="module")
def stub():
    running, port = server.start("127.0.0.1:0")
    with grpc.insecure_channel(f"127.0.0.1:{port}") as channel:
        yield rpc.AIWorkerServiceStub(channel)
    running.stop(None)


def test_all_four_calls_answer(stub):
    assert stub.MatchCapabilities(pb.MatchCapabilitiesRequest()).candidates == []
    assert stub.ClusterRequirements(pb.ClusterRequirementsRequest()).clusters == []
    assert stub.OptimizePortfolio(pb.OptimizePortfolioRequest()).status == pb.SOLVER_STATUS_OPTIMAL
    with pytest.raises(grpc.RpcError) as e:
        stub.ExtractRequirements(pb.ExtractRequirementsRequest())
    assert e.value.code() == grpc.StatusCode.INVALID_ARGUMENT


@pytest.mark.parametrize(
    ("error", "code"),
    [
        (ProviderBusy("mạng"), "UNAVAILABLE"), (ProviderNotReady("lỗi 402"), "FAILED_PRECONDITION"),
        (OcrNotReady("chưa cài"), "FAILED_PRECONDITION"), (ValueError("sai"), "INVALID_ARGUMENT"), (KeyError("x"), "INTERNAL"),
    ],
)
def test_error_codes(stub, monkeypatch, error, code):
    def fail(*args, **kwargs):
        raise error

    monkeypatch.setattr(server.extract, "extract", fail)
    with pytest.raises(grpc.RpcError) as e:
        stub.ExtractRequirements(pb.ExtractRequirementsRequest())
    assert e.value.code().name == code
    # Lỗi ngoài dự kiến thì không gửi chi tiết ra ngoài.
    assert e.value.details() == ("Lỗi trong worker, xem log" if code == "INTERNAL" else str(error))


def test_port_in_use_is_an_error(stub):
    running, port = server.start("127.0.0.1:0")
    with pytest.raises(RuntimeError):
        server.start(f"127.0.0.1:{port}")
    running.stop(None)
