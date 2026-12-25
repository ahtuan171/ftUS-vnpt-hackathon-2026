import { afterAll, beforeAll, expect, it } from 'vitest';
import { PortfolioAssignment, PortfolioSummary, PortfolioVersion } from '../src/contracts/bidscale.ts';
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

const NV4 = stableId('employee:NV4');
const optimize = (extra = {}) =>
  api.ok(PortfolioVersion, 'post', '/portfolios/optimize', { body: { bid_case_ids: Object.values(cases), ...extra } });
const get = (id: string) => api.ok(PortfolioVersion, 'get', `/portfolio-versions/${id}`);
const decide = (id: string, body: object = { decision: 'APPROVED' }, as: 'approver' | 'bidManager' = 'approver') =>
  api.call('post', `/portfolio-versions/${id}/decision`, { as, body });
const decideAssignment = (id: string, body: object, as: 'approver' | 'bidManager' = 'bidManager') =>
  api.call('post', `/assignments/${id}/decision`, { as, body });

let approved: Awaited<ReturnType<typeof optimize>>;

it('chưa duyệt danh mục thì chưa có phân công', async () => {
  const p = await optimize();
  expect(p.assignments.every((a) => a.assignment_id === null && a.status === null)).toBe(true);
  const { rows } = await api.pool.query('SELECT 1 FROM task_assignment');
  expect(rows).toHaveLength(0);
});

it('Bid Manager không duyệt được danh mục', async () => {
  const p = await optimize();
  expect((await decide(p.portfolio_version_id, undefined, 'bidManager')).status).toBe(403);
});

it('duyệt danh mục tạo đủ phân công ở PROPOSED', async () => {
  const p = await optimize();
  const res = await decide(p.portfolio_version_id);
  approved = PortfolioVersion.parse(res.body);
  expect([approved.approval_status, approved.is_active]).toEqual(['APPROVED', true]);
  expect(approved.assignments).toHaveLength(32);
  expect(approved.assignments.every((a) => a.status === 'PROPOSED' && a.row_version === 1)).toBe(true);
  expect(new Set(approved.assignments.map((a) => a.assignment_id)).size).toBe(32);
  const again = await decide(p.portfolio_version_id);
  expect([again.status, again.body.code]).toEqual([409, 'ALREADY_DECIDED']);
});

it('duyệt phân công PROPOSED → ASSIGNED, chống ghi đè', async () => {
  const [first, second] = approved.assignments;
  expect((await decideAssignment(first!.assignment_id!, { decision: 'APPROVED', row_version: 1 }, 'approver')).status).toBe(403);
  const res = await decideAssignment(first!.assignment_id!, { decision: 'APPROVED', row_version: 1 });
  expect(PortfolioAssignment.parse(res.body)).toEqual({ ...first, status: 'ASSIGNED', row_version: 2 });

  const old = await decideAssignment(first!.assignment_id!, { decision: 'APPROVED', row_version: 1 });
  expect([old.status, old.body.code]).toEqual([409, 'VERSION_CONFLICT']);
  const again = await decideAssignment(first!.assignment_id!, { decision: 'APPROVED', row_version: 2 });
  expect([again.status, again.body.code]).toEqual([409, 'ALREADY_DECIDED']);

  expect((await decideAssignment(second!.assignment_id!, { decision: 'REJECTED', row_version: 1 })).status).toBe(422);
  const rejected = await decideAssignment(second!.assignment_id!, { decision: 'REJECTED', row_version: 1, reason: 'Bận' });
  expect(rejected.body.status).toBe('REJECTED');
});

it('hai người cùng duyệt một phân công: chỉ một người thành công', async () => {
  const third = approved.assignments[2]!.assignment_id!;
  const body = { decision: 'APPROVED', row_version: 1 };
  const results = await Promise.all([decideAssignment(third, body), decideAssignment(third, body)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
});

it('danh mục thử nghiệm không duyệt được nhưng từ chối được', async () => {
  const p = await optimize({ hour_overrides: [{ employee_id: NV4, available_hours: 23 }] });
  const res = await decide(p.portfolio_version_id);
  expect([res.status, res.body.code]).toEqual([409, 'TRIAL_PORTFOLIO']);
  expect((await decide(p.portfolio_version_id, { decision: 'REJECTED', reason: 'Chỉ để thử' })).status).toBe(200);
});

it('không ai có giờ: không có gói nào để duyệt', async () => {
  await api.pool.query('UPDATE resource_availability SET committed_hours = allocated_hours');
  const p = await optimize();
  const res = await decide(p.portfolio_version_id);
  expect([res.status, res.body.code]).toEqual([409, 'NO_SOLUTION']);
  await api.pool.query('UPDATE resource_availability SET committed_hours = 0');
});

it('giờ đổi sau khi tối ưu: danh mục cũ không duyệt được', async () => {
  const p = await optimize();
  const setHours = (allocated_hours: number) =>
    api.call('patch', `/employees/${NV4}/availability`, { body: { availability_id: stableId('availability:NV4'), allocated_hours } });
  await setHours(24);
  const res = await decide(p.portfolio_version_id);
  expect([res.status, res.body.code]).toEqual([409, 'STALE_INPUT']);
  await setHours(25); // Về như cũ thì đầu vào lại khớp
  expect((await decide(p.portfolio_version_id)).status).toBe(200);
});

it('danh mục mới thay danh mục cũ và thu hồi phân công cũ', async () => {
  const old = await get(approved.portfolio_version_id);
  expect(old.is_active).toBe(false);
  expect(old.assignments.map((a) => a.status).filter((s) => s !== 'RELEASED')).toEqual(['REJECTED']);
  const { items } = await api.ok(list(PortfolioSummary), 'get', '/portfolio-versions');
  expect(items.filter((v) => v.is_active)).toHaveLength(1);
});

it('gói mất điều kiện sau khi tối ưu thì danh mục cũng bị coi là cũ', async () => {
  const p = await optimize();
  await api.pool.query("UPDATE bid_case SET lifecycle_status = 'DRAFT' WHERE bid_case_id = $1", [cases.T1]);
  const res = await decide(p.portfolio_version_id);
  expect([res.status, res.body.code]).toEqual([409, 'STALE_INPUT']);
});
