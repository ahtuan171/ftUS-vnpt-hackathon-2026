import { readFile } from 'node:fs/promises';
import * as grpc from '@grpc/grpc-js';
import { AIWorkerService, CHANNEL_OPTIONS } from './client.ts';
import { fakeOptimize } from './fake-solver.ts';
import type { AIWorkerServiceHandlers } from './generated/bidscale/aiworker/v1/AIWorkerService.ts';
import type { ClusterItem__Output } from './generated/bidscale/aiworker/v1/ClusterItem.ts';
import type { RequirementDraft } from './generated/bidscale/aiworker/v1/RequirementDraft.ts';

/** Yêu cầu của gói T1 trong bộ mẫu; trả về cho mọi HSMT được gửi lên. */
async function sampleDrafts(): Promise<RequirementDraft[]> {
  const file = new URL('../../../demo/data/requirements.json', import.meta.url);
  const rows: Record<string, never>[] = JSON.parse(await readFile(file, 'utf8'));
  return rows
    .filter((r) => r.tender_id === 'T1')
    .map((r) => ({
      text: r.text,
      category: `REQUIREMENT_CATEGORY_${String(r.type).toUpperCase()}` as RequirementDraft['category'],
      mandatory_status: r.mandatory ? 'MANDATORY_STATUS_MANDATORY' : 'MANDATORY_STATUS_SCORED',
      constraint: {
        attribute: r.attribute,
        operator: `CONSTRAINT_OPERATOR_${String(r.operator).toUpperCase()}` as 'CONSTRAINT_OPERATOR_GTE',
        value: r.value ?? undefined,
        unit: r.unit ?? '',
      },
      page_no: r.page,
      source_quote: r.quote,
      needs_review: r.needs_review,
    }));
}

/** Bọc hàm xử lý thường thành handler gRPC; lỗi thành INVALID_ARGUMENT. */
function unary<Req, Res>(fn: (req: Req) => Res | Promise<Res>): grpc.handleUnaryCall<Req, Res> {
  return async (call, callback) => {
    try {
      callback(null, await fn(call.request));
    } catch (err) {
      callback({ code: grpc.status.INVALID_ARGUMENT, details: String(err) });
    }
  };
}

const handlers: AIWorkerServiceHandlers = {
  ExtractRequirements: unary(async (req) => {
    if (!req.source) throw new Error('Thiếu pdf hoặc page_texts');
    return { requirements: await sampleDrafts(), page_count: 30 };
  }),

  // Ghép theo mã thuộc tính giống hệt nhau.
  MatchCapabilities: unary((req) => ({
    candidates: req.requirements.flatMap((r) =>
      req.capabilities
        .filter((c) => c.attributes.some((a) => a.attribute && a.attribute === r.constraint?.attribute))
        .slice(0, req.max_candidates || undefined)
        .map((c) => ({
          requirement_id: r.requirement_id,
          capability_id: c.capability_id,
          score: 0.9,
          reason: `Cùng thuộc tính ${r.constraint?.attribute}`,
        })),
    ),
  })),

  ClusterRequirements: unary((req) => {
    const groups = new Map<string, ClusterItem__Output[]>();
    for (const item of req.items) {
      const attribute = item.requirement?.constraint?.attribute;
      if (attribute) groups.set(attribute, [...(groups.get(attribute) ?? []), item]);
    }
    return {
      clusters: [...groups]
        .filter(([, items]) => new Set(items.map((i) => i.bid_case_id)).size >= 2)
        .map(([attribute, items]) => ({
          label: items[0]!.requirement!.text,
          reason: `Cùng thuộc tính ${attribute}`,
          members: items.map((i) => ({ item_id: i.item_id, similarity: 0.9 })),
        })),
    };
  }),

  OptimizePortfolio: unary(fakeOptimize),
};

/** Worker giả để chạy backend khi chưa có worker của B. `port` 0 là chọn cổng trống. */
export async function startFakeWorker(port = 0): Promise<{ address: string; stop: () => void }> {
  const server = new grpc.Server(CHANNEL_OPTIONS);
  server.addService(AIWorkerService.service, handlers);
  const bound = await new Promise<number>((resolve, reject) => {
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (err, p) =>
      err ? reject(err) : resolve(p),
    );
  });
  return { address: `127.0.0.1:${bound}`, stop: () => server.forceShutdown() };
}
