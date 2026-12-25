import type { z } from 'zod';
import type { ExtractionJob, UploadFields } from '../../contracts/bidexpand.ts';
import type { Db } from '../../db/pool.ts';
import type { NewRequirement } from './rules.ts';

type JobRow = z.output<typeof ExtractionJob>;
const JOB_TYPE = 'EXTRACT_REQUIREMENTS';

export interface Upload {
  tenantId: string;
  sha256: string;
  storageKey: string;
  fileName: string;
  fields: z.output<typeof UploadFields>;
}

/** Tạo gói, tài liệu và job. Trả null nếu công ty đã tải đúng file này. */
export async function insertUpload(db: Db, u: Upload): Promise<string | null> {
  const tender = await db.query<{ tender_id: string }>(
    `INSERT INTO tender (source_id, source_package_id, visibility_scope, owner_tenant_id)
     SELECT source_id, $2, 'TENANT', $1 FROM source_system WHERE source_code = 'MANUAL_UPLOAD'
     ON CONFLICT DO NOTHING RETURNING tender_id`,
    [u.tenantId, u.sha256],
  );
  if (!tender.rows[0]) return null;

  const title = u.fields.title ?? u.fileName.replace(/\.pdf$/i, '');
  const created = await db.query<{ notice_version_id: string; document_id: string }>(
    `WITH notice AS (
       INSERT INTO notice_version (tender_id, version_no, notice_number_raw, title_raw, submission_deadline_at, record_hash)
       VALUES ($2, 1, $3, $4, $5, $6) RETURNING notice_version_id
     ), doc AS (
       INSERT INTO document (tenant_id, doc_category, title) VALUES ($1, 'HSMT', $4) RETURNING document_id
     )
     SELECT notice_version_id, document_id FROM notice, doc`,
    [u.tenantId, tender.rows[0].tender_id, u.fields.code ?? null, title, u.fields.submission_deadline_at ?? null, u.sha256],
  );
  const { notice_version_id, document_id } = created.rows[0]!;
  const version = await db.query<{ version_id: string }>(
    `INSERT INTO document_version (document_id, version_no, sha256, storage_object_key, file_name)
     VALUES ($1, 1, $2, $3, $4) RETURNING version_id`,
    [document_id, u.sha256, u.storageKey, u.fileName],
  );
  await db.query(
    `INSERT INTO notice_attachment (notice_version_id, version_id, attachment_role) VALUES ($1, $2, 'HSMT')`,
    [notice_version_id, version.rows[0]!.version_id],
  );
  const { rows } = await db.query<{ job_id: string }>(
    `INSERT INTO ai_processing_job (tenant_id, job_type, idempotency_key, input_hash, target_ref)
     VALUES ($1, '${JOB_TYPE}', $2::text, $2::text, $3) RETURNING job_id`,
    [u.tenantId, u.sha256, notice_version_id],
  );
  return rows[0]!.job_id;
}

/** Tìm theo mã job, hoặc theo nội dung file đã tải. */
export async function findJob(
  db: Db, tenantId: string, filter: { jobId: string } | { sha256: string },
): Promise<JobRow | null> {
  const byId = 'jobId' in filter;
  const { rows } = await db.query<{ job: JobRow }>(
    `SELECT extraction_job_json(job_id) AS job FROM ai_processing_job
      WHERE tenant_id = $1 AND job_type = '${JOB_TYPE}' AND ${byId ? 'job_id' : 'idempotency_key'} = $2`,
    [tenantId, byId ? filter.jobId : filter.sha256],
  );
  return rows[0]?.job ?? null;
}

export interface JobInput {
  job_id: string;
  tenant_id: string;
  tender_id: string;
  notice_version_id: string;
  sha256: string;
  version_id: string;
  storage_object_key: string;
}

/** Nhận job để chạy. Trả null nếu job đã xong, nhờ vậy chạy lại cùng job không gây gì thêm. */
export async function startJob(db: Db, jobId: string): Promise<JobInput | null> {
  const { rows } = await db.query<JobInput>(
    `UPDATE ai_processing_job j SET status = 'RUNNING', started_at = now(), finished_at = NULL
       FROM notice_attachment a JOIN document_version v USING (version_id) JOIN notice_version n USING (notice_version_id)
      WHERE j.job_id = $1 AND j.status IN ('QUEUED', 'RUNNING') AND a.notice_version_id = j.target_ref::uuid
      RETURNING j.job_id, j.tenant_id, n.tender_id, a.notice_version_id, j.input_hash AS sha256, v.version_id, v.storage_object_key`,
    [jobId],
  );
  return rows[0] ?? null;
}

