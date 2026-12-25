import type { z } from 'zod';
import type { Capability } from '../../contracts/bidexpand.ts';
import type { PackageVersion } from '../../contracts/bidwin.ts';
import type { Db } from '../../db/pool.ts';
import type { AssessmentRow } from '../assessment/repo.ts';
import type { NewFinding } from './rules.ts';

export type PackageRow = z.output<typeof PackageVersion>;

/** Tên và giá trị của năng lực được dùng, đúng như lúc đánh giá. Khóa là assessment_item_id. */
export async function findOffered(db: Db, runId: string) {
  const { rows } = await db.query<{ id: string; offered: Pick<z.output<typeof Capability>, 'name' | 'attributes'> }>(
    `SELECT m.assessment_item_id AS id, m.proposed_value_json AS offered
       FROM capability_match m JOIN requirement_assessment i USING (assessment_item_id)
      WHERE i.assessment_run_id = $1 AND m.is_selected`,
    [runId],
  );
  return new Map(rows.map((r) => [r.id, r.offered]));
}

/** Những hồ sơ theo đuổi đã từng tạo hồ sơ dự thầu. */
export async function findCasesWithPackage(db: Db, tenantId: string, bidCaseIds: string[]): Promise<string[]> {
  const { rows } = await db.query<{ bid_case_id: string }>(
    'SELECT bid_case_id FROM bid_package WHERE tenant_id = $1 AND bid_case_id = ANY($2)',
    [tenantId, bidCaseIds],
  );
  return rows.map((r) => r.bid_case_id);
}

export async function latestHash(db: Db, bidCaseId: string): Promise<string | null> {
  const { rows } = await db.query<{ content_hash: string }>(
    `SELECT v.content_hash FROM package_version v JOIN bid_package p USING (package_id)
      WHERE p.bid_case_id = $1 ORDER BY v.version_no DESC LIMIT 1`,
    [bidCaseId],
  );
  return rows[0]?.content_hash ?? null;
}

export interface NewVersion {
  tenantId: string;
  bidCaseId: string;
  runId: string;
  hash: string;
  rows: { source: AssessmentRow['rows'][number]; proposed_value: string | null }[];
  findings: NewFinding[];
}

/** Gọi sau khi đã khóa bid_case để số phiên bản không trùng. */
export async function insertVersion(db: Db, v: NewVersion): Promise<string> {
  await db.query(
    'INSERT INTO bid_package (bid_case_id, tenant_id) VALUES ($1, $2) ON CONFLICT (bid_case_id, package_scope) DO NOTHING',
    [v.bidCaseId, v.tenantId],
  );
  const { rows } = await db.query<{ package_version_id: string; notice_version_id: string }>(
    `INSERT INTO package_version (package_id, tenant_id, notice_version_id, assessment_run_id, version_no, content_hash)
     SELECT p.package_id, p.tenant_id, a.notice_version_id, a.assessment_run_id,
            1 + coalesce((SELECT max(version_no) FROM package_version WHERE package_id = p.package_id), 0), $4
       FROM bid_package p JOIN assessment_run a USING (bid_case_id)
      WHERE p.bid_case_id = $1 AND p.tenant_id = $2 AND a.assessment_run_id = $3
     RETURNING package_version_id, notice_version_id`,
    [v.bidCaseId, v.tenantId, v.runId, v.hash],
  );
  const { package_version_id: id, notice_version_id: noticeId } = rows[0]!;

  for (const [position, { source, proposed_value }] of v.rows.entries()) {
    const row = await db.query<{ row_id: string }>(
      `INSERT INTO compliance_row (package_version_id, notice_version_id, tenant_id, requirement_id, assessment_item_id,
                                   position, requirement_json, proposed_value, compliance_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING row_id`,
      [
        id, noticeId, v.tenantId, source.requirement.requirement_id, source.assessment_item_id,
        position, source.requirement, proposed_value, source.status,
      ],
    );
    await db.query('INSERT INTO row_evidence (row_id, tenant_id, evidence_id) SELECT $1, $2, unnest($3::uuid[])', [
      row.rows[0]!.row_id, v.tenantId, (source.match?.evidence ?? []).map((e) => e.evidence_id),
    ]);
  }
  for (const [position, f] of v.findings.entries()) {
    await db.query(
      `INSERT INTO compliance_finding (package_version_id, notice_version_id, tenant_id, requirement_id, position,
                                       severity, description, suggested_fix)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, noticeId, v.tenantId, f.requirement_id, position, f.severity, f.description, f.suggested_fix],
    );
  }
  return id;
}

/** Tìm theo mã phiên bản, hoặc phiên bản mới nhất của một hồ sơ theo đuổi. */
export async function findVersion(
  db: Db, tenantId: string, filter: { versionId: string } | { bidCaseId: string },
): Promise<PackageRow | null> {
  const byVersion = 'versionId' in filter;
  const { rows } = await db.query<PackageRow>(
    `SELECT v.package_version_id, p.bid_case_id, v.version_no, v.review_status,
            NOT EXISTS (SELECT 1 FROM package_version n WHERE n.package_id = v.package_id AND n.version_no > v.version_no) AS is_latest,
            v.created_at, f.critical_count, f.warning_count, decision_json(d.approval_id) AS decision, r.rows, f.findings
       FROM package_version v
       JOIN bid_package p USING (package_id)
       LEFT JOIN decision_approval d ON d.package_version_id = v.package_version_id
       CROSS JOIN LATERAL (
         SELECT coalesce(jsonb_agg(jsonb_build_object(
                  'row_id', c.row_id, 'requirement', c.requirement_json, 'proposed_value', c.proposed_value,
                  'compliance_status', c.compliance_status,
                  'evidence', coalesce((SELECT jsonb_agg(evidence_json(evidence_id) ORDER BY evidence_id)
                                          FROM row_evidence WHERE row_id = c.row_id), '[]')) ORDER BY c.position), '[]') AS rows
           FROM compliance_row c WHERE c.package_version_id = v.package_version_id) r
       CROSS JOIN LATERAL (
         SELECT (count(*) FILTER (WHERE severity = 'CRITICAL'))::int AS critical_count,
                (count(*) FILTER (WHERE severity = 'WARNING'))::int AS warning_count,
                coalesce(jsonb_agg(jsonb_build_object(
                  'finding_id', finding_id, 'severity', severity, 'requirement_id', requirement_id,
                  'description', description, 'suggested_fix', suggested_fix) ORDER BY position), '[]') AS findings
           FROM compliance_finding WHERE package_version_id = v.package_version_id) f
      WHERE v.tenant_id = $1 AND ${byVersion ? 'v.package_version_id' : 'p.bid_case_id'} = $2
      ORDER BY v.version_no DESC LIMIT 1`,
    [tenantId, byVersion ? filter.versionId : filter.bidCaseId],
  );
  return rows[0] ?? null;
}

export async function setStatus(db: Db, versionId: string, status: PackageRow['review_status']): Promise<void> {
  await db.query('UPDATE package_version SET review_status = $2 WHERE package_version_id = $1', [versionId, status]);
}

/** Gói thầu của phiên bản, để ghi vào file xuất. */
export async function findNoticeOf(db: Db, versionId: string) {
  const { rows } = await db.query<{ code: string | null; title: string; submission_deadline_at: string | null }>(
    `SELECT n.notice_number_raw AS code, n.title_raw AS title, n.submission_deadline_at
       FROM package_version v JOIN notice_version n USING (notice_version_id) WHERE v.package_version_id = $1`,
    [versionId],
  );
  return rows[0]!;
}
