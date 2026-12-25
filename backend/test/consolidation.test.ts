import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Cluster, WorkloadSummary } from '../src/contracts/bidscale.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { classify, type ReuseMember, sharedMinutes } from '../src/modules/consolidation/rules.ts';
import { type Api, type CaseIds, qualifyAll, startApi } from './api.ts';

const member = (id: string, extra: Partial<ReuseMember> = {}, constraint: Partial<ReuseMember['constraints'][number]> = {}): ReuseMember => ({
  bid_case_id: id,
  prep_minutes: 240,
  extra_minutes: 40,
  constraints: [{ attribute: 'ram', operator: 'GTE', value: 16, unit: 'GB', ...constraint }],
  evidence_expired: false,
  ...extra,
});
const levels = (r: ReturnType<typeof classify>) => r.members.map((m) => m.level);

describe('classify', () => {
  it('cùng ngưỡng: hoàn toàn', () => {
    expect(classify([member('a'), member('b')]).level).toBe('FULL');
  });

  it('khác ngưỡng: một phần', () => {
    expect(classify([member('a'), member('b', {}, { value: 32 })]).level).toBe('PARTIAL');
  });

  it('khác đơn vị: riêng', () => {
    expect(classify([member('a'), member('b', {}, { unit: 'TB' })]).level).toBe('UNIQUE');
    const three = classify([member('a'), member('b', {}, { unit: 'TB' }), member('c')]);
    expect([three.level, ...levels(three)]).toEqual(['FULL', 'FULL', 'UNIQUE', 'FULL']);
  });

  it('không có thuộc tính chung: riêng', () => {
    expect(classify([member('a'), member('b', {}, { attribute: 'ssd' })]).level).toBe('UNIQUE');
  });

  it('minh chứng hết hạn với 1 gói: chỉ gói đó làm riêng', () => {
    const r = classify([member('a'), member('b', { evidence_expired: true }), member('c')]);
    expect([r.level, ...levels(r)]).toEqual(['FULL', 'FULL', 'UNIQUE', 'FULL']);
    expect(r.members[1]!.reason).toMatch(/hết hạn/);
  });

  it('không tiết kiệm (kể cả bằng 0): riêng', () => {
    expect(classify([member('a', { extra_minutes: 120 }), member('b', { extra_minutes: 120 })]).level).toBe('UNIQUE');
    expect(classify([member('a', { extra_minutes: 119 }), member('b', { extra_minutes: 120 })]).level).toBe('FULL');
  });

  it('chỉ còn 1 gói: riêng, và không tính giờ kiểm tra', () => {
    expect(classify([member('a')]).level).toBe('UNIQUE');
    expect([sharedMinutes(240, []), sharedMinutes(240, [40]), sharedMinutes(240, [40, 40])]).toEqual([0, 240, 320]);
  });
});

