import express from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createPool } from '../src/db/pool.ts';
import { DEMO_TENANT_ID, DEMO_USER_IDS, seed } from '../src/db/seed.ts';
import { errorHandler } from '../src/lib/errors.ts';
import { authenticate, requireRole } from '../src/modules/auth/middleware.ts';
import { createWorkerClient } from '../src/worker/client.ts';
import { TEST_DATABASE_URL } from './database.ts';
import { manualQueue, tempStorage } from './stubs.ts';

const storage = await tempStorage();

const log = pino({ level: 'silent' });
const worker = createWorkerClient('127.0.0.1:1');
const pool = createPool(TEST_DATABASE_URL);
beforeAll(() => seed(pool));
afterAll(() => pool.end());

describe('người dùng minh họa', () => {
  const app = createApp({ log, pool, worker, demoAuth: true, storage, queue: manualQueue() });
  const me = (user: string) => request(app).get('/api/v1/me').set('X-Demo-User', user);

  it('GET /demo-users trả 2 người, không kèm email hay mật khẩu', async () => {
    const res = await request(app).get('/api/v1/demo-users');
    expect(res.status).toBe(200);
    expect(res.body.items.map((u: { roles: string[] }) => u.roles).sort()).toEqual([
      ['APPROVER'],
      ['BID_MANAGER'],
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/email|password/);
  });

  it('GET /me trả công ty và vai trò của người trong header', async () => {
    const res = await me(DEMO_USER_IDS.bidManager);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tenant_id: DEMO_TENANT_ID, roles: ['BID_MANAGER'] });
  });

  it('thiếu header, sai định dạng hoặc người lạ thì trả 401', async () => {
    expect((await request(app).get('/api/v1/me')).status).toBe(401);
    expect((await me("' OR 1=1")).status).toBe(401);
    expect((await me(DEMO_TENANT_ID)).status).toBe(401);
  });

  it('không bật DEMO_AUTH thì header không có tác dụng', async () => {
    const off = createApp({ log, pool, worker, demoAuth: false, storage, queue: manualQueue() });
    expect((await request(off).get('/api/v1/demo-users')).status).toBe(401);
    const res = await request(off).get('/api/v1/me').set('X-Demo-User', DEMO_USER_IDS.approver);
    expect(res.status).toBe(401);
  });
});

it('đổi người dùng thì quyền duyệt đổi theo', async () => {
  const app = express();
  app.post('/approve', authenticate(pool, true), requireRole('APPROVER'), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler(log));
  const approve = (user: string) => request(app).post('/approve').set('X-Demo-User', user);

  expect((await approve(DEMO_USER_IDS.approver)).status).toBe(200);
  const res = await approve(DEMO_USER_IDS.bidManager);
  expect(res.status).toBe(403);
  expect(res.body.code).toBe('FORBIDDEN');
});
