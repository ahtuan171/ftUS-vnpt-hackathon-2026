import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Assessment, BidCase, ExtractionJob, Requirement, Tender, UploadResult } from '../src/contracts/bidexpand.ts';
import { list } from '../src/contracts/common.ts';
import { DEMO_USER_IDS } from '../src/db/seed.ts';
import { AppError } from '../src/lib/errors.ts';
import { createJobQueue, type JobQueue } from '../src/modules/extraction/queue.ts';
import { requeueOpenJobs, runJob } from '../src/modules/extraction/service.ts';
import { type Api, startApi } from './api.ts';
import { TEST_REDIS_URL } from './database.ts';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());
beforeEach(() => vi.restoreAllMocks());

const pdf = (content: string) => Buffer.from(`%PDF-1.7\n${content}`);
const post = (file: Buffer, name = 'HSMT máy tính.pdf', fields: Record<string, string> = {}) =>
  request(api.app).post('/api/v1/tenders/upload').set('X-Demo-User', DEMO_USER_IDS.bidManager).field(fields).attach('file', file, name);
async function upload(content: string, fields?: Record<string, string>) {
  const res = await post(pdf(content), undefined, fields);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return UploadResult.parse(res.body);
}
const run = (jobId: string, lastAttempt = true) => runJob(api, jobId, lastAttempt);
const jobOf = (id: string) => api.ok(ExtractionJob, 'get', `/jobs/${id}`);
const tenderOf = async (id: string) =>
  (await api.ok(list(Tender), 'get', '/tenders')).items.find((t) => t.tender_id === id)!;
const requirementsOf = async (tenderId: string) =>
  (await api.ok(list(Requirement), 'get', `/tenders/${tenderId}/requirements`)).items;
const failWorker = (code: string) =>
  vi.spyOn(api.worker, 'extractRequirements').mockRejectedValue(new AppError(503, code, 'lỗi thử'));

describe('tải file', () => {
  it('tạo gói riêng của công ty, giữ tên tiếng Việt, xếp job vào hàng đợi', async () => {
    const { duplicate, job } = await upload('mới');
    expect([duplicate, job.status, api.queue.waiting.at(-1)]).toEqual([false, 'QUEUED', job.job_id]);
    expect(await tenderOf(job.tender_id)).toMatchObject({
      title: 'HSMT máy tính', submission_deadline_at: null, requirement_count: 0, extraction: job,
    });
    const { rows } = await api.pool.query('SELECT owner_tenant_id FROM tender WHERE tender_id = $1', [job.tender_id]);
    expect(rows[0].owner_tenant_id).not.toBeNull();
  });

  it('tải trùng, kể cả cùng lúc, không tạo bản thứ hai', async () => {
    const results = await Promise.all([upload('trùng'), upload('trùng'), upload('trùng')]);
    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(new Set(results.map((r) => r.job.tender_id)).size).toBe(1);
  });

  it('từ chối file sai', async () => {
    const before = await api.pool.query('SELECT count(*) FROM tender');
    const word = await post(Buffer.from('PK không phải pdf'), 'gia-dang.pdf');
    expect([word.status, word.body.code]).toEqual([422, 'NOT_A_PDF']);
    const large = await post(Buffer.concat([pdf(''), Buffer.alloc(50 * 1024 * 1024)]));
    expect([large.status, large.body.code]).toEqual([413, 'FILE_TOO_LARGE']);
    const json = await api.call('post', '/tenders/upload', { body: {} });
    expect([json.status, json.body.code]).toEqual([422, 'INVALID_UPLOAD']);
    const badDeadline = await post(pdf('hạn sai'), 'a.pdf', { submission_deadline_at: '15/01/2027' });
    expect([badDeadline.status, badDeadline.body.code]).toEqual([422, 'VALIDATION_ERROR']);
    expect((await api.pool.query('SELECT count(*) FROM tender')).rows).toEqual(before.rows);
  });

  it('hàng đợi mất kết nối thì vẫn nhận file, job chờ được đưa lại sau', async () => {
    vi.spyOn(api.queue, 'add').mockRejectedValueOnce(new Error('redis tắt'));
    const { job } = await upload('redis tắt');
    expect(job.status).toBe('QUEUED');
    api.queue.waiting.length = 0;
    await requeueOpenJobs(api.pool, api.queue);
    expect(api.queue.waiting).toContain(job.job_id);
  });
});

