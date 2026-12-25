import { readFile } from 'node:fs/promises';
import * as grpc from '@grpc/grpc-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AIWorkerService, createWorkerClient, type WorkerClient } from '../src/worker/client.ts';
import { startFakeWorker } from '../src/worker/fake.ts';
import type { OptimizePortfolioRequest } from '../src/worker/generated/bidscale/aiworker/v1/OptimizePortfolioRequest.ts';

const readDemo = async (file: string) =>
  JSON.parse(await readFile(new URL(`../../demo/data/${file}`, import.meta.url), 'utf8'));

let worker: Awaited<ReturnType<typeof startFakeWorker>>;
let client: WorkerClient;
beforeAll(async () => {
  worker = await startFakeWorker();
  client = createWorkerClient(worker.address);
});
afterAll(() => {
  client.close();
  worker.stop();
});

const DEADLINE = '2027-01-15T17:00:00+07:00';

/** Bộ mẫu ở dạng gửi solver. */
async function portfolio(sharing: boolean, hours: Record<string, number> = {}) {
  const [company, tasks, tenders] = await Promise.all(
    ['company.json', 'tasks.json', 'tenders.json'].map(readDemo),
  );
  return {
    bid_cases: tenders.map((t: any) => ({ bid_case_id: t.id, deadline: DEADLINE, priority: t.priority })),
    tasks: tasks.flatMap((t: any) => {
      const base = { work_minutes: t.minutes, skills: [{ skill_code: t.skill, min_proficiency: 1 }] };
      const use = (id: string, review_minutes: number) => ({ bid_case_id: id, review_minutes });
      return t.shared && !sharing
        ? t.tender_ids.map((id: string) => ({ ...base, task_id: `${t.id}-${id}`, uses: [use(id, 0)] }))
        : [{ ...base, task_id: t.id, uses: t.tender_ids.map((id: string) => use(id, t.review_minutes)) }];
    }),
    employees: company.staff.map((s: any) => ({
      employee_id: s.id,
      skills: s.skills.map((skill_code: string) => ({ skill_code, proficiency: 3 })),
      windows: [
        {
          window_id: s.id,
          start: '2026-12-28T00:00:00+07:00',
          end: DEADLINE,
          available_minutes: (hours[s.id] ?? s.hours) * 60,
        },
      ],
    })),
    time_limit_seconds: 8,
  } satisfies OptimizePortfolioRequest;
}

describe('OptimizePortfolio', () => {
  it.each([
    ['tắt dùng chung', false, {}, ['T1', 'T2'], 3600],
    ['bật dùng chung', true, {}, ['T1', 'T2', 'T3'], 3990],
    ['NV4 còn 23 giờ', true, { NV4: 23 }, ['T1', 'T2'], 2960],
  ])('%s ra đúng bộ mẫu', async (_name, sharing, hours, selected, minutes) => {
    const req = await portfolio(sharing, hours);
    const res = await client.optimizePortfolio(req);
    expect(res.status).toBe('SOLVER_STATUS_FEASIBLE');
    expect(res.selected_bid_case_ids).toEqual(selected);
    expect(res.total_minutes).toBe(minutes);

    const used = new Map<string, number>();
    for (const w of res.assignments.flatMap((a) => a.windows)) {
      used.set(w.window_id, (used.get(w.window_id) ?? 0) + w.minutes);
    }
    expect([...used.values()].reduce((a, b) => a + b, 0)).toBe(minutes);
    for (const e of req.employees) {
      expect(used.get(e.employee_id) ?? 0).toBeLessThanOrEqual(e.windows[0].available_minutes);
    }
  });

  it('nêu kỹ năng thiếu của gói bị loại', async () => {
    const res = await client.optimizePortfolio(await portfolio(true, { NV4: 23 }));
    expect(res.excluded).toMatchObject([
      { bid_case_id: 'T3', shortages: [{ skill_code: 'tech', need_minutes: 1440, have_minutes: 1380 }] },
    ]);
  });

  it('chỉ còn 1 gói dùng việc chung thì không tính phút kiểm tra', async () => {
    const req = await portfolio(true);
    const res = await client.optimizePortfolio({ ...req, bid_cases: req.bid_cases.slice(0, 1) });
    expect(res.total_minutes).toBe(30 * 60);
    expect(res.assignments.every((a) => a.review_bid_case_id === '')).toBe(true);
  });

  it('không dùng giờ sau hạn nộp', async () => {
    const req = await portfolio(true);
    const early = req.bid_cases.map((c: any) => ({ ...c, deadline: '2027-01-01T17:00:00+07:00' }));
    const res = await client.optimizePortfolio({ ...req, bid_cases: early });
    expect(res.selected_bid_case_ids).toEqual([]);
  });

  it('gói bắt buộc không làm kịp thì báo INFEASIBLE', async () => {
    const req = await portfolio(true, { NV4: 0 });
    const bid_cases = req.bid_cases.map((c: any) => ({ ...c, mandatory: c.bid_case_id === 'T3' }));
    const res = await client.optimizePortfolio({ ...req, bid_cases });
    expect(res.status).toBe('SOLVER_STATUS_INFEASIBLE');
    expect(res.excluded.map((e) => e.bid_case_id)).toEqual(['T3']);
    expect(res.assignments).toEqual([]);
  });
});

