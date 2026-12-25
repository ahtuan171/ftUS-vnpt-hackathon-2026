import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Task } from '../src/contracts/bidexpand.ts';
import { Employee } from '../src/contracts/bidscale.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { type Api, type CaseIds, qualifyAll, startApi } from './api.ts';

let api: Api;
let cases: CaseIds;
beforeAll(async () => {
  api = await startApi();
  cases = await qualifyAll(api);
});
afterAll(() => api.stop());

const tasksOf = async (id: string) => (await api.ok(list(Task), 'get', `/bid-cases/${id}/tasks`)).items;

describe('công việc', () => {
  it('mỗi gói có 9 việc, tổng 30 giờ', async () => {
    for (const id of Object.values(cases)) {
      const tasks = await tasksOf(id);
      expect(tasks).toHaveLength(9);
      expect(tasks.reduce((n, t) => n + t.estimated_prep_hours, 0)).toBe(30);
      expect(tasks.every((t) => t.skill_codes.length === 1 && t.due_at === '2027-01-15T10:00:00.000Z')).toBe(true);
    }
  });

  it('gắn đúng yêu cầu vào việc khảo sát cấu hình', async () => {
    const survey = (await tasksOf(cases.T1)).find((t) => t.task_type === 'PRODUCT_SURVEY')!;
    const { rows } = await api.pool.query('SELECT requirement_id FROM task_requirement WHERE task_id = $1', [survey.task_id]);
    expect(rows.map((r) => r.requirement_id).sort()).toEqual(
      [stableId('requirement:T1-R06'), stableId('requirement:T1-R07')].sort(),
    );
  });

  it('sửa giờ, duyệt lại không sinh việc trùng hay mất giờ đã sửa', async () => {
    const [first] = await tasksOf(cases.T1);
    const patched = await api.ok(Task, 'patch', `/tasks/${first!.task_id}`, { body: { estimated_prep_hours: 3.5 } });
    expect(patched).toEqual({ ...first, estimated_prep_hours: 3.5 });

    const run = (await api.call('get', `/bid-cases/${cases.T1}/assessments/current`)).body.assessment_run_id;
    await api.call('post', `/assessments/${run}/decision`, { as: 'approver', body: { decision: 'BID' } });
    const tasks = await tasksOf(cases.T1);
    expect(tasks).toHaveLength(9);
    expect(tasks[0]!.estimated_prep_hours).toBe(3.5);
  });

  it('từ chối giờ âm và việc không tồn tại', async () => {
    const [first] = await tasksOf(cases.T1);
    expect((await api.call('patch', `/tasks/${first!.task_id}`, { body: { estimated_prep_hours: -1 } })).status).toBe(422);
    expect((await api.call('patch', `/tasks/${stableId('x')}`, { body: {} })).status).toBe(404);
    expect((await api.call('get', `/bid-cases/${stableId('x')}/tasks`)).status).toBe(404);
  });
});

describe('nhân sự', () => {
  const NV4 = `/employees/${stableId('employee:NV4')}/availability`;
  const availability_id = stableId('availability:NV4');

  it('giờ trống = giờ phân bổ − giờ đã cam kết', async () => {
    const { items } = await api.ok(list(Employee), 'get', '/employees');
    expect(items.map((e) => [e.employee_code, e.availability[0]!.free_hours])).toEqual([
      ['NV1', 20], ['NV2', 20], ['NV3', 20], ['NV4', 25], ['NV5', 12],
    ]);
    expect(items[0]!.skills.map((s) => s.skill_code)).toEqual(['bid', 'manage']);

    const updated = await api.ok(Employee, 'patch', NV4, { body: { availability_id, committed_hours: 2 } });
    expect(updated.availability[0]).toMatchObject({ allocated_hours: 25, committed_hours: 2, free_hours: 23 });
  });

  it('cam kết vượt phân bổ thì trả 409, không lưu', async () => {
    const res = await api.call('patch', NV4, { body: { availability_id, allocated_hours: 1 } });
    expect([res.status, res.body.code]).toEqual([409, 'COMMITTED_EXCEEDS_ALLOCATED']);
    const { items } = await api.ok(list(Employee), 'get', '/employees');
    expect(items[3]!.availability[0]!.allocated_hours).toBe(25);
  });

  it('chỉ Bid Manager sửa được; khoảng thời gian phải thuộc đúng người', async () => {
    const body = { availability_id, allocated_hours: 30 };
    expect((await api.call('patch', NV4, { as: 'approver', body })).status).toBe(403);
    const other = `/employees/${stableId('employee:NV1')}/availability`;
    expect((await api.call('patch', other, { body })).status).toBe(404);
  });
});