describe('chạy job', () => {
  it('lưu yêu cầu kèm trang, câu gốc; đánh giá được sau khi có hạn nộp', async () => {
    const { job } = await upload('chạy', { submission_deadline_at: '2027-01-15T17:00:00+07:00', code: 'IB-01' });
    await run(job.job_id);
    expect(await jobOf(job.job_id)).toMatchObject({ status: 'SUCCEEDED', error: null });
    const items = await requirementsOf(job.tender_id);
    expect(items).toHaveLength(8);
    expect(items[0]!.sources[0]).toMatchObject({ document_title: 'HSMT máy tính.pdf', page_no: expect.any(Number), source_quote: expect.any(String) });

    const body = { tender_id: job.tender_id };
    const { bid_case_id } = await api.ok(BidCase, 'post', '/bid-cases', { body });
    const assessed = await api.ok(Assessment, 'post', `/bid-cases/${bid_case_id}/assessments`);
    expect(assessed.recommendation).toBe('BID');

    await run(job.job_id); // Chạy lại cùng job không thêm gì
    expect(await requirementsOf(job.tender_id)).toHaveLength(8);
  });

  it('yêu cầu cần xem lại không thể Đạt; hạn nộp lấy từ AI khi người dùng bỏ trống', async () => {
    const response = await api.worker.extractRequirements({ pdf: pdf('') });
    vi.spyOn(api.worker, 'extractRequirements').mockResolvedValue({
      ...response,
      submission_deadline: '2027-01-15T17:00:00+07:00',
      requirements: response.requirements.map((r) => ({ ...r, source_quote: '' })),
    });
    const { job } = await upload('cần xem lại');
    await run(job.job_id);
    const tender = await tenderOf(job.tender_id);
    expect(tender).toMatchObject({ needs_review_count: 8, submission_deadline_at: '2027-01-15T10:00:00.000Z' });
    const { bid_case_id } = await api.ok(BidCase, 'post', '/bid-cases', { body: { tender_id: job.tender_id } });
    const { counts } = await api.ok(Assessment, 'post', `/bid-cases/${bid_case_id}/assessments`);
    expect(counts.VERIFIED_MET).toBe(0);
  });

  it('gói chưa có yêu cầu thì không đánh giá được', async () => {
    const { job } = await upload('rỗng', { submission_deadline_at: '2027-01-15T17:00:00+07:00' });
    const { bid_case_id } = await api.ok(BidCase, 'post', '/bid-cases', { body: { tender_id: job.tender_id } });
    const res = await api.call('post', `/bid-cases/${bid_case_id}/assessments`);
    expect([res.status, res.body.code]).toEqual([409, 'NO_REQUIREMENTS']);
  });

  it.each(['WORKER_ERROR', 'WORKER_TIMEOUT', 'WORKER_UNAVAILABLE'])('%s: thành FAILED, thử lại thì xong', async (code) => {
    const { job } = await upload(code);
    failWorker(code);
    await run(job.job_id);
    expect(await jobOf(job.job_id)).toMatchObject({ status: 'FAILED', error: { code, message: 'lỗi thử' } });
    expect(await requirementsOf(job.tender_id)).toEqual([]);

    vi.restoreAllMocks();
    expect((await api.ok(ExtractionJob, 'post', `/jobs/${job.job_id}/retry`)).status).toBe('QUEUED');
    const again = await api.call('post', `/jobs/${job.job_id}/retry`);
    expect([again.status, again.body.code]).toEqual([409, 'JOB_NOT_FAILED']);
    await run(job.job_id);
    expect(await requirementsOf(job.tender_id)).toHaveLength(8);
  });

  it('lỗi khi đang lưu thì không để lại yêu cầu nào', async () => {
    const response = await api.worker.extractRequirements({ pdf: pdf('') });
    const last = { ...response.requirements[7]!, category: 'REQUIREMENT_CATEGORY_LA' as 'REQUIREMENT_CATEGORY_LEGAL' };
    vi.spyOn(api.worker, 'extractRequirements').mockResolvedValue({ ...response, requirements: [...response.requirements.slice(0, 7), last] });
    const { job } = await upload('lưu lỗi');
    await run(job.job_id);
    expect((await jobOf(job.job_id)).error).toEqual({ code: 'INTERNAL_ERROR', message: 'Lỗi hệ thống khi trích xuất' });
    expect(await requirementsOf(job.tender_id)).toEqual([]);
  });

  it('không có yêu cầu nào thì báo để nhập tay', async () => {
    vi.spyOn(api.worker, 'extractRequirements').mockResolvedValue({ requirements: [], page_count: 1, usage: null });
    const { job } = await upload('không yêu cầu');
    await run(job.job_id);
    expect((await jobOf(job.job_id)).error?.code).toBe('NO_REQUIREMENTS');
  });

  it('hai tiến trình cùng chạy một job chỉ lưu một lần', async () => {
    const { job } = await upload('song song');
    await Promise.all([run(job.job_id), run(job.job_id)]);
    expect(await requirementsOf(job.tender_id)).toHaveLength(8);
  });
});

