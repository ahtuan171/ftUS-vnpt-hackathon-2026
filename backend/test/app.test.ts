import express from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createPool } from '../src/db/pool.ts';
import { conflict, errorHandler } from '../src/lib/errors.ts';
import { createWorkerClient } from '../src/worker/client.ts';
import { TEST_DATABASE_URL } from './database.ts';
import { manualQueue, tempStorage } from './stubs.ts';

const storage = await tempStorage();

const log = pino({ level: 'silent' });
const worker = createWorkerClient('127.0.0.1:1');

describe('app', () => {
  const pool = createPool(TEST_DATABASE_URL);
  const app = createApp({ log, pool, worker, demoAuth: false, storage, queue: manualQueue() });
  afterAll(() => pool.end());

  it('GET /health trả ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /health trả 503 khi mất database', async () => {
    const deadPool = createPool('postgres://x:x@127.0.0.1:1/x');
    const res = await request(createApp({ log, pool: deadPool, worker, demoAuth: false, storage, queue: manualQueue() })).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('DATABASE_UNAVAILABLE');
    await deadPool.end();
  });

  it('đường dẫn lạ trả 404 đúng định dạng', async () => {
    const res = await request(app).get('/khong-co');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ code: 'NOT_FOUND', details: null });
  });

  it('JSON hỏng trả 400', async () => {
    const res = await request(app)
      .post('/api/v1/x')
      .set('Content-Type', 'application/json')
      .send('{"a":');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('BAD_REQUEST');
  });
});

describe('xử lý lỗi', () => {
  const app = express();
  app.get('/zod', () => {
    z.object({ hours: z.number() }).parse({ hours: 'x' });
  });
  app.get('/conflict', () => {
    throw conflict('CRITICAL_FINDINGS', 'Còn lỗi nghiêm trọng', { count: 1 });
  });
  app.get('/crash', async () => {
    throw new Error('mật khẩu database là abc');
  });
  app.use(errorHandler(log));

  it('sai đầu vào trả 422 kèm tên trường', async () => {
    const res = await request(app).get('/zod');
    expect(res.status).toBe(422);
    expect(res.body.details[0].path).toBe('hours');
  });

  it('vi phạm nghiệp vụ trả 409', async () => {
    const res = await request(app).get('/conflict');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      code: 'CRITICAL_FINDINGS',
      message: 'Còn lỗi nghiêm trọng',
      details: { count: 1 },
    });
  });

  it('lỗi lạ trả 500 và không lộ nội dung', async () => {
    const res = await request(app).get('/crash');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('abc');
  });
});

describe('cấu hình', () => {
  const DATABASE_URL = 'postgres://u:p@localhost:5432/bidscale';

  it('có giá trị mặc định', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      DATABASE_URL,
      WORKER_ADDRESS: '127.0.0.1:50051',
      REDIS_URL: 'redis://127.0.0.1:6379',
      STORAGE_DIR: 'storage',
      PORT: 3000,
      DEMO_AUTH: false,
      LOG_LEVEL: 'info',
    });
  });

  it('báo tên biến sai', () => {
    expect(() => loadConfig({ DATABASE_URL, PORT: 'abc' })).toThrow(/PORT/);
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
