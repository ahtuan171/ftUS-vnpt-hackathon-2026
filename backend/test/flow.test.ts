import readXlsxFile from 'read-excel-file/node';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { Assessment, BidCase, Capability, Requirement, Tender } from '../src/contracts/bidexpand.ts';
import { PortfolioVersion, WorkloadSummary } from '../src/contracts/bidscale.ts';
import { PackageVersion } from '../src/contracts/bidwin.ts';
import { list } from '../src/contracts/common.ts';
import { DEMO_USER_IDS } from '../src/db/seed.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { runJob } from '../src/modules/extraction/service.ts';
import { type Api, approveSharing, type CaseIds, restartApp, startApi, uploadPdf } from './api.ts';

/** Đi hết luồng chỉ bằng API, tắt rồi bật lại backend sau mỗi giai đoạn. */
let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());

async function restart() {
  const old = api.pool;
  Object.assign(api, restartApp(api));
  await old.end();
}

it('từ dữ liệu mẫu đến file XLSX, khởi động lại giữa chừng', async () => {
  // Đánh giá và quyết định dự thầu.
  const cases = {} as CaseIds;
  for (const code of ['T1', 'T2', 'T3'] as const) {
    const body = { tender_id: stableId(`tender:${code}`) };
    cases[code] = (await api.ok(BidCase, 'post', '/bid-cases', { body })).bid_case_id;
    await api.ok(Assessment, 'post', `/bid-cases/${cases[code]}/assessments`);
  }
  await restart();
  for (const code of ['T1', 'T2', 'T3'] as const) {
    const run = await api.ok(Assessment, 'get', `/bid-cases/${cases[code]}/assessments/current`);
    await api.ok(Assessment, 'post', `/assessments/${run.assessment_run_id}/decision`, {
      as: 'approver', body: { decision: run.recommendation },
    });
  }

  // Dùng chung và danh mục.
  await approveSharing(api, cases);
  await restart();
  const workload = await api.ok(WorkloadSummary, 'get', '/workload-summary');
  expect([workload.baseline_hours, workload.optimized_hours]).toEqual([90, 66.5]);
  const portfolio = await api.ok(PortfolioVersion, 'post', '/portfolios/optimize', { body: { bid_case_ids: Object.values(cases) } });
  await restart();
  const approved = await api.ok(PortfolioVersion, 'post', `/portfolio-versions/${portfolio.portfolio_version_id}/decision`, {
    as: 'approver', body: { decision: 'APPROVED' },
  });
  expect([approved.selected.length, approved.total_hours]).toEqual([3, 66.5]);

  // Hồ sơ T2 bị chặn vì chứng chỉ hết hạn, thay xong thì duyệt được.
  const v1 = await api.ok(PackageVersion, 'post', `/bid-cases/${cases.T2}/packages`);
  expect(v1.critical_count).toBe(1);
  await api.ok(Capability, 'post', `/capabilities/${stableId('capability:E07')}/evidence`, {
    body: { replaces_evidence_id: stableId('evidence:E07'), document_title: 'iso27001-moi.pdf', valid_until: '2029-11-30' },
  });
  await restart();
  const v2 = await api.ok(PackageVersion, 'get', `/bid-cases/${cases.T2}/packages/current`);
  const path = `/package-versions/${v2.package_version_id}`;
  await api.ok(PackageVersion, 'post', `${path}/decision`, { as: 'approver', body: { decision: 'APPROVED' } });
  await restart();
  expect((await api.ok(PackageVersion, 'post', `${path}/ready`)).review_status).toBe('READY_FOR_SUBMISSION');

  const file = await request(api.app).get(`/api/v1${path}/export.xlsx`).set('X-Demo-User', DEMO_USER_IDS.bidManager).responseType('blob');
  const [table] = await readXlsxFile(file.body as Buffer);
  expect(table!.data).toHaveLength(1 + 10);
});

it('từ file PDF đến hồ sơ', async () => {
  const { job } = await uploadPdf(api, 'toàn luồng', { submission_deadline_at: '2027-01-15T17:00:00+07:00' });
  await restart();
  await runJob(api, job.job_id, true);
  expect((await api.ok(list(Requirement), 'get', `/tenders/${job.tender_id}/requirements`)).items).toHaveLength(8);
  const { bid_case_id } = await api.ok(BidCase, 'post', '/bid-cases', { body: { tender_id: job.tender_id } });
  const run = await api.ok(Assessment, 'post', `/bid-cases/${bid_case_id}/assessments`);
  await api.ok(Assessment, 'post', `/assessments/${run.assessment_run_id}/decision`, { as: 'approver', body: { decision: 'BID' } });
  const version = await api.ok(PackageVersion, 'post', `/bid-cases/${bid_case_id}/packages`);
  expect([version.critical_count, version.rows.length]).toEqual([0, 8]);
  const { items } = await api.ok(list(Tender), 'get', '/tenders');
  expect(items.find((t) => t.tender_id === job.tender_id)).toMatchObject({ extraction: { status: 'SUCCEEDED' }, needs_review_count: 0 });
});