describe('hàng đợi thật (Redis)', () => {
  const open: JobQueue[] = [];
  const start = (prefix: string) => {
    const queue = createJobQueue({
      redisUrl: TEST_REDIS_URL, log: api.log, prefix, backoffMs: 20, run: (id, last) => runJob(api, id, last),
    });
    open.push(queue);
    return queue;
  };
  afterAll(() => Promise.all(open.map((q) => q.close())));
  const done = (id: string, status: string) =>
    vi.waitFor(async () => expect((await jobOf(id)).status).toBe(status), { timeout: 5_000, interval: 50 });

  it('worker chưa bật thì tự thử lại rồi xong', async () => {
    const { job } = await upload('tự thử lại');
    const spy = vi.spyOn(api.worker, 'extractRequirements').mockRejectedValueOnce(new AppError(503, 'WORKER_UNAVAILABLE', ''));
    await start(`test-${randomUUID()}`).add(job.job_id);
    await done(job.job_id, 'SUCCEEDED');
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('hết 3 lần thì FAILED, thử lại cùng mã job vẫn chạy', async () => {
    const { job } = await upload('hết lượt');
    const spy = failWorker('WORKER_UNAVAILABLE');
    const queue = start(`test-${randomUUID()}`);
    await queue.add(job.job_id);
    await done(job.job_id, 'FAILED');
    expect(spy).toHaveBeenCalledTimes(3);
    vi.restoreAllMocks();
    await api.ok(ExtractionJob, 'post', `/jobs/${job.job_id}/retry`);
    await vi.waitFor(async () => {
      await queue.add(job.job_id); // Job cũ có thể chưa kịp xóa khỏi Redis
      expect((await jobOf(job.job_id)).status).toBe('SUCCEEDED');
    }, { timeout: 5_000, interval: 50 });
  });

  it('Redis tắt thì báo lỗi, không treo', async () => {
    const queue = createJobQueue({ redisUrl: 'redis://127.0.0.1:1', log: api.log, run: async () => {}, timeoutMs: 200 });
    await expect(queue.add('x')).rejects.toThrow('Redis không trả lời');
    await queue.close();
  });

  it('job dở từ lần chạy trước được đưa lại sau khi khởi động', async () => {
    const { job } = await upload('dở');
    await api.pool.query(`UPDATE ai_processing_job SET status = 'RUNNING' WHERE job_id = $1`, [job.job_id]);
    await requeueOpenJobs(api.pool, start(`test-${randomUUID()}`));
    await done(job.job_id, 'SUCCEEDED');
  });
});

it('không xem được job của công ty khác', async () => {
  const { job } = await upload('riêng');
  await api.pool.query(`UPDATE ai_processing_job SET tenant_id = NULL WHERE job_id = $1`, [job.job_id]);
  expect((await api.call('get', `/jobs/${job.job_id}`)).status).toBe(404);
});
