import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Assessment, BidCase, Tender } from '../src/contracts/bidexpand.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { type Api, startApi } from './api.ts';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());
beforeEach(() => vi.restoreAllMocks());

const cases: Record<string, string> = {};
const run = (code: string) => api.ok(Assessment, 'post', `/bid-cases/${cases[code]}/assessments`);
const current = (code: string) => api.ok(Assessment, 'get', `/bid-cases/${cases[code]}/assessments/current`);
const decide = (runId: string, decision: string, as: 'approver' | 'bidManager' = 'approver') =>
  api.call('post', `/assessments/${runId}/decision`, { as, body: { decision } });
const lifecycle = async (code: string) => {
  const { items } = await api.ok(list(Tender), 'get', '/tenders');
  return items.find((t) => t.code === code)!.bid_case!.lifecycle_status;
};
const statusOf = (a: Awaited<ReturnType<typeof run>>, requirement: string) =>
  a.rows.find((r) => r.requirement.requirement_id === stableId(`requirement:${requirement}`))!;

it('theo đuổi 3 gói, mỗi gói một lần', async () => {
  for (const code of ['T1', 'T2', 'T3']) {
    const body = { tender_id: stableId(`tender:${code}`), priority: 1 };
    cases[code] = (await api.ok(BidCase, 'post', '/bid-cases', { body })).bid_case_id;
    const again = await api.call('post', '/bid-cases', { body });
    expect([again.status, again.body.code]).toEqual([409, 'BID_CASE_EXISTS']);
  }
  const unknown = await api.call('post', '/bid-cases', { body: { tender_id: stableId('x') } });
  expect(unknown.status).toBe(404);
});

it('chưa chạy thì chưa có lượt hiện hành', async () => {
  expect((await api.call('get', `/bid-cases/${cases.T1}/assessments/current`)).status).toBe(404);
});

it('đánh giá 3 gói ra cùng kết luận với bản demo', async () => {
  const [t1, t2, t3] = [await run('T1'), await run('T2'), await run('T3')];
  expect([t1, t2, t3].map((a) => [a.recommendation, a.counts.VERIFIED_MET, a.counts.NOT_MET, a.counts.UNVERIFIED])).toEqual([
    ['BID', 8, 0, 0],
    ['CONDITIONAL_BID', 8, 1, 1],
    ['CONDITIONAL_BID', 7, 1, 1],
  ]);
  expect(statusOf(t2, 'T2-R03')).toMatchObject({
    status: 'NOT_MET',
    reason: 'Hết hạn ngày 30/11/2026',
    gap: { gap_type: 'EVIDENCE', fixable: true },
    match: { capability_name: 'ISO 27001', evidence: [{ valid_until: '2026-11-30' }] },
  });
  expect(statusOf(t2, 'T2-R10')).toMatchObject({ status: 'UNVERIFIED', match: null });
});

describe('quyết định', () => {
  it('còn điều kiện bắt buộc chưa Đạt thì không thể BID', async () => {
    const res = await decide((await current('T2')).assessment_run_id, 'BID');
    expect([res.status, res.body.code]).toEqual([409, 'MANDATORY_NOT_MET']);
    expect(res.body.details.requirement_ids).toEqual([stableId('requirement:T2-R03')]);
    expect(await lifecycle('T2')).toBe('DRAFT');
  });

  it('chỉ người phê duyệt được quyết định', async () => {
    expect((await decide((await current('T1')).assessment_run_id, 'BID', 'bidManager')).status).toBe(403);
  });

  it('duyệt xong thì trạng thái hồ sơ đổi và lưu ai duyệt', async () => {
    const res = await decide((await current('T1')).assessment_run_id, 'BID');
    expect(Assessment.parse(res.body).decision).toMatchObject({ decision: 'BID', decided_by: 'Người phê duyệt (minh họa)' });
    expect(await lifecycle('T1')).toBe('QUALIFIED');
    await decide((await current('T2')).assessment_run_id, 'CONDITIONAL_BID');
    expect(await lifecycle('T2')).toBe('CONDITIONAL');
  });
});

