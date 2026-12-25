import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { dropAll, migrate } from '../src/db/migrate.ts';
import { createPool, withTransaction } from '../src/db/pool.ts';
import { TEST_DATABASE_URL } from './database.ts';

const pool = createPool(TEST_DATABASE_URL);
afterAll(() => pool.end());

describe('migrate', () => {
  it('chạy lại thì không làm gì', async () => {
    expect(await migrate(pool)).toEqual([]);
  });

  it('báo lỗi khi file đã chạy bị sửa, và file hỏng không để lại gì', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'migrate-'));
    const url = pathToFileURL(dir + '/');
    try {
      await writeFile(join(dir, '001_core.sql'), 'SELECT 1;');
      await expect(migrate(pool, url)).rejects.toThrow(/bị sửa/);

      await rm(join(dir, '001_core.sql'));
      await writeFile(join(dir, '900_ok.sql'), 'CREATE TABLE tam (id int);');
      await writeFile(join(dir, '901_hong.sql'), 'CREATE TABLE;');
      await expect(migrate(pool, url)).rejects.toThrow(/syntax error/);
      const { rows } = await pool.query("SELECT to_regclass('tam') AS t");
      expect(rows[0].t).toBeNull();
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it('từ chối xóa database trên máy khác', async () => {
    await expect(dropAll(pool, 'postgres://u:p@db.example.com/bidscale')).rejects.toThrow(/Từ chối/);
  });
});

it('withTransaction hoàn tác khi có lỗi', async () => {
  const id = randomUUID();
  await expect(
    withTransaction(pool, async (c) => {
      await c.query("INSERT INTO organization (tenant_id, legal_name) VALUES ($1, 'X')", [id]);
      throw new Error('dừng');
    }),
  ).rejects.toThrow('dừng');
  const { rowCount } = await pool.query('SELECT 1 FROM organization WHERE tenant_id = $1', [id]);
  expect(rowCount).toBe(0);
});

