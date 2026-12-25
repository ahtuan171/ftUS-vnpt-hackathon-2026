import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Cluster, PortfolioSummary, PortfolioVersion } from '../src/contracts/bidscale.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { type Api, approveSharing, type CaseIds, qualifyAll, startApi } from './api.ts';

let api: Api;
let cases: CaseIds;
beforeAll(async () => {
  api = await startApi();
  cases = await qualifyAll(api);
  await approveSharing(api, cases);
});
afterAll(() => api.stop());
beforeEach(() => vi.restoreAllMocks());

const NV4 = stableId('employee:NV4');
const body = (extra = {}) => ({ bid_case_ids: Object.values(cases), ...extra });
const optimize = (extra = {}) => api.ok(PortfolioVersion, 'post', '/portfolios/optimize', { body: body(extra) });
const versions = async () => (await api.ok(list(PortfolioSummary), 'get', '/portfolio-versions')).items;
const codes = (list: { bid_case_id: string }[]) =>
  list.map((x) => Object.keys(cases).find((c) => cases[c as keyof CaseIds] === x.bid_case_id));

describe('3 kịch bản của bộ mẫu', () => {
  it('tắt dùng chung: T1, T2, 60 giờ', async () => {
    const p = await optimize({ use_sharing: false });
    expect([codes(p.selected), p.total_hours, p.baseline_hours]).toEqual([['T1', 'T2'], 60, 60]);
    expect(codes(p.excluded)).toEqual(['T3']);
    expect(p.assignments).toHaveLength(18);
  });

  it('bật dùng chung: cả 3 gói, 66,5 giờ', async () => {
    const p = await optimize();
    expect([codes(p.selected), p.total_hours, p.baseline_hours, p.is_trial]).toEqual([['T1', 'T2', 'T3'], 66.5, 90, false]);
    // 5 việc chung + 15 lần kiểm tra + 12 việc riêng.
    expect(p.assignments.map((a) => a.work_kind).sort()).toEqual([
      ...Array(15).fill('REVIEW'), ...Array(5).fill('SHARED'), ...Array(12).fill('UNIQUE'),
    ]);
    expect(p.staff_load.every((s) => s.used_hours <= s.available_hours)).toBe(true);
    expect(await api.ok(PortfolioVersion, 'get', `/portfolio-versions/${p.portfolio_version_id}`)).toEqual(p);
  });

  it('NV4 còn 23 giờ: T1, T2, 49,3 giờ, T3 thiếu 1 giờ kỹ thuật; giờ thật không đổi', async () => {
    const p = await optimize({ hour_overrides: [{ employee_id: NV4, available_hours: 23 }] });
    expect([codes(p.selected), p.total_hours, p.is_trial]).toEqual([['T1', 'T2'], 49.33, true]);
    expect(p.excluded).toMatchObject([
      { reason: 'Thiếu 1 giờ kỹ năng tech (cần 24, có 23)', shortages: [{ skill_code: 'tech', need_hours: 24, have_hours: 23 }] },
    ]);
    const { items } = (await api.call('get', '/employees')).body;
    expect(items[3].availability[0].allocated_hours).toBe(25);
  });

  it('chỉ chọn 1 gói thì 30 giờ, không có phần kiểm tra', async () => {
    const p = await optimize({ bid_case_ids: [cases.T1] });
    expect([p.total_hours, p.assignments.length]).toEqual([30, 9]);
  });
});

it('mỗi lần tối ưu là một phiên bản mới, mới nhất đứng trước', async () => {
  await Promise.all([optimize(), optimize()]);
  const numbers = (await versions()).map((v) => v.version_no);
  expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
  expect(new Set(numbers).size).toBe(numbers.length);
});

it('gói bắt buộc không làm kịp: INFEASIBLE, nêu phần thiếu', async () => {
  await api.pool.query('UPDATE bid_case SET is_mandatory = true WHERE bid_case_id = $1', [cases.T3]);
  const p = await optimize({ hour_overrides: [{ employee_id: NV4, available_hours: 5 }] });
  expect([p.solver_status, p.selected, p.assignments]).toEqual(['INFEASIBLE', [], []]);
  expect(p.excluded.find((e) => e.bid_case_id === cases.T3)!.shortages[0]).toMatchObject({ skill_code: 'tech' });
  await api.pool.query('UPDATE bid_case SET is_mandatory = false');
});

it('nghiệm sai của worker bị từ chối và không được lưu', async () => {
  const before = (await versions()).length;
  const real = api.worker.optimizePortfolio;
  vi.spyOn(api.worker, 'optimizePortfolio').mockImplementation(async (req) => {
    const res = await real(req);
    return { ...res, assignments: res.assignments.slice(1) };
  });
  const res = await api.call('post', '/portfolios/optimize', { body: body() });
  expect([res.status, res.body.code]).toEqual([503, 'WORKER_INVALID_RESULT']);
  expect(res.body.details.errors[0]).toMatch(/Chưa có người phụ trách/);
  expect(await versions()).toHaveLength(before);
});

it('từ chối nhân sự lạ và gói chưa duyệt', async () => {
  const unknown = await api.call('post', '/portfolios/optimize', {
    body: body({ hour_overrides: [{ employee_id: stableId('x'), available_hours: 1 }] }),
  });
  expect(unknown.status).toBe(422);
  await api.pool.query("UPDATE bid_case SET lifecycle_status = 'DRAFT' WHERE bid_case_id = $1", [cases.T1]);
  const draft = await api.call('post', '/portfolios/optimize', { body: body() });
  expect([draft.status, draft.body.code]).toEqual([409, 'BID_NOT_DECIDED']);
  await api.pool.query("UPDATE bid_case SET lifecycle_status = 'QUALIFIED' WHERE bid_case_id = $1", [cases.T1]);
});

it('phân tích lại sau khi việc chung bị mất hiệu lực vẫn giữ được danh mục cũ', async () => {
  const p = await optimize();
  await api.call('post', `/capabilities/${stableId('capability:E05')}/evidence`, {
    body: { replaces_evidence_id: stableId('evidence:E05'), document_title: 'cu.pdf', valid_until: '2026-12-31' },
  });
  await api.pool.query("UPDATE bid_case SET lifecycle_status = 'CONDITIONAL'");
  await api.ok(list(Cluster), 'post', '/consolidation/analyze', { body: { bid_case_ids: Object.values(cases) } });
  expect(await api.ok(PortfolioVersion, 'get', `/portfolio-versions/${p.portfolio_version_id}`)).toEqual(p);
});