it('ExtractRequirements phân biệt được thiếu giá trị với giá trị 0', async () => {
  const res = await client.extractRequirements({ pdf: Buffer.from('%PDF-') });
  expect(res.requirements).toHaveLength(8);
  const by = (attribute: string) => res.requirements.find((r) => r.constraint?.attribute === attribute);
  expect(by('ram')?.constraint?.value).toBe(16);
  expect(by('iso_9001')?.constraint?.value).toBeUndefined();
  expect(res.submission_deadline).toBeUndefined();
  expect(by('ram')).toMatchObject({ page_no: 23, source_quote: 'RAM tối thiểu 16 GB' });
});

it('MatchCapabilities và ClusterRequirements ghép theo thuộc tính', async () => {
  const requirement = (requirement_id: string, attribute: string) => ({
    requirement_id,
    text: attribute,
    constraint: { attribute },
  });
  const match = await client.matchCapabilities({
    requirements: [requirement('R1', 'ram'), requirement('R2', 'iso_9001')],
    capabilities: [{ capability_id: 'C1', attributes: [{ attribute: 'ssd' }, { attribute: 'ram' }] }],
    max_candidates: 3,
  });
  expect(match.candidates.map((c) => [c.requirement_id, c.capability_id])).toEqual([['R1', 'C1']]);

  const item = (item_id: string, bid_case_id: string, attribute: string) => ({
    item_id,
    bid_case_id,
    requirement: requirement(item_id, attribute),
  });
  const cluster = await client.clusterRequirements({
    items: [item('a', 'T1', 'ram'), item('b', 'T2', 'ram'), item('c', 'T1', 'ssd'), item('d', 'T1', 'ssd')],
  });
  expect(cluster.clusters.map((c) => c.members.map((m) => m.item_id))).toEqual([['a', 'b']]);
});

describe('lỗi worker trả 503', () => {
  it('worker không chạy', async () => {
    const dead = createWorkerClient('127.0.0.1:1');
    await expect(dead.matchCapabilities({})).rejects.toMatchObject({
      status: 503,
      code: 'WORKER_UNAVAILABLE',
    });
    dead.close();
  });

  it('đầu vào bị worker từ chối', async () => {
    await expect(client.extractRequirements({})).rejects.toMatchObject({
      status: 503,
      code: 'WORKER_ERROR',
      details: { grpc_status: 'INVALID_ARGUMENT' },
    });
  });

  it('quá hạn', async () => {
    const server = new grpc.Server();
    const never = () => {};
    server.addService(AIWorkerService.service, {
      ExtractRequirements: never,
      MatchCapabilities: never,
      ClusterRequirements: never,
      OptimizePortfolio: never,
    });
    const port = await new Promise<number>((resolve, reject) =>
      server.bindAsync('127.0.0.1:0', grpc.ServerCredentials.createInsecure(), (e, p) =>
        e ? reject(e) : resolve(p),
      ),
    );
    const slow = createWorkerClient(`127.0.0.1:${port}`, { optimizePortfolio: 50 });
    await expect(slow.optimizePortfolio({})).rejects.toMatchObject({ code: 'WORKER_TIMEOUT' });
    slow.close();
    server.forceShutdown();
  });
});
