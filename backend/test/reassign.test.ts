import { afterAll, beforeAll, expect, it } from 'vitest';
import { AuditEntry } from '../src/contracts/audit.ts';
import { Employee, PortfolioAssignment, PortfolioVersion } from '../src/contracts/bidscale.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { type Api, qualifyAll, startApi } from './api.ts';

let api: Api;
let versionId: string;
beforeAll(async () => {
  api = await startApi();
  const cases = await qualifyAll(api);
  versionId = await approveNew([cases.T1]); // 1 gói, 30 giờ, nên còn nhiều người rảnh
});
afterAll(() => api.stop());

const nv = (code: string) => stableId(`employee:${code}`);
async function approveNew(bid_case_ids: string[]) {
  const { portfolio_version_id: id } = await api.ok(PortfolioVersion, 'post', '/portfolios/optimize', { body: { bid_case_ids } });
  await api.ok(PortfolioVersion, 'post', `/portfolio-versions/${id}/decision`, { as: 'approver', body: { decision: 'APPROVED' } });
  return id;
}
const get = () => api.ok(PortfolioVersion, 'get', `/portfolio-versions/${versionId}`);
const partOf = async (task: string) => (await get()).assignments.find((a) => a.task_name === task)!;
type Part = Awaited<ReturnType<typeof partOf>>;
const reassign = (a: Part, employee: string, extra: object = {}, as: 'approver' | 'bidManager' = 'bidManager') =>
  api.call('post', `/assignments/${a.assignment_id}/reassign`, {
    as, body: { employee_id: nv(employee), reason: 'Nghỉ phép', row_version: a.row_version, ...extra },
  });
const codeOf = (res: { status: number; body: { code?: string } }) => [res.status, res.body.code];
/** Sửa giờ phân bổ qua API; trả số cũ để đặt lại. */
async function setHours(code: string, allocated_hours: number) {
  const { items } = await api.ok(list(Employee), 'get', '/employees');
  const [bucket] = items.find((e) => e.employee_code === code)!.availability;
  const body = { availability_id: bucket!.availability_id, allocated_hours };
  await api.ok(Employee, 'patch', `/employees/${nv(code)}/availability`, { body });
  return { before: bucket!.allocated_hours };
}
/** Người soạn hồ sơ khác, có cùng kỹ năng `bid`. */
const otherBidder = (a: Part) => (a.employee_code === 'NV2' ? 'NV3' : 'NV2');

it('đổi người đủ kỹ năng, còn giờ: giờ của hai người đổi theo', async () => {
  const before = await get();
  const part = await partOf('Hợp đồng tương tự');
  const to = otherBidder(part);
  const next = PortfolioAssignment.parse((await reassign(part, to)).body);
  expect(next).toMatchObject({ employee_code: to, status: 'ASSIGNED', is_manual: true, decision_reason: 'Nghỉ phép', row_version: 1, hours: part.hours });

  const after = await get();
  expect(after.assignments).toHaveLength(before.assignments.length);
  const used = (v: typeof before, code: string) => v.staff_load.find((s) => s.employee_code === code)!.used_hours;
  expect(used(after, to)).toBeCloseTo(used(before, to) + part.hours);
  expect(used(after, part.employee_code)).toBeCloseTo(used(before, part.employee_code) - part.hours);

  const { items } = await api.ok(list(AuditEntry), 'get', `/audit-log?entity_id=${next.assignment_id}`);
  expect(items[0]!.changes.decision_reason).toEqual({ from: null, to: 'Nghỉ phép' });
});

it('phân công cũ không dùng lại được', async () => {
  const part = await partOf('Soạn và ghép hồ sơ');
  await reassign(part, otherBidder(part));
  expect(codeOf(await reassign(part, 'NV1'))).toEqual([409, 'VERSION_CONFLICT']);
  expect(codeOf(await reassign({ ...part, row_version: part.row_version! + 1 }, 'NV1'))).toEqual([409, 'ASSIGNMENT_RELEASED']);
});

it('sai kỹ năng, quá giờ thì cảnh báo; chấp nhận thì mới giao', async () => {
  const part = await partOf('Phương án kỹ thuật');
  const hours = (await setHours('NV5', 1)).before;
  const res = await reassign(part, 'NV5');
  expect(codeOf(res)).toEqual([409, 'ASSIGNMENT_WARNINGS']);
  expect(res.body.details.warnings.map((w: { code: string }) => w.code)).toEqual(['OVER_CAPACITY', 'MISSING_SKILL']);
  expect(res.body.message).toContain('NV5 thiếu kỹ năng tech');
  expect((await partOf('Phương án kỹ thuật')).employee_code).toBe('NV4');
  expect((await reassign(part, 'NV5', { accept_warnings: true })).status).toBe(201);
  expect((await partOf('Phương án kỹ thuật')).employee_code).toBe('NV5');
  await setHours('NV5', hours);
});

it('người mới bị cắt giờ sau khi duyệt danh mục thì vẫn cảnh báo', async () => {
  const part = await partOf('Hồ sơ pháp lý, ISO 9001');
  const to = otherBidder(part);
  const { before } = await setHours(to, 0);
  const res = await reassign(part, to);
  expect(codeOf(res)).toEqual([409, 'ASSIGNMENT_WARNINGS']);
  expect(res.body.details.warnings.map((w: { code: string }) => w.code)).toEqual(['OVER_CAPACITY']);
  await setHours(to, before);
});

it('phân công bị từ chối thì giao cho người khác được', async () => {
  const part = await partOf('Rà soát cuối');
  await api.call('post', `/assignments/${part.assignment_id}/decision`, { body: { decision: 'REJECTED', reason: 'Bận', row_version: part.row_version } });
  const rejected = await partOf('Rà soát cuối');
  expect(rejected).toMatchObject({ status: 'REJECTED', decision_reason: 'Bận' });
  expect((await reassign(rejected, 'NV1')).status).toBe(201);
  expect((await partOf('Rà soát cuối')).status).toBe('ASSIGNED');
});

it('chặn đầu vào sai và người không có quyền', async () => {
  const part = await partOf('Hồ sơ pháp lý, ISO 9001');
  expect(codeOf(await reassign(part, part.employee_code))).toEqual([409, 'SAME_EMPLOYEE']);
  expect((await reassign(part, 'la')).status).toBe(404);
  expect((await reassign(part, 'NV1', { reason: ' ' })).status).toBe(422);
  expect((await reassign(part, 'NV1', {}, 'approver')).status).toBe(403);
});

it('hai người cùng đổi một phân công: chỉ một người thành công', async () => {
  const part = await partOf('Hồ sơ pháp lý, ISO 9001');
  const to = otherBidder(part);
  const results = await Promise.all([reassign(part, to), reassign(part, to)]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
});

it('danh mục đã bị thay thì không đổi người được', async () => {
  const part = await partOf('Bảng giá');
  await approveNew((await get()).selected.map((s) => s.bid_case_id));
  expect(codeOf(await reassign({ ...part, row_version: part.row_version! + 1 }, 'NV1'))).toEqual([409, 'ASSIGNMENT_RELEASED']);
});
