import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import request from 'supertest';
import { expect } from 'vitest';
import type { z } from 'zod';
import { Assessment, BidCase, UploadResult } from '../src/contracts/bidexpand.ts';
import { Cluster } from '../src/contracts/bidscale.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { createApp } from '../src/app.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import { DEMO_USER_IDS, seed } from '../src/db/seed.ts';
import { createWorkerClient } from '../src/worker/client.ts';
import { startFakeWorker } from '../src/worker/fake.ts';
import { TEST_DATABASE_URL } from './database.ts';
import { manualQueue, tempStorage } from './stubs.ts';

type User = keyof typeof DEMO_USER_IDS;

/**
 * API chạy trên một database riêng có sẵn dữ liệu mẫu, để các file test sửa dữ liệu
 * mà không ảnh hưởng nhau.
 */
export async function startApi() {
  const name = `api_${randomUUID().replaceAll('-', '')}_test`;
  const admin = createPool(TEST_DATABASE_URL);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${name}`;
  const pool = createPool(url.href);
  await migrate(pool);
  await seed(pool);
  const fake = await startFakeWorker();
  const worker = createWorkerClient(fake.address);
  const log = pino({ level: process.env.TEST_LOG ?? 'silent' });
  const storage = await tempStorage();
  const queue = manualQueue();
  const app = createApp({ log, pool, worker, demoAuth: true, storage, queue });

  async function call(
    method: 'get' | 'post' | 'patch',
    path: string,
    { as = 'bidManager', body }: { as?: User; body?: object } = {},
  ) {
    const req = request(api.app)[method](`/api/v1${path}`).set('X-Demo-User', DEMO_USER_IDS[as]);
    return body ? req.send(body) : req;
  }

  /** Gọi API và kiểm tra kết quả đúng hợp đồng, không thừa không thiếu trường. */
  async function ok<T extends z.ZodType>(
    schema: T,
    method: 'get' | 'post' | 'patch',
    path: string,
    options?: { as?: User; body?: object },
  ): Promise<z.output<T>> {
    const res = await call(method, path, options);
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const parsed = schema.parse(res.body);
    expect(parsed).toEqual(res.body);
    return parsed;
  }

  async function stop() {
    worker.close();
    fake.stop();
    // Database tạm được xóa ở global-setup, khi mọi kết nối đã đóng hẳn.
    await api.pool.end();
  }

  const api = { url: url.href, log, pool, app, worker, storage, queue, call, ok, stop };
  return api;
}

export type Api = Awaited<ReturnType<typeof startApi>>;

const TENDER_CODES = ['T1', 'T2', 'T3'] as const;
export type CaseIds = Record<(typeof TENDER_CODES)[number], string>;

/** Theo đuổi, đánh giá và duyệt cả 3 gói mẫu: T1 là Bid, T2 và T3 là Conditional Bid. */
export async function qualifyAll(api: Api): Promise<CaseIds> {
  const ids = {} as CaseIds;
  for (const [i, code] of TENDER_CODES.entries()) {
    const body = { tender_id: stableId(`tender:${code}`), priority: 3 - i };
    ids[code] = (await api.ok(BidCase, 'post', '/bid-cases', { body })).bid_case_id;
    const run = await api.ok(Assessment, 'post', `/bid-cases/${ids[code]}/assessments`);
    await api.ok(Assessment, 'post', `/assessments/${run.assessment_run_id}/decision`, {
      as: 'approver',
      body: { decision: run.recommendation },
    });
  }
  return ids;
}

/** Phân tích và duyệt cả 5 việc dùng chung của bộ mẫu. */
export async function approveSharing(api: Api, cases: CaseIds): Promise<void> {
  const body = { bid_case_ids: Object.values(cases) };
  const { items } = await api.ok(list(Cluster), 'post', '/consolidation/analyze', { body });
  for (const { cluster_id } of items) {
    await api.ok(Cluster, 'post', `/clusters/${cluster_id}/decision`, { body: { decision: 'APPROVED' } });
  }
}

export const pdf = (content: string) => Buffer.from(`%PDF-1.7\n${content}`);
export const postFile = (api: Api, file: Buffer, name = 'HSMT máy tính.pdf', fields: Record<string, string> = {}) =>
  request(api.app)
    .post('/api/v1/tenders/upload')
    .set('X-Demo-User', DEMO_USER_IDS.bidManager)
    .field(fields)
    .attach('file', file, name);

/** Một tiến trình backend khác trên cùng database, như khi tắt rồi bật lại. */
export function restartApp(api: Api) {
  const pool = createPool(api.url);
  const { log, worker, storage, queue } = api;
  return { pool, app: createApp({ log, pool, worker, demoAuth: true, storage, queue }) };
}

/** Tải một PDF có nội dung cho trước; nội dung giống nhau thì là file trùng. */
export async function uploadPdf(api: Api, content: string, fields?: Record<string, string>) {
  const res = await postFile(api, pdf(content), undefined, fields);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return UploadResult.parse(res.body);
}
