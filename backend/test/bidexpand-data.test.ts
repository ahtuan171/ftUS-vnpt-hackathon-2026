import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Capability, Requirement, Tender } from '../src/contracts/bidexpand.ts';
import { list } from '../src/contracts/common.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { type Api, startApi } from './api.ts';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.stop());

const T2 = `/tenders/${stableId('tender:T2')}/requirements`;
const cap = (code: string) => `/capabilities/${stableId(`capability:${code}`)}`;
const UNKNOWN = stableId('khong-co');

/** Tạo công ty khác có một gói riêng, trả mã yêu cầu của gói đó. */
async function otherTenantRequirement() {
  const { rows } = await api.pool.query(`
    WITH o AS (INSERT INTO organization (legal_name) VALUES ('Khác') RETURNING tenant_id),
    t AS (INSERT INTO tender (source_id, visibility_scope, owner_tenant_id)
          SELECT source_id, 'TENANT', tenant_id FROM source_system, o RETURNING tender_id)
    SELECT tender_id FROM t`);
  const notice = await api.pool.query(
    `INSERT INTO notice_version (tender_id, version_no, title_raw, record_hash) VALUES ($1, 1, 'Riêng', repeat('a', 64))
     RETURNING notice_version_id`, [rows[0].tender_id]);
  const req = await api.pool.query(
    `INSERT INTO requirement (notice_version_id, category, mandatory_status, requirement_text)
     VALUES ($1, 'LEGAL', 'MANDATORY', 'x') RETURNING requirement_id`, [notice.rows[0].notice_version_id]);
  return { tenderId: rows[0].tender_id, requirementId: req.rows[0].requirement_id };
}

describe('gói thầu và yêu cầu', () => {
  it('trả 3 gói mẫu, đếm đúng số yêu cầu', async () => {
    const { items } = await api.ok(list(Tender), 'get', '/tenders');
    expect(items.map((t) => [t.code, t.requirement_count, t.mandatory_count, t.bid_case])).toEqual([
      ['T1', 8, 8, null],
      ['T2', 10, 9, null],
      ['T3', 9, 8, null],
    ]);
  });

  it('yêu cầu có trang và câu gốc', async () => {
    const { items } = await api.ok(list(Requirement), 'get', T2);
    expect(items).toHaveLength(10);
    expect(items.find((r) => r.constraint.attribute === 'ram')).toMatchObject({
      constraint: { operator: 'GTE', value: 32, unit: 'GB' },
      sources: [{ document_title: 'HSMT_T2_gia-lap.pdf', page_no: 24, source_quote: 'RAM tối thiểu 32 GB' }],
    });
  });

  it('xác nhận yêu cầu cần xem lại, sửa mức bắt buộc, ghi chú được giữ', async () => {
    const id = stableId('requirement:T2-R10');
    await api.pool.query("UPDATE requirement SET verification_status = 'NEEDS_REVIEW' WHERE requirement_id = $1", [id]);
    const path = `/requirements/${id}/review`;
    const first = await api.ok(Requirement, 'patch', path, { body: { mandatory_status: 'MANDATORY', note: 'Đã xem' } });
    expect(first).toMatchObject({ confirmed: true, mandatory_status: 'MANDATORY', review_note: 'Đã xem' });
    const second = await api.ok(Requirement, 'patch', path);
    expect(second).toMatchObject({ mandatory_status: 'MANDATORY', review_note: 'Đã xem' });
  });

  it('không thấy gói và yêu cầu của công ty khác', async () => {
    const other = await otherTenantRequirement();
    expect((await api.call('get', '/tenders')).body.items).toHaveLength(3);
    expect((await api.call('get', `/tenders/${other.tenderId}/requirements`)).status).toBe(404);
    expect((await api.call('patch', `/requirements/${other.requirementId}/review`)).status).toBe(404);
  });

  it('mã sai định dạng trả 422', async () => {
    expect((await api.call('get', '/tenders/abc/requirements')).status).toBe(422);
  });
});

