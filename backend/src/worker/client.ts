import { fileURLToPath } from 'node:url';
import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { AppError } from '../lib/errors.ts';
import type { ProtoGrpcType } from './generated/ai_worker.ts';
import type { ClusterRequirementsRequest } from './generated/bidscale/aiworker/v1/ClusterRequirementsRequest.ts';
import type { ClusterRequirementsResponse__Output } from './generated/bidscale/aiworker/v1/ClusterRequirementsResponse.ts';
import type { ExtractRequirementsRequest } from './generated/bidscale/aiworker/v1/ExtractRequirementsRequest.ts';
import type { ExtractRequirementsResponse__Output } from './generated/bidscale/aiworker/v1/ExtractRequirementsResponse.ts';
import type { MatchCapabilitiesRequest } from './generated/bidscale/aiworker/v1/MatchCapabilitiesRequest.ts';
import type { MatchCapabilitiesResponse__Output } from './generated/bidscale/aiworker/v1/MatchCapabilitiesResponse.ts';
import type { OptimizePortfolioRequest } from './generated/bidscale/aiworker/v1/OptimizePortfolioRequest.ts';
import type { OptimizePortfolioResponse__Output } from './generated/bidscale/aiworker/v1/OptimizePortfolioResponse.ts';

// Phải khớp với tùy chọn của `npm run proto:gen`, nếu không kiểu sinh ra sẽ sai với dữ liệu thật.
const definition = loadSync(fileURLToPath(new URL('../../../proto/ai_worker.proto', import.meta.url)), {
  keepCase: true,
  enums: String,
  longs: Number,
  defaults: true,
  oneofs: true,
});

export const { AIWorkerService } = (grpc.loadPackageDefinition(definition) as unknown as ProtoGrpcType)
  .bidscale.aiworker.v1;

const MAX_MESSAGE_BYTES = 52 * 1024 * 1024; // PDF tối đa 50 MB cộng phần bao
export const CHANNEL_OPTIONS: grpc.ChannelOptions = {
  'grpc.max_receive_message_length': MAX_MESSAGE_BYTES,
  'grpc.max_send_message_length': MAX_MESSAGE_BYTES,
};

/** Thời gian chờ tối đa của từng lời gọi, tính bằng mili giây. */
const DEADLINE_MS = {
  extractRequirements: 360_000,
  matchCapabilities: 60_000,
  clusterRequirements: 60_000,
  optimizePortfolio: 12_000,
};

export interface WorkerClient {
  extractRequirements(req: ExtractRequirementsRequest): Promise<ExtractRequirementsResponse__Output>;
  matchCapabilities(req: MatchCapabilitiesRequest): Promise<MatchCapabilitiesResponse__Output>;
  clusterRequirements(req: ClusterRequirementsRequest): Promise<ClusterRequirementsResponse__Output>;
  optimizePortfolio(req: OptimizePortfolioRequest): Promise<OptimizePortfolioResponse__Output>;
  close(): void;
}

type Unary<Req, Res> = (
  req: Req,
  options: grpc.CallOptions,
  callback: (err: grpc.ServiceError | null, res?: Res) => void,
) => grpc.ClientUnaryCall;

function toAppError(err: grpc.ServiceError): AppError {
  const details = { grpc_status: grpc.status[err.code] };
  switch (err.code) {
    case grpc.status.UNAVAILABLE:
      return new AppError(503, 'WORKER_UNAVAILABLE', 'Worker AI chưa sẵn sàng', details);
    case grpc.status.DEADLINE_EXCEEDED:
      return new AppError(503, 'WORKER_TIMEOUT', 'Worker AI xử lý quá lâu', details);
    default:
      return new AppError(503, 'WORKER_ERROR', 'Worker AI gặp lỗi', details);
  }
}

export function createWorkerClient(
  address: string,
  deadlines: Partial<typeof DEADLINE_MS> = {},
): WorkerClient {
  const client = new AIWorkerService(address, grpc.credentials.createInsecure(), CHANNEL_OPTIONS);
  const limits = { ...DEADLINE_MS, ...deadlines };

  function call<Req, Res>(method: Unary<Req, Res>, ms: number) {
    return (req: Req) =>
      new Promise<Res>((resolve, reject) => {
        method.call(client, req, { deadline: Date.now() + ms }, (err, res) => {
          if (err) reject(toAppError(err));
          else resolve(res!);
        });
      });
  }

  return {
    extractRequirements: call(client.ExtractRequirements, limits.extractRequirements),
    matchCapabilities: call(client.MatchCapabilities, limits.matchCapabilities),
    clusterRequirements: call(client.ClusterRequirements, limits.clusterRequirements),
    optimizePortfolio: call(client.OptimizePortfolio, limits.optimizePortfolio),
    close: () => client.close(),
  };
}