describe('ràng buộc của 001_core', () => {
  // Mỗi test chạy trong một transaction rồi hoàn tác, nên không để lại dữ liệu.
  let db: pg.PoolClient;
  beforeEach(async () => {
    db = await pool.connect();
    await db.query('BEGIN');
  });
  afterEach(async () => {
    await db.query('ROLLBACK');
    db.release();
  });

  async function insert(table: string, values: Record<string, unknown>) {
    const cols = Object.keys(values);
    const { rows } = await db.query(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
      Object.values(values),
    );
    return rows[0];
  }

  const org = async () => (await insert('organization', { legal_name: 'X' })).tenant_id as string;

  /** Tài liệu có một phiên bản; `tenant` null là công khai. */
  async function docVersion(tenant: string | null) {
    const doc = await insert('document', { tenant_id: tenant, doc_category: 'HSMT', title: 'X' });
    return insert('document_version', {
      document_id: doc.document_id,
      version_no: 1,
      sha256: 'a'.repeat(64),
    });
  }

  async function requirement(owner: string | null) {
    const source = await insert('source_system', {
      source_code: randomUUID(),
      access_mode: 'MANUAL_IMPORT',
    });
    const tender = await insert('tender', {
      source_id: source.source_id,
      visibility_scope: owner ? 'TENANT' : 'PUBLIC',
      owner_tenant_id: owner,
    });
    const notice = await insert('notice_version', {
      tender_id: tender.tender_id,
      version_no: 1,
      title_raw: 'X',
      record_hash: 'b'.repeat(64),
    });
    return insert('requirement', {
      notice_version_id: notice.notice_version_id,
      category: 'TECHNICAL',
      mandatory_status: 'MANDATORY',
      requirement_text: 'RAM tối thiểu 16 GB',
    });
  }

  const evidence = (versionId: string, extra = {}) =>
    insert('evidence', { version_id: versionId, extraction_method: 'MANUAL', ...extra });

  it('tenant_id lấy từ bản ghi cha, không theo giá trị gửi lên', async () => {
    const [a, b] = [await org(), await org()];
    const version = await docVersion(a);
    expect(version.tenant_id).toBe(a);
    expect((await evidence(version.version_id, { tenant_id: b })).tenant_id).toBe(a);
    expect((await requirement(a)).tenant_id).toBe(a);
    expect((await requirement(null)).tenant_id).toBeNull();
  });

  it('yêu cầu không dùng được trích dẫn của công ty khác', async () => {
    const [a, b] = [await org(), await org()];
    const req = await requirement(a);
    const pub = await evidence((await docVersion(null)).version_id);
    const other = await evidence((await docVersion(b)).version_id);
    const link = (evidenceId: string) =>
      insert('requirement_source', { requirement_id: req.requirement_id, evidence_id: evidenceId });
    expect((await link(pub.evidence_id)).tenant_id).toBe(a);
    await expect(link(other.evidence_id)).rejects.toThrow(/thuộc công ty khác/);
  });

  it.each([
    ['thiếu khóa', { x1: 0, y1: 0, x2: 1 }],
    ['sai kiểu', { x1: '0', y1: 0, x2: 1, y2: 1 }],
    ['ngược tọa độ', { x1: 5, y1: 0, x2: 1, y2: 1 }],
    ['rỗng', {}],
  ])('bbox %s bị từ chối', async (_name, bbox) => {
    const { version_id } = await docVersion(null);
    await expect(evidence(version_id, { bbox_json: bbox })).rejects.toThrow(/evidence_bbox_valid/);
  });

  it('bbox đúng được nhận', async () => {
    const { version_id } = await docVersion(null);
    const row = await evidence(version_id, { bbox_json: { x1: 0, y1: 0, x2: 1, y2: 2 } });
    expect(row.bbox_json.y2).toBe(2);
  });

  it('phiên bản mới chỉ thay được phiên bản của cùng tài liệu', async () => {
    const [v1, other] = [await docVersion(null), await docVersion(null)];
    const next = { document_id: v1.document_id, version_no: 2, sha256: 'c'.repeat(64) };
    await db.query('SAVEPOINT s');
    await expect(
      insert('document_version', { ...next, supersedes_version_id: other.version_id }),
    ).rejects.toThrow(/foreign key/);
    await db.query('ROLLBACK TO s');
    await insert('document_version', { ...next, supersedes_version_id: v1.version_id });
  });

  describe('giờ trống', () => {
    async function availability(values: Record<string, unknown>) {
      const tenant_id = await org();
      const { employee_id } = await insert('employee_resource', {
        tenant_id,
        employee_code: 'NV1',
        full_name: 'X',
      });
      const row = {
        tenant_id,
        employee_id,
        bucket_start: '2027-01-01T00:00:00Z',
        bucket_end: '2027-01-15T00:00:00Z',
        allocated_hours: 20.5,
        ...values,
      };
      return { row, saved: await insert('resource_availability', row) };
    }

    it('NUMERIC trả về dạng số', async () => {
      const { saved } = await availability({});
      expect(saved.allocated_hours).toBe(20.5);
    });

    it('giờ đã cam kết không vượt giờ phân bổ', async () => {
      await expect(availability({ committed_hours: 21 })).rejects.toThrow(/check constraint/);
    });

    it('hai khoảng thời gian không chồng nhau', async () => {
      const { row } = await availability({});
      await insert('resource_availability', {
        ...row,
        bucket_start: row.bucket_end,
        bucket_end: '2027-02-01T00:00:00Z',
      });
      await expect(
        insert('resource_availability', { ...row, bucket_start: '2027-01-10T00:00:00Z' }),
      ).rejects.toThrow(/exclusion constraint/);
    });
  });

  it('cùng một HSMT: hai công ty đều tải được, một công ty không tải hai lần', async () => {
    const [a, b] = [await org(), await org()];
    const { source_id } = await insert('source_system', {
      source_code: 'S',
      access_mode: 'MANUAL_IMPORT',
    });
    const upload = (owner: string) =>
      insert('tender', {
        source_id,
        source_package_id: 'IB01',
        visibility_scope: 'TENANT',
        owner_tenant_id: owner,
      });
    await upload(a);
    await upload(b);
    await expect(upload(a)).rejects.toThrow(/uq_tender_source/);
  });
});
