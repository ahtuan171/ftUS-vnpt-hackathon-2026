import readXlsxFile from 'read-excel-file/node';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Assessment } from '../src/contracts/bidexpand.ts';
import { PackageVersion } from '../src/contracts/bidwin.ts';
import { DEMO_USER_IDS } from '../src/db/seed.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { proposedValue } from '../src/modules/package/rules.ts';
import { STATUS_LABEL } from '../src/modules/package/xlsx.ts';
import { type Api, type CaseIds, qualifyAll, startApi } from './api.ts';

let api: Api;
let cases: CaseIds;
beforeAll(async () => {
  api = await startApi();
  cases = await qualifyAll(api);
});
afterAll(() => api.stop());

type Version = Awaited<ReturnType<typeof create>>;
const create = (code: keyof CaseIds) => api.ok(PackageVersion, 'post', `/bid-cases/${cases[code]}/packages`);
const current = (code: keyof CaseIds) => api.ok(PackageVersion, 'get', `/bid-cases/${cases[code]}/packages/current`);
const decide = (v: Version, body: object = { decision: 'APPROVED' }, as: 'approver' | 'bidManager' = 'approver') =>
  api.call('post', `/package-versions/${v.package_version_id}/decision`, { as, body });
const ready = (v: Version) => api.call('post', `/package-versions/${v.package_version_id}/ready`);
const codeOf = (res: { status: number; body: { code?: string } }) => [res.status, res.body.code];

/** Thay minh chứng đang dùng của một năng lực; trả mã minh chứng mới. */
async function renew(capability: string, replaces: string, valid_until: string): Promise<string> {
  const res = await api.call('post', `/capabilities/${stableId(`capability:${capability}`)}/evidence`, {
    body: { replaces_evidence_id: replaces, document_title: `${capability}-moi.pdf`, valid_until },
  });
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  return res.body.evidence.at(-1).evidence_id;
}

describe('gói T2 còn chứng chỉ hết hạn', () => {
  let v1: Version;

  it('chưa có hồ sơ thì 404', async () => {
    expect((await api.call('get', `/bid-cases/${cases.T2}/packages/current`)).status).toBe(404);
  });

  it('mỗi yêu cầu một dòng, bắt buộc chưa Đạt là lỗi nghiêm trọng', async () => {
    v1 = await create('T2');
    const run = await api.ok(Assessment, 'get', `/bid-cases/${cases.T2}/assessments/current`);
    expect(v1).toMatchObject({ version_no: 1, review_status: 'DRAFT', is_latest: true, critical_count: 1, warning_count: 1 });
    expect(v1.rows.map((r) => [r.requirement, r.compliance_status])).toEqual(run.rows.map((r) => [r.requirement, r.status]));
    expect(v1.findings.map((f) => [f.severity, f.requirement_id, f.description, f.suggested_fix])).toEqual([
      ['CRITICAL', stableId('requirement:T2-R03'), 'ISO 27001: Hết hạn ngày 30/11/2026', 'Cập nhật ISO 27001 còn hiệu lực'],
      ['WARNING', stableId('requirement:T2-R10'), expect.stringContaining('Chưa có minh chứng'), 'Bổ sung minh chứng'],
    ]);
  });

  it('còn lỗi nghiêm trọng thì không duyệt và không sẵn sàng nộp được', async () => {
    const res = await decide(v1);
    expect(codeOf(res)).toEqual([409, 'CRITICAL_FINDINGS']);
    expect(res.body.details).toEqual({ critical_count: 1 });
    expect(codeOf(await ready(v1))).toEqual([409, 'CRITICAL_FINDINGS']);
    expect((await current('T2')).decision).toBeNull();
  });

  it('sửa thẳng trong database cũng bị chặn', async () => {
    const id = [v1.package_version_id];
    await expect(api.pool.query(`UPDATE package_version SET review_status = 'APPROVED' WHERE package_version_id = $1`, id)).rejects.toThrow('lỗi nghiêm trọng');
    await expect(api.pool.query('DELETE FROM compliance_finding WHERE package_version_id = $1', id)).rejects.toThrow('không được sửa');
    await expect(api.pool.query(`UPDATE compliance_row SET compliance_status = 'VERIFIED_MET' WHERE package_version_id = $1`, id)).rejects.toThrow('không được sửa');
  });

  it('thay chứng chỉ: tự có phiên bản mới hết lỗi, duyệt rồi sẵn sàng nộp', async () => {
    await renew('E07', stableId('evidence:E07'), '2029-11-30');
    const v2 = await current('T2');
    expect(v2).toMatchObject({ version_no: 2, review_status: 'DRAFT', critical_count: 0, warning_count: 1 });

    expect(codeOf(await decide(v1))).toEqual([409, 'NOT_LATEST']);
    expect((await decide(v2, undefined, 'bidManager')).status).toBe(403);
    expect(codeOf(await ready(v2))).toEqual([409, 'NOT_APPROVED']);

    const approved = PackageVersion.parse((await decide(v2)).body);
    expect(approved).toMatchObject({ review_status: 'APPROVED', decision: { decision: 'APPROVED' } });
    expect(codeOf(await decide(v2))).toEqual([409, 'ALREADY_DECIDED']);
    expect((await ready(v2)).body.review_status).toBe('READY_FOR_SUBMISSION');

    // Phiên bản cũ giữ nguyên nội dung cũ.
    const old = await api.ok(PackageVersion, 'get', `/package-versions/${v1.package_version_id}`);
    expect(old).toEqual({ ...v1, is_latest: false });
  });
});

