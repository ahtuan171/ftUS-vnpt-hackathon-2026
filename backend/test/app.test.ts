import express from 'express';
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { conflict, errorHandler } from '../src/lib/errors.ts';

const log = pino({ level: 'silent' });

describe('app', () => {
  const app = createApp({ log });

  it('GET /health trả ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('đường dẫn lạ trả 404 đúng định dạng', async () => {
    const res = await request(app).get('/api/v1/khong-co');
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
  it('có giá trị mặc định', () => {
    expect(loadConfig({})).toEqual({ PORT: 3000, LOG_LEVEL: 'info' });
  });

  it('báo tên biến sai', () => {
    expect(() => loadConfig({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