describe('API việc dùng chung', () => {
  let api: Api;
  let cases: CaseIds;
  beforeAll(async () => {
    api = await startApi();
    cases = await qualifyAll(api);
  });
  afterAll(() => api.stop());
  beforeEach(() => vi.restoreAllMocks());

  const analyze = () => api.call('post', '/consolidation/analyze', { body: { bid_case_ids: Object.values(cases) } });
  const clusters = async () => (await api.ok(list(Cluster), 'get', '/clusters')).items;
  const summary = () => api.ok(WorkloadSummary, 'get', '/workload-summary');
  const decide = (id: string, body: object, as: 'approver' | 'bidManager' = 'bidManager') =>
    api.call('post', `/clusters/${id}/decision`, { as, body });

  it('tìm ra 5 việc dùng chung của bộ mẫu', async () => {
    const res = await analyze();
    const { items } = list(Cluster).parse(res.body);
    expect(items.map((c) => [c.label, c.reuse_level, c.baseline_hours, c.shared_hours])).toEqual([
      ['Hồ sơ pháp lý, ISO 9001', 'FULL', 9, 4],
      ['Báo cáo tài chính 3 năm', 'PARTIAL', 6, 3],
      ['Hợp đồng tương tự', 'PARTIAL', 12, 5.5],
      ['Khảo sát cấu hình laptop', 'PARTIAL', 12, 6],
      ['Cam kết bảo hành', 'PARTIAL', 6, 3],
    ]);
    expect(await clusters()).toEqual(items);
  });

  it('nhóm chưa duyệt không được tính vào giờ tiết kiệm', async () => {
    expect(await summary()).toEqual({
      baseline_hours: 90, optimized_hours: 90, saved_hours: 0, saved_percent: 0, pending_cluster_count: 5,
    });
  });

  it('chạy lại không nhân đôi nhóm đang chờ', async () => {
    await Promise.all([analyze(), analyze()]);
    expect(await clusters()).toHaveLength(5);
  });

  it('từ chối phải có lý do; chỉ Bid Manager quyết định', async () => {
    const [first] = await clusters();
    expect((await decide(first!.cluster_id, { decision: 'REJECTED' })).status).toBe(422);
    expect((await decide(first!.cluster_id, { decision: 'APPROVED' }, 'approver')).status).toBe(403);
    expect((await decide(first!.cluster_id, { decision: 'REJECTED', reason: 'Thử' })).status).toBe(200);
    expect(await clusters()).toHaveLength(4);
    await analyze(); // Đề xuất lại được
    expect(await clusters()).toHaveLength(5);
  });

  it('duyệt cả 5 nhóm: 90 giờ còn 66,5 giờ', async () => {
    for (const c of await clusters()) await api.ok(Cluster, 'post', `/clusters/${c.cluster_id}/decision`, { body: { decision: 'APPROVED' } });
    expect(await summary()).toEqual({
      baseline_hours: 90, optimized_hours: 66.5, saved_hours: 23.5, saved_percent: 26.1, pending_cluster_count: 0,
    });
    const again = await decide((await clusters())[0]!.cluster_id, { decision: 'APPROVED' });
    expect([again.status, again.body.code]).toEqual([409, 'ALREADY_DECIDED']);
  });

  it('phân tích lại giữ nguyên nhóm đã duyệt', async () => {
    const before = await clusters();
    await analyze();
    expect(await clusters()).toEqual(before);
  });

  it('chứng chỉ hết hạn sau khi duyệt: nhóm quay về chờ duyệt, không còn tính tiết kiệm', async () => {
    await api.call('post', `/capabilities/${stableId('capability:E06')}/evidence`, {
      body: { replaces_evidence_id: stableId('evidence:E06'), document_title: 'cu.pdf', valid_until: '2026-12-31' },
    });
    const legal = (await clusters())[0]!;
    expect([legal.review_status, legal.reuse_level]).toEqual(['PROPOSED', 'UNIQUE']);
    expect((await summary()).optimized_hours).toBe(71.5);
    const res = await decide(legal.cluster_id, { decision: 'APPROVED' });
    expect([res.status, res.body.code]).toEqual([409, 'NOT_REUSABLE']);
  });

  it('gói chưa duyệt Bid thì không phân tích được', async () => {
    // T1 vừa rơi từ QUALIFIED về DRAFT vì ISO 9001 hết hạn.
    const res = await analyze();
    expect([res.status, res.body.code]).toEqual([409, 'BID_NOT_DECIDED']);
  });

  it('worker trả mã lạ thì bỏ qua', async () => {
    vi.spyOn(api.worker, 'clusterRequirements').mockResolvedValue({
      usage: null, clusters: [{ label: 'x', reason: '', members: [{ item_id: 'la', similarity: 1 }, { item_id: 'la2', similarity: 1 }] }],
    });
    const body = { bid_case_ids: [cases.T2, cases.T3] };
    const res = await api.call('post', '/consolidation/analyze', { body });
    expect(res.status).toBe(200);
    expect(res.body.items.every((c: any) => c.review_status === 'APPROVED')).toBe(true);
  });
});
