import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Assessment, BidCase, ExtractionJob, Requirement, Task, Tender } from '../src/contracts/bidexpand.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { AppError } from '../src/lib/errors.ts';
import { runJob } from '../src/modules/extraction/service.ts';
import { type Api, startApi, uploadPdf } from './api.ts';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());
beforeEach(() => vi.restoreAllMocks());

const DEADLINE = '2027-01-15T17:00:00+07:00';
const RAM = {
  category: 'TECHNICAL', mandatory_status: 'MANDATORY', requirement_text: 'RAM tối thiểu 16 GB',
  constraint: { attribute: 'ram', operator: 'GTE', value: 16, unit: 'GB' }, page_no: 5, source_quote: 'RAM từ 16 GB',
};
const requirementsOf = async (tender: string) =>
  (await api.ok(list(Requirement), 'get', `/tenders/${tender}/requirements`)).items;
const add = (tender: string, body: object) => api.call('post', `/tenders/${tender}/requirements`, { body });
const codeOf = (res: { status: number; body: { code?: string } }) => [res.status, res.body.code];
const pursue = async (tender_id: string) =>
  (await api.ok(BidCase, 'post', '/bid-cases', { body: { tender_id } })).bid_case_id;
const assess = (id: string) => api.ok(Assessment, 'post', `/bid-cases/${id}/assessments`);
const current = (id: string) => api.ok(Assessment, 'get', `/bid-cases/${id}/assessments/current`);

/** Gói mà AI bị lỗi, chưa có yêu cầu nào. */
async function failedTender(content: string, fields?: Record<string, string>) {
  const { job } = await uploadPdf(api, content, fields);
  vi.spyOn(api.worker, 'extractRequirements').mockRejectedValueOnce(new AppError(503, 'WORKER_ERROR', 'lỗi thử'));
  await runJob(api, job.job_id, true);
  return job;
}

describe('AI lỗi thì nhập tay', () => {
  it('nhập yêu cầu và hạn nộp rồi đánh giá được; thử lại AI không tạo trùng', async () => {
    const job = await failedTender('nhập tay');
    const created = await api.ok(Requirement, 'post', `/tenders/${job.tender_id}/requirements`, { body: RAM });
    expect(created).toMatchObject({ confirmed: true, constraint: RAM.constraint, sources: [{ page_no: 5, source_quote: 'RAM từ 16 GB' }] });
    expect(codeOf(await add(job.tender_id, RAM))).toEqual([409, 'REQUIREMENT_EXISTS']);

    const caseId = await pursue(job.tender_id);
    expect(codeOf(await api.call('post', `/bid-cases/${caseId}/assessments`))).toEqual([409, 'DEADLINE_MISSING']);
    const tender = await api.ok(Tender, 'patch', `/tenders/${job.tender_id}`, { body: { submission_deadline_at: DEADLINE, code: 'IB-9' } });
    expect(tender).toMatchObject({ code: 'IB-9', submission_deadline_at: '2027-01-15T10:00:00.000Z', requirement_count: 1 });
    expect((await assess(caseId)).counts.VERIFIED_MET).toBe(1);

    await api.ok(ExtractionJob, 'post', `/jobs/${job.job_id}/retry`);
    await runJob(api, job.job_id, true);
    const items = await requirementsOf(job.tender_id);
    expect(items).toHaveLength(8);
    expect(items.filter((r) => r.constraint.attribute === 'ram')).toHaveLength(1);
    // Yêu cầu AI vừa thêm có ngay trong lượt đánh giá hiện hành, chưa được tính là Đạt.
    expect((await current(caseId)).counts).toMatchObject({ VERIFIED_MET: 1, UNVERIFIED: 7 });
    expect((await assess(caseId)).counts.VERIFIED_MET).toBe(8);
  });

  it('nhập sai thì báo 422', async () => {
    const job = await failedTender('nhập sai');
    const noValue = await add(job.tender_id, { ...RAM, constraint: { ...RAM.constraint, value: null } });
    expect([noValue.status, noValue.body.details[0].path]).toEqual([422, 'constraint.value']);
    expect((await add(job.tender_id, { ...RAM, requirement_text: ' ' })).status).toBe(422);
  });

  it('không sửa được gói công khai', async () => {
    const t1 = stableId('tender:T1');
    expect(codeOf(await add(t1, RAM))).toEqual([409, 'TENDER_READ_ONLY']);
    expect(codeOf(await api.call('patch', `/tenders/${t1}`, { body: { title: 'x' } }))).toEqual([409, 'TENDER_READ_ONLY']);
    expect((await add(stableId('la'), RAM)).status).toBe(404);
  });
});

