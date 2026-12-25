import { afterAll, beforeAll, expect, it } from 'vitest';
import { AuditEntry } from '../src/contracts/audit.ts';
import { Cluster } from '../src/contracts/bidscale.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { runJob } from '../src/modules/extraction/service.ts';
import { type Api, approveSharing, type CaseIds, qualifyAll, startApi, uploadPdf } from './api.ts';

let api: Api;
let cases: CaseIds;
beforeAll(async () => {
  api = await startApi();
  expect(await log()).toEqual([]); // Dữ liệu mẫu không phải thao tác của người dùng
  cases = await qualifyAll(api);
});
afterAll(() => api.stop());

const log = async (query = '') => (await api.ok(list(AuditEntry), 'get', `/audit-log${query}`)).items;
const BID_MANAGER = 'Bid Manager (minh họa)';
const APPROVER = 'Người phê duyệt (minh họa)';

it('ghi ai theo đuổi, ai duyệt gói', async () => {
  const items = await log(`?entity_id=${cases.T1}`);
  expect(items.map((i) => [i.actor, i.action, i.entity])).toEqual([
    [APPROVER, 'UPDATED', 'bid_case'],
    [BID_MANAGER, 'CREATED', 'assessment_run'],
    [BID_MANAGER, 'CREATED', 'bid_case'],
  ]);
  expect(items[0]!.changes).toEqual({ lifecycle_status: { from: 'DRAFT', to: 'QUALIFIED' } });
  const decision = (await log()).find((i) => i.entity === 'decision_approval')!;
  expect(decision.changes.decision).toEqual({ from: null, to: 'CONDITIONAL_BID' });
});

it('duyệt dùng chung có nhật ký', async () => {
  await approveSharing(api, cases);
  const { items } = await api.ok(list(Cluster), 'get', '/clusters');
  expect((await log(`?entity_id=${items[0]!.cluster_id}`))[0]).toMatchObject({
    changes: { review_status: { from: 'PROPOSED', to: 'APPROVED' } },
  });
});

it('sửa giá trị thì có số cũ và số mới, kèm hệ quả do hệ thống tự làm', async () => {
  const id = stableId('capability:E08');
  await api.call('patch', `/capabilities/${id}`, { body: { attributes: [{ attribute: 'annual_revenue', value: 1, unit: 'tỷ VND' }] } });
  const [change] = await log(`?entity_id=${id}`);
  expect(change).toMatchObject({ actor: BID_MANAGER, entity: 'financial_capability', changes: { amount: { to: 1_000_000_000 } } });
  expect((await log(`?entity_id=${cases.T1}`))[0]).toMatchObject({
    actor: BID_MANAGER, changes: { lifecycle_status: { from: 'QUALIFIED', to: 'DRAFT' } },
  });
});

it('sửa giờ công việc và giờ nhân sự đều có nhật ký; sửa mà không đổi gì thì không', async () => {
  const { items: tasks } = (await api.call('get', `/bid-cases/${cases.T2}/tasks`)).body;
  const body = { estimated_prep_hours: 7 };
  await api.call('patch', `/tasks/${tasks[0].task_id}`, { body });
  await api.call('patch', `/tasks/${tasks[0].task_id}`, { body });
  expect((await log(`?entity_id=${tasks[0].task_id}`)).map((i) => i.changes)).toEqual([{ estimated_prep_hours: { from: 3, to: 7 } }]);

  const employee = stableId('employee:NV4');
  await api.call('patch', `/employees/${employee}/availability`, { body: { availability_id: stableId('availability:NV4'), allocated_hours: 24 } });
  expect((await log(`?entity_id=${employee}`))[0]!.changes).toEqual({ allocated_hours: { from: 25, to: 24 } });
});

it('tải file được ghi đúng người; job nền không ghi', async () => {
  const { job } = await uploadPdf(api, 'nhật ký');
  expect(await log(`?entity_id=${job.tender_id}`)).toMatchObject([{ actor: BID_MANAGER, action: 'CREATED', entity: 'notice_version' }]);
  const [before] = await log();
  await runJob(api, job.job_id, true);
  expect((await log())[0]).toEqual(before);
});

it('thao tác bị từ chối thì không để lại nhật ký', async () => {
  const [before] = await log();
  expect((await api.call('post', `/bid-cases/${cases.T1}/packages`)).status).toBe(409);
  expect((await log())[0]).toEqual(before);
});

it('hai người thao tác cùng lúc không bị ghi nhầm tên', async () => {
  await api.call('patch', `/capabilities/${stableId('capability:E08')}`, { body: { attributes: [{ attribute: 'annual_revenue', value: 999, unit: 'tỷ VND' }] } });
  const run = (await api.call('get', `/bid-cases/${cases.T1}/assessments/current`)).body;
  const { items: tasks } = (await api.call('get', `/bid-cases/${cases.T2}/tasks`)).body;
  await Promise.all([
    api.call('post', `/assessments/${run.assessment_run_id}/decision`, { as: 'approver', body: { decision: 'BID' } }),
    ...tasks.map((t: { task_id: string }, i: number) => api.call('patch', `/tasks/${t.task_id}`, { body: { estimated_prep_hours: 20 + i } })),
  ]);
  expect((await log(`?entity_id=${cases.T1}`))[0]!.actor).toBe(APPROVER);
  for (const t of tasks) expect((await log(`?entity_id=${t.task_id}`))[0]!.actor).toBe(BID_MANAGER);
});

it('phân trang và kiểm tra tham số', async () => {
  const all = await log('?limit=200');
  const first = await log('?limit=3');
  const second = await log(`?limit=3&before=${first.at(-1)!.seq}`);
  expect([...first, ...second]).toEqual(all.slice(0, 6));
  expect((await api.call('get', '/audit-log?limit=0')).status).toBe(422);
});

it('không sửa, không xóa được nhật ký', async () => {
  for (const sql of ['DELETE FROM audit_log', `UPDATE audit_log SET action = 'CREATED'`, 'TRUNCATE audit_log']) {
    await expect(api.pool.query(sql)).rejects.toThrow('chỉ được ghi thêm');
  }
});
