import type { z } from 'zod';
import type { Requirement, RequirementReviewBody, Tender, TenderPatch } from '../../contracts/bidexpand.ts';
import type { Db } from '../../db/pool.ts';

type RequirementRow = z.output<typeof Requirement>;

/** Gói công khai và gói của công ty, theo phiên bản thông báo mới nhất. */
export async function listTenders(db: Db, tenantId: string, tenderId?: string): Promise<z.output<typeof Tender>[]> {
  const { rows } = await db.query(
    `SELECT t.tender_id, n.notice_number_raw AS code, n.title_raw AS title, n.submission_deadline_at,
            t.normalized_status AS status, r.requirement_count, r.mandatory_count, r.needs_review_count,
            CASE WHEN b.bid_case_id IS NOT NULL THEN jsonb_build_object(
              'bid_case_id', b.bid_case_id, 'tender_id', b.tender_id, 'is_mandatory', b.is_mandatory,
              'priority', b.priority, 'lifecycle_status', b.lifecycle_status) END AS bid_case,
            (SELECT extraction_job_json(job_id) FROM ai_processing_job
              WHERE target_ref = n.notice_version_id::text AND tenant_id = $1 LIMIT 1) AS extraction
       FROM tender t
       JOIN LATERAL (SELECT * FROM notice_version WHERE tender_id = t.tender_id
                      ORDER BY version_no DESC LIMIT 1) n ON true
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS requirement_count,
                (count(*) FILTER (WHERE r.mandatory_status IN ('MANDATORY', 'UNKNOWN')))::int AS mandatory_count,
                (count(*) FILTER (WHERE NOT r.confirmed))::int AS needs_review_count
           FROM requirement_for($1) r
          WHERE r.notice_version_id = n.notice_version_id
            AND r.verification_status NOT IN ('REJECTED', 'SUPERSEDED')) r
       LEFT JOIN bid_case b ON b.tender_id = t.tender_id AND b.tenant_id = $1
      WHERE (t.owner_tenant_id IS NULL OR t.owner_tenant_id = $1) AND ($2::uuid IS NULL OR t.tender_id = $2)
      ORDER BY n.submission_deadline_at NULLS LAST, n.notice_number_raw`,
    [tenantId, tenderId ?? null],
  );
  return rows;
}

export interface Notice {
  tender_id: string;
  notice_version_id: string;
  title: string;
  submission_deadline_at: string | null;
  /** Gói do công ty tự tải lên; gói công khai thì chỉ được xem. */
  is_own: boolean;
  /** File HSMT, để gắn trích dẫn vào. */
  version_id: string | null;
}

/** Phiên bản thông báo mới nhất của gói mà công ty được xem. */
export async function findNotice(db: Db, tenantId: string, tenderId: string): Promise<Notice | null> {
  const { rows } = await db.query<Notice>(
    `SELECT t.tender_id, n.notice_version_id, n.title_raw AS title, n.submission_deadline_at,
            t.owner_tenant_id IS NOT NULL AS is_own,
            (SELECT version_id FROM notice_attachment WHERE notice_version_id = n.notice_version_id LIMIT 1) AS version_id
       FROM tender t JOIN notice_version n USING (tender_id)
      WHERE t.tender_id = $2 AND (t.owner_tenant_id IS NULL OR t.owner_tenant_id = $1)
      ORDER BY n.version_no DESC LIMIT 1`,
    [tenantId, tenderId],
  );
  return rows[0] ?? null;
}

/** Yêu cầu đã áp dụng chỉnh sửa của công ty, lọc theo thông báo hoặc theo mã. */
export async function findRequirements(
  db: Db,
  tenantId: string,
  filter: { noticeVersionId: string } | { requirementIds: string[] },
): Promise<RequirementRow[]> {
  const byNotice = 'noticeVersionId' in filter;
  const { rows } = await db.query<RequirementRow>(
    `SELECT r.requirement_id, r.category, r.mandatory_status, r.requirement_text, r.constraint,
            r.verification_status, r.confirmed, r.review_note,
            coalesce(s.sources, '[]') AS sources
       FROM requirement_for($1) r
       LEFT JOIN LATERAL (
         SELECT min(e.page_no) AS first_page,
                jsonb_agg(jsonb_build_object('evidence_id', e.evidence_id,
                  'document_title', coalesce(dv.file_name, d.title),
                  'page_no', e.page_no, 'source_quote', e.source_quote) ORDER BY e.page_no) AS sources
           FROM requirement_source rs
           JOIN evidence e USING (evidence_id)
           JOIN document_version dv USING (version_id)
           JOIN document d USING (document_id)
          WHERE rs.requirement_id = r.requirement_id) s ON true
      WHERE ${byNotice ? "r.notice_version_id = $2 AND r.verification_status NOT IN ('REJECTED', 'SUPERSEDED')" : 'r.requirement_id = ANY($2)'}
      ORDER BY s.first_page, r.requirement_text`,
    [tenantId, byNotice ? filter.noticeVersionId : filter.requirementIds],
  );
  return rows;
}

export async function saveReview(
  db: Db,
  review: { tenantId: string; membershipId: string; requirementId: string } & z.output<typeof RequirementReviewBody>,
): Promise<void> {
  await db.query(
    `INSERT INTO requirement_review (tenant_id, requirement_id, membership_id, override_mandatory_status, note, override_text, override_constraint_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (tenant_id, requirement_id) DO UPDATE
       SET membership_id = EXCLUDED.membership_id, reviewed_at = now(),
           override_mandatory_status = coalesce(EXCLUDED.override_mandatory_status, requirement_review.override_mandatory_status),
           note = coalesce(EXCLUDED.note, requirement_review.note),
           override_text = coalesce(EXCLUDED.override_text, requirement_review.override_text),
           override_constraint_json = coalesce(EXCLUDED.override_constraint_json, requirement_review.override_constraint_json)`,
    [
      review.tenantId, review.requirementId, review.membershipId, review.mandatory_status ?? null,
      review.note ?? null, review.requirement_text ?? null, review.constraint ?? null,
    ],
  );
}

export async function updateNotice(db: Db, noticeVersionId: string, patch: z.output<typeof TenderPatch>): Promise<void> {
  await db.query(
    `UPDATE notice_version SET title_raw = coalesce($2, title_raw), notice_number_raw = coalesce($3, notice_number_raw),
            submission_deadline_at = coalesce($4, submission_deadline_at)
      WHERE notice_version_id = $1`,
    [noticeVersionId, patch.title ?? null, patch.code ?? null, patch.submission_deadline_at ?? null],
  );
}
