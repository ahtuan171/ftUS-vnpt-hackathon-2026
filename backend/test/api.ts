import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import request from 'supertest';
import { expect } from 'vitest';
import type { z } from 'zod';
import { createApp } from '../src/app.ts';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import { DEMO_USER_IDS, seed } from '../src/db/seed.ts';
import { createWorkerClient } from '../src/worker/client.ts';
import { startFakeWorker } from '../src/worker/fake.ts';
import { TEST_DATABASE_URL } from './database.ts';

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
  const app = createApp({ log: pino({ level: 'silent' }), pool, worker, demoAuth: true });

  async function call(
    method: 'get' | 'post' | 'patch',
    path: string,
    { as = 'bidManager', body }: { as?: User; body?: object } = {},
  ) {
    const req = request(app)[method](`/api/v1${path}`).set('X-Demo-User', DEMO_USER_IDS[as]);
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
    await pool.end();
  }

  return { pool, app, worker, call, ok, stop };
}

export type Api = Awaited<ReturnType<typeof startApi>>;