describe('đổi dữ liệu sau khi duyệt', () => {
  it('minh chứng đổi mà vẫn Đạt: phải duyệt lại phiên bản mới', async () => {
    const approved = PackageVersion.parse((await decide(await create('T1'))).body);
    const used = approved.rows.flatMap((r) => r.evidence).find((e) => e.evidence_id === stableId('evidence:E01'))!;
    await renew('E01', used.evidence_id, '2030-01-01');
    const next = await current('T1');
    expect(next).toMatchObject({ version_no: 2, review_status: 'DRAFT', critical_count: 0, decision: null });
    expect(codeOf(await ready(approved))).toEqual([409, 'NOT_LATEST']);
  });

  it('chạy lại đánh giá mà nội dung không đổi thì giữ phiên bản và quyết định', async () => {
    const approved = PackageVersion.parse((await decide(await current('T1'))).body);
    await api.ok(Assessment, 'post', `/bid-cases/${cases.T1}/assessments`);
    expect(await current('T1')).toEqual(approved);
  });
});

it('từ chối phải có lý do; tạo lại thì có phiên bản mới', async () => {
  const v = await create('T3');
  expect((await decide(v, { decision: 'REJECTED' })).status).toBe(422);
  const rejected = await decide(v, { decision: 'REJECTED', reason: 'Thiếu bản vẽ' });
  expect(rejected.body).toMatchObject({ review_status: 'REJECTED', decision: { reason: 'Thiếu bản vẽ' } });
  expect(codeOf(await ready(v))[0]).toBe(409);
  expect((await create('T3')).version_no).toBe(v.version_no + 1);
});

it('tạo cùng lúc không trùng số phiên bản', async () => {
  const made = await Promise.all([create('T3'), create('T3'), create('T3')]);
  expect(new Set(made.map((v) => v.version_no)).size).toBe(3);
});

it('XLSX khớp với API, có trang và câu gốc', async () => {
  const v = await current('T2');
  const res = await request(api.app)
    .get(`/api/v1/package-versions/${v.package_version_id}/export.xlsx`)
    .set('X-Demo-User', DEMO_USER_IDS.bidManager)
    .buffer()
    .parse((stream, done) => {
      const chunks: Buffer[] = [];
      stream.on('data', (c: Buffer) => chunks.push(c)).on('end', () => done(null, Buffer.concat(chunks)));
    });
  expect(res.status).toBe(200);
  expect(res.headers['content-type']).toContain('spreadsheetml');
  const [table, findings, info] = await readXlsxFile(res.body as Buffer);
  const [, ...rows] = table!.data;
  expect(rows.map((r) => [r[1], r[4], r[5], String(r[8]), r[9]])).toEqual(
    v.rows.map((r) => [
      r.requirement.requirement_text, r.proposed_value, STATUS_LABEL[r.compliance_status],
      r.requirement.sources.map((s) => s.page_no).join('\n'), r.requirement.sources.map((s) => s.source_quote).join('\n'),
    ]),
  );
  expect(findings!.data.slice(1).map((r) => r[2])).toEqual(v.findings.map((f) => f.description));
  expect(info!.data.flat()).toContain('Bản nháp, chưa duyệt'); // T1 đổi minh chứng dùng chung nên T2 có bản nháp mới
});

it('giá trị chào lấy số của đúng thuộc tính, không có số thì lấy tên', () => {
  const offered = { name: 'Máy X', attributes: [{ attribute: 'ram', value: 32, unit: 'GB' }, { attribute: 'iso', value: null, unit: null }] };
  expect([proposedValue('ram', offered), proposedValue('iso', offered), proposedValue('ram', undefined)]).toEqual(['32 GB', 'Máy X', null]);
});

// Doanh thu dùng cho cả 3 gói, nên để cuối file.
it('quyết định dự thầu mất hiệu lực thì không duyệt được hồ sơ', async () => {
  const revenue = (value: number) =>
    api.call('patch', `/capabilities/${stableId('capability:E08')}`, {
      body: { attributes: [{ attribute: 'annual_revenue', value, unit: 'tỷ VND' }] },
    });
  await revenue(1);
  expect((await current('T1')).critical_count).toBeGreaterThan(0);
  await revenue(999);
  const fixed = await current('T1');
  expect(fixed.critical_count).toBe(0);
  expect(codeOf(await decide(fixed))).toEqual([409, 'BID_NOT_DECIDED']);
  expect(codeOf(await api.call('post', `/bid-cases/${cases.T1}/packages`))).toEqual([409, 'BID_NOT_DECIDED']);
});