describe('dữ liệu đổi thì chạy lại luật ngay', () => {
  it('thay chứng chỉ hết hạn: T2 đủ điều kiện, lượt cũ giữ kết quả cũ', async () => {
    const old = await current('T2');
    vi.spyOn(api.worker, 'matchCapabilities').mockRejectedValue(new Error('không được gọi worker'));
    await api.call('post', `/capabilities/${stableId('capability:E07')}/evidence`, {
      body: { replaces_evidence_id: stableId('evidence:E07'), document_title: 'moi.pdf', valid_until: '2029-11-30' },
    });
    const now = await current('T2');
    expect(now).toMatchObject({ run_seq: old.run_seq + 1, recommendation: 'BID', decision: null });
    expect(await lifecycle('T2')).toBe('CONDITIONAL'); // Tốt lên thì quyết định cũ vẫn đúng

    const { rows } = await api.pool.query(
      `SELECT qualification_status FROM requirement_assessment WHERE assessment_run_id = $1 AND requirement_id = $2`,
      [old.assessment_run_id, stableId('requirement:T2-R03')],
    );
    expect(rows[0].qualification_status).toBe('NOT_MET');

    const late = await decide(old.assessment_run_id, 'CONDITIONAL_BID');
    expect([late.status, late.body.code]).toEqual([409, 'ASSESSMENT_NOT_CURRENT']);
  });

  it('năng lực giảm: quyết định BID mất hiệu lực, chỉ gói bị ảnh hưởng chạy lại', async () => {
    const t3 = await current('T3');
    await api.call('patch', `/capabilities/${stableId('capability:E08')}`, {
      body: { attributes: [{ attribute: 'annual_revenue', value: 1, unit: 'tỷ VND' }] },
    });
    expect((await current('T1')).recommendation).toBe('NO_BID');
    expect(await lifecycle('T1')).toBe('DRAFT');
    expect((await current('T3')).run_seq).toBe(t3.run_seq + 1);

    const before = (await current('T3')).run_seq;
    await api.call('patch', `/requirements/${stableId('requirement:T1-R06')}/review`);
    expect((await current('T3')).run_seq).toBe(before);
  });
});

describe('worker', () => {
  it('không sẵn sàng thì trả 503 và không tạo lượt dở', async () => {
    const before = await current('T3');
    const { createWorkerClient } = await import('../src/worker/client.ts');
    const dead = createWorkerClient('127.0.0.1:1');
    vi.spyOn(api.worker, 'matchCapabilities').mockImplementation((r) => dead.matchCapabilities(r));
    const res = await api.call('post', `/bid-cases/${cases.T3}/assessments`);
    expect([res.status, res.body.code]).toEqual([503, 'WORKER_UNAVAILABLE']);
    expect((await current('T3')).run_seq).toBe(before.run_seq);
    dead.close();
  });

  it('trả mã lạ hoặc điểm sai thì bỏ qua', async () => {
    const [requirement_id, capability_id] = [stableId('requirement:T3-R01'), stableId('capability:E01')];
    vi.spyOn(api.worker, 'matchCapabilities').mockResolvedValue({
      usage: null,
      candidates: [
        { requirement_id, capability_id, score: 7, reason: '' },
        { requirement_id, capability_id: 'la', score: 0.9, reason: '' },
      ],
    });
    expect((await run('T3')).counts.VERIFIED_MET).toBe(0);
  });
});

it('hai người chạy đánh giá cùng lúc vẫn chỉ có một lượt hiện hành', async () => {
  const results = await Promise.all([run('T1'), run('T1'), run('T1')]);
  expect(new Set(results.map((r) => r.run_seq)).size).toBe(3);
  const { rows } = await api.pool.query('SELECT 1 FROM assessment_run WHERE bid_case_id = $1 AND is_current', [cases.T1]);
  expect(rows).toHaveLength(1);
});
