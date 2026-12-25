import type { z } from 'zod';
import type { Capability, CapabilityPatch, NewEvidenceBody } from '../../contracts/bidexpand.ts';
import type { Db } from '../../db/pool.ts';

export type CapabilityRow = z.output<typeof Capability>;
type Attributes = CapabilityRow['attributes'];

/** Bỏ `ids` để lấy toàn bộ kho năng lực của công ty. */
export async function findCapabilities(db: Db, tenantId: string, ids?: string[]): Promise<CapabilityRow[]> {
  const { rows } = await db.query<CapabilityRow>(
    `SELECT c.capability_id, c.capability_type, s.name, s.attributes, coalesce(e.evidence, '[]') AS evidence
       FROM capability c
       JOIN capability_summary s USING (capability_id)
       LEFT JOIN LATERAL (
         SELECT jsonb_agg(evidence_json(ce.evidence_id) ORDER BY ce.evidence_id) AS evidence
           FROM capability_evidence ce WHERE ce.capability_id = c.capability_id) e ON true
      WHERE c.tenant_id = $1 AND ($2::uuid[] IS NULL OR c.capability_id = ANY($2))
      ORDER BY c.capability_type, s.name`,
    [tenantId, ids ?? null],
  );
  return rows;
}

/** Khóa năng lực đến hết transaction; trả null nếu không thuộc công ty. */
export async function lockCapabilityType(db: Db, tenantId: string, id: string) {
  const { rows } = await db.query<{ capability_type: CapabilityRow['capability_type'] }>(
    'SELECT capability_type FROM capability WHERE capability_id = $2 AND tenant_id = $1 FOR UPDATE',
    [tenantId, id],
  );
  return rows[0]?.capability_type ?? null;
}

const BILLION = 1e9;

/**
 * Bảng con và cách ghi giá trị của từng loại. Trừ PRODUCT, mỗi năng lực có đúng một thuộc tính;
 * `unit` là đơn vị duy nhất được nhận (null: không có giá trị).
 */
export const STORAGE = {
  PRODUCT: { table: 'product_capability', name: 'product_name' },
  CERTIFICATE: { table: 'certificate_capability', name: 'certificate_name', unit: null },
  EXPERIENCE: { table: 'experience_capability', name: 'project_title', value: 'contract_value', scale: BILLION, unit: 'tỷ VND' },
  PERSONNEL: { table: 'personnel_capability', name: 'qualification_title', value: 'years_experience', scale: 1, unit: 'năm' },
  FINANCIAL: { table: 'financial_capability', name: 'metric_name', value: 'amount', scale: BILLION, unit: 'tỷ VND' },
} as const;

export async function updateCapability(
  db: Db,
  id: string,
  type: CapabilityRow['capability_type'],
  patch: z.output<typeof CapabilityPatch>,
): Promise<void> {
  const target = STORAGE[type];
  const set = (column: string, value: unknown) =>
    db.query(`UPDATE ${target.table} SET ${column} = $2 WHERE capability_id = $1`, [id, value]);

  if (patch.name !== undefined) await set(target.name, patch.name);
  if (!patch.attributes) return;
  if (type === 'PRODUCT') {
    await set('specs_json', specsOf(patch.attributes));
  } else if ('value' in target) {
    const { value } = patch.attributes[0]!;
    await set(target.value, value === null ? null : value * target.scale);
  }
}

const specsOf = (attributes: Attributes) =>
  Object.fromEntries(attributes.map(({ attribute, value, unit }) => [attribute, { value, unit }]));

/** Tài liệu chứa minh chứng đang dùng của năng lực; null nếu minh chứng đã bị thay hoặc không thuộc năng lực này. */
export async function findCurrentDocument(db: Db, capabilityId: string, evidenceId: string): Promise<string | null> {
  const { rows } = await db.query<{ document_id: string }>(
    `SELECT dv.document_id
       FROM capability_evidence ce JOIN evidence USING (evidence_id) JOIN document_version dv USING (version_id)
      WHERE ce.capability_id = $1 AND ce.evidence_id = $2`,
    [capabilityId, evidenceId],
  );
  return rows[0]?.document_id ?? null;
}

export async function createDocument(db: Db, tenantId: string, title: string): Promise<string> {
  const { rows } = await db.query<{ document_id: string }>(
    `INSERT INTO document (tenant_id, doc_category, title) VALUES ($1, 'COMPANY_EVIDENCE', $2) RETURNING document_id`,
    [tenantId, title],
  );
  return rows[0]!.document_id;
}

/** Thêm phiên bản tài liệu và minh chứng trong đó, gắn vào năng lực. Phiên bản cũ được giữ nguyên nội dung. */
export async function addEvidence(
  db: Db,
  input: { tenantId: string; capabilityId: string; documentId: string; sha256: string } & z.output<typeof NewEvidenceBody>,
): Promise<void> {
  // Khóa tài liệu để hai người cùng thay không tạo trùng số phiên bản.
  await db.query('SELECT 1 FROM document WHERE document_id = $1 FOR UPDATE', [input.documentId]);
  const latest = await db.query<{ version_id: string; version_no: number }>(
    `UPDATE document_version SET lifecycle_status = 'SUPERSEDED'
      WHERE version_id = (SELECT version_id FROM document_version WHERE document_id = $1 ORDER BY version_no DESC LIMIT 1)
      RETURNING version_id, version_no`,
    [input.documentId],
  );
  const previous = latest.rows[0];
  await db.query(
    `WITH v AS (
       INSERT INTO document_version (document_id, supersedes_version_id, version_no, sha256, file_name, valid_from, valid_until, parse_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'SUCCESS') RETURNING version_id)
     , e AS (
       INSERT INTO evidence (version_id, page_no, source_quote, extraction_method, verification_status, tenant_id)
       SELECT version_id, $8, $9, 'MANUAL', 'VERIFIED', $10 FROM v RETURNING evidence_id)
     INSERT INTO capability_evidence (capability_id, tenant_id, evidence_id) SELECT $11, $10, evidence_id FROM e`,
    [
      input.documentId, previous?.version_id ?? null, (previous?.version_no ?? 0) + 1, input.sha256,
      input.document_title, input.valid_from ?? null, input.valid_until ?? null,
      input.page_no ?? null, input.source_quote ?? null, input.tenantId, input.capabilityId,
    ],
  );
}

export async function unlinkEvidence(db: Db, capabilityId: string, evidenceId: string): Promise<void> {
  await db.query('DELETE FROM capability_evidence WHERE capability_id = $1 AND evidence_id = $2', [capabilityId, evidenceId]);
}