describe('sửa yêu cầu AI trích sai', () => {
  let tenderId: string;
  let caseId: string;
  const ram = async () => (await requirementsOf(tenderId)).find((r) => r.constraint.attribute === 'ram')!;

  beforeAll(async () => {
    const { job } = await uploadPdf(api, 'sửa', { submission_deadline_at: DEADLINE });
    await runJob(api, job.job_id, true);
    tenderId = job.tender_id;
    caseId = await pursue(tenderId);
    const run = await assess(caseId);
    await api.ok(Assessment, 'post', `/assessments/${run.assessment_run_id}/decision`, { as: 'approver', body: { decision: 'BID' } });
  });

  it('sửa số RAM: luật chạy lại ngay với số mới, bản gốc của AI còn nguyên', async () => {
    const { requirement_id } = await ram();
    const edited = await api.ok(Requirement, 'patch', `/requirements/${requirement_id}/review`, {
      body: { requirement_text: 'RAM tối thiểu 64 GB', constraint: { ...RAM.constraint, value: 64 } },
    });
    expect(edited).toMatchObject({ requirement_text: 'RAM tối thiểu 64 GB', constraint: { value: 64 }, confirmed: true });
    const row = (await current(caseId)).rows.find((r) => r.requirement.requirement_id === requirement_id)!;
    expect(row.status).toBe('NOT_MET');
    const { rows } = await api.pool.query('SELECT constraint_value_num AS v FROM requirement WHERE requirement_id = $1', [requirement_id]);
    expect(rows[0].v).toBe(16);

    // Xác nhận lần nữa không làm mất chỗ đã sửa.
    await api.ok(Requirement, 'patch', `/requirements/${requirement_id}/review`, { body: { note: 'đã xem' } });
    expect(await ram()).toMatchObject({ constraint: { value: 64 }, review_note: 'đã xem' });
  });

  it('đã duyệt Bid thì không đổi hạn nộp; quyết định mất hiệu lực thì đổi được và hạn của việc đổi theo', async () => {
    const patch = (submission_deadline_at: string) =>
      api.call('patch', `/tenders/${tenderId}`, { body: { submission_deadline_at } });
    expect((await patch('2027-01-10T17:00:00+07:00')).status).toBe(200); // Bid đã mất hiệu lực vì RAM không đạt
    const { items } = await api.ok(list(Task), 'get', `/bid-cases/${caseId}/tasks`);
    expect(new Set(items.map((t) => t.due_at))).toEqual(new Set(['2027-01-10T10:00:00.000Z']));

    const run = await current(caseId);
    await api.ok(Assessment, 'post', `/assessments/${run.assessment_run_id}/decision`, { as: 'approver', body: { decision: 'CONDITIONAL_BID' } });
    expect(codeOf(await patch(DEADLINE))).toEqual([409, 'BID_ALREADY_DECIDED']);
  });

  it('yêu cầu thêm sau khi có việc được gắn vào đúng việc', async () => {
    await api.pool.query(`DELETE FROM task_requirement`);
    const body = { ...RAM, mandatory_status: 'SCORED', requirement_text: 'SSD từ 2048 GB', constraint: { ...RAM.constraint, attribute: 'ssd', value: 2048 } };
    const { requirement_id } = await api.ok(Requirement, 'post', `/tenders/${tenderId}/requirements`, { body });
    const { rows } = await api.pool.query(
      'SELECT t.task_type FROM task_requirement r JOIN task t USING (task_id) WHERE r.requirement_id = $1', [requirement_id],
    );
    expect(rows).toEqual([{ task_type: 'PRODUCT_SURVEY' }]);
  });
});

it('đổi hạn nộp trong lúc chờ AI: đánh giá theo hạn mới', async () => {
  const { job } = await uploadPdf(api, 'đổi hạn giữa chừng', { submission_deadline_at: DEADLINE });
  await runJob(api, job.job_id, true);
  const caseId = await pursue(job.tender_id);
  await api.call('post', `/capabilities/${stableId('capability:E06')}/evidence`, {
    body: { replaces_evidence_id: stableId('evidence:E06'), document_title: 'iso.pdf', valid_until: '2027-02-01' },
  });
  const real = api.worker.matchCapabilities;
  vi.spyOn(api.worker, 'matchCapabilities').mockImplementationOnce(async (req) => {
    const res = await real(req);
    await api.ok(Tender, 'patch', `/tenders/${job.tender_id}`, { body: { submission_deadline_at: '2027-03-15T17:00:00+07:00' } });
    return res;
  });
  const run = await assess(caseId);
  expect(run.recommendation).toBe('CONDITIONAL_BID');
  expect(run.rows.find((r) => r.requirement.constraint.attribute === 'iso_9001')).toMatchObject({ status: 'NOT_MET', reason: 'Hết hạn ngày 01/02/2027' });
});