describe('kho năng lực', () => {
  it('trả 9 năng lực kèm minh chứng', async () => {
    const { items } = await api.ok(list(Capability), 'get', '/capabilities');
    expect(items).toHaveLength(9);
    expect(items.every((c) => c.evidence.length === 1)).toBe(true);
  });

  it('sửa giá trị theo từng loại', async () => {
    const product = await api.ok(Capability, 'patch', cap('E03'), {
      body: { name: 'Laptop mới', attributes: [{ attribute: 'ram', value: 64, unit: 'GB' }] },
    });
    expect(product).toMatchObject({ name: 'Laptop mới', attributes: [{ attribute: 'ram', value: 64, unit: 'GB' }] });

    const revenue = await api.ok(Capability, 'patch', cap('E08'), {
      body: { attributes: [{ attribute: 'annual_revenue', value: 50.5, unit: 'tỷ VND' }] },
    });
    expect(revenue.attributes[0]!.value).toBe(50.5);
  });

  it.each([
    ['sai đơn vị', 'E08', [{ attribute: 'annual_revenue', value: 50, unit: 'triệu VND' }]],
    ['đổi thuộc tính', 'E08', [{ attribute: 'ram', value: 50, unit: 'tỷ VND' }]],
    ['chứng chỉ có giá trị', 'E06', [{ attribute: 'iso_9001', value: 1, unit: null }]],
    ['lặp thuộc tính', 'E03', Array(2).fill({ attribute: 'ram', value: 1, unit: 'GB' })],
    ['rỗng', 'E03', []],
  ])('từ chối %s', async (_name, code, attributes) => {
    expect((await api.call('patch', cap(code), { body: { attributes } })).status).toBe(422);
  });

  it('thay minh chứng tạo phiên bản mới, bản cũ giữ nguyên', async () => {
    const old = stableId('evidence:E07');
    const body = { replaces_evidence_id: old, document_title: 'iso-moi.pdf', valid_until: '2029-11-30' };
    const updated = await api.ok(Capability, 'post', `${cap('E07')}/evidence`, { body });
    expect(updated.evidence).toMatchObject([
      { document_title: 'iso-moi.pdf', document_version_no: 2, valid_until: '2029-11-30' },
    ]);

    const { rows } = await api.pool.query(
      `SELECT v.file_name, v.valid_until, v.lifecycle_status FROM evidence JOIN document_version v USING (version_id)
        WHERE evidence_id = $1`, [old]);
    expect(rows).toEqual([{ file_name: 'iso27001.pdf', valid_until: '2026-11-30', lifecycle_status: 'SUPERSEDED' }]);

    const again = await api.call('post', `${cap('E07')}/evidence`, { body });
    expect([again.status, again.body.code]).toEqual([409, 'EVIDENCE_NOT_CURRENT']);
  });

  it('hai năng lực chung một file: thay ở năng lực này không ảnh hưởng năng lực kia', async () => {
    const replace = (code: string) =>
      api.ok(Capability, 'post', `${cap(code)}/evidence`, {
        body: { replaces_evidence_id: stableId(`evidence:${code}`), document_title: `${code}.pdf` },
      });
    expect((await replace('E02')).evidence[0]!.document_version_no).toBe(2);
    const { items } = await api.ok(list(Capability), 'get', '/capabilities');
    const e08 = items.find((c) => c.capability_id === stableId('capability:E08'))!;
    expect(e08.evidence[0]!.document_title).toBe('bctc-2023-2025.pdf');
    expect((await replace('E08')).evidence[0]!.document_version_no).toBe(3);
  });

  it('thêm minh chứng mới, từ chối ngày ngược', async () => {
    const path = `${cap('E09')}/evidence`;
    const added = await api.ok(Capability, 'post', path, { body: { document_title: 'nghiem-thu.pdf', page_no: 2 } });
    expect(added.evidence).toHaveLength(2);
    const bad = { document_title: 'x', valid_from: '2027-02-01', valid_until: '2027-01-01' };
    expect((await api.call('post', path, { body: bad })).status).toBe(422);
    expect((await api.call('post', `/capabilities/${UNKNOWN}/evidence`, { body: { document_title: 'x' } })).status).toBe(404);
  });

  it('nạp lại dữ liệu mẫu không gắn lại minh chứng đã thay', async () => {
    const { seed } = await import('../src/db/seed.ts');
    await seed(api.pool);
    const { items } = await api.ok(list(Capability), 'get', '/capabilities');
    expect(items.find((c) => c.capability_id === stableId('capability:E07'))!.evidence).toHaveLength(1);
  });
});