/** Khóa job trước khi lưu; false nếu một lần chạy khác đã xong trước. */
export async function lockRunning(db: Db, jobId: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `SELECT 1 FROM ai_processing_job WHERE job_id = $1 AND status = 'RUNNING' FOR UPDATE`, [jobId],
  );
  return rowCount === 1;
}

export async function finishJob(
  db: Db, job: JobInput, result: { model: string | null; prompt: string | null } | { code: string; message: string },
): Promise<void> {
  const failed = 'code' in result;
  await db.query(
    `UPDATE ai_processing_job SET status = $2, finished_at = now(), error_code = $3, error_message = $4,
            model_version = coalesce($5, model_version), prompt_version = coalesce($6, prompt_version)
      WHERE job_id = $1 AND status = 'RUNNING'`,
    [
      job.job_id, failed ? 'FAILED' : 'SUCCEEDED', failed ? result.code : null, failed ? result.message : null,
      failed ? null : result.model, failed ? null : result.prompt,
    ],
  );
  await db.query('UPDATE document_version SET parse_status = $2 WHERE version_id = $1', [
    job.version_id, failed ? 'FAILED' : 'SUCCESS',
  ]);
}

/** Đưa job lỗi về hàng đợi; false nếu job không ở trạng thái lỗi. */
export async function requeueFailed(db: Db, tenantId: string, jobId: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE ai_processing_job SET status = 'QUEUED', error_code = NULL, error_message = NULL, started_at = NULL, finished_at = NULL
      WHERE job_id = $1 AND tenant_id = $2 AND job_type = '${JOB_TYPE}' AND status = 'FAILED'`,
    [jobId, tenantId],
  );
  return rowCount === 1;
}

export async function findOpenJobs(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ job_id: string }>(
    `SELECT job_id FROM ai_processing_job WHERE job_type = '${JOB_TYPE}' AND status IN ('QUEUED', 'RUNNING') ORDER BY created_at`,
  );
  return rows.map((r) => r.job_id);
}

/** Lưu một yêu cầu kèm trích dẫn; trả mã yêu cầu. */
export async function insertRequirement(
  db: Db,
  r: NewRequirement,
  source: { noticeVersionId: string; versionId: string | null; method: 'LLM' | 'MANUAL' },
): Promise<string> {
  const status = r.needs_review ? 'NEEDS_REVIEW' : 'VERIFIED';
  const { rows } = await db.query<{ requirement_id: string }>(
    `INSERT INTO requirement (notice_version_id, category, mandatory_status, requirement_text,
                              constraint_type, constraint_operator, constraint_value_num, constraint_unit, verification_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING requirement_id`,
    [
      source.noticeVersionId, r.category, r.mandatory_status, r.requirement_text,
      r.constraint.attribute, r.constraint.operator, r.constraint.value, r.constraint.unit, status,
    ],
  );
  const requirementId = rows[0]!.requirement_id;
  if (source.versionId && (r.page_no || r.source_quote)) {
    await db.query(
      `WITH e AS (
         INSERT INTO evidence (version_id, page_no, source_quote, bbox_json, extraction_method, verification_status)
         VALUES ($2, $3, $4, $5, $6, $7) RETURNING evidence_id
       ) INSERT INTO requirement_source (requirement_id, evidence_id) SELECT $1, evidence_id FROM e`,
      [requirementId, source.versionId, r.page_no, r.source_quote, r.bbox, source.method, status],
    );
  }
  return requirementId;
}

/** Hạn nộp người dùng đã nhập thì không để AI ghi đè. */
export async function fillDeadline(db: Db, noticeVersionId: string, deadline: string): Promise<void> {
  await db.query(
    'UPDATE notice_version SET submission_deadline_at = $2 WHERE notice_version_id = $1 AND submission_deadline_at IS NULL',
    [noticeVersionId, deadline],
  );
}
