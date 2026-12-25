import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { ReviewDecision } from '../src/contracts/common.ts';
import { buildOpenApi, endpoints } from '../src/contracts/openapi.ts';

it('openapi.json khớp với code (chạy `npm run openapi` nếu lỗi)', async () => {
  const saved = await readFile(new URL('../openapi.json', import.meta.url), 'utf8');
  expect(JSON.parse(saved)).toEqual(JSON.parse(JSON.stringify(buildOpenApi())));
});

it('không khai báo trùng đường dẫn', () => {
  const keys = endpoints.map((e) => `${e.method} ${e.path}`);
  expect(new Set(keys).size).toBe(keys.length);
});

describe('ví dụ đúng với schema', () => {
  it.each(endpoints.map((e) => [`${e.method} ${e.path}`, e] as const))('%s', (_name, e) => {
    if (e.body) e.body.schema.parse(e.body.example);
    if (!e.response) return;
    // So lại kết quả để bắt cả trường thừa mà Zod tự bỏ đi.
    const examples = e.response.examples ? Object.values(e.response.examples) : [e.response.example];
    for (const example of examples) expect(e.response.schema.parse(example)).toEqual(example);
  });
});

it('từ chối phải có lý do', () => {
  expect(ReviewDecision.safeParse({ decision: 'REJECTED' }).success).toBe(false);
  expect(ReviewDecision.safeParse({ decision: 'REJECTED', reason: 'Thiếu giờ' }).success).toBe(true);
});
