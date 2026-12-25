import type { Pool } from 'pg';
import type { Logger } from 'pino';
import type { z } from 'zod';
import type { UploadFields } from '../../contracts/bidexpand.ts';
import { withTransaction } from '../../db/pool.ts';
import { AppError, conflict, notFound } from '../../lib/errors.ts';
import { sha256 } from '../../lib/stable-id.ts';
import type { Storage } from '../../lib/storage.ts';
import type { WorkerClient } from '../../worker/client.ts';
import { onDataChanged } from '../change/service.ts';
import { findRequirements } from '../tender/repo.ts';
import type { JobQueue } from './queue.ts';
import * as repo from './repo.ts';
import { isSame, parseExtraction } from './rules.ts';

export interface ExtractionDeps {
  pool: Pool;
  log: Logger;
  storage: Storage;
  queue: JobQueue;
}

/** Hàng đợi tạm mất kết nối thì job vẫn nằm trong database và được đưa vào lại sau (`requeueOpenJobs`). */
async function enqueue({ queue, log }: ExtractionDeps, jobId: string) {
  await queue.add(jobId).catch((err: unknown) => log.error({ err, jobId }, 'Chưa đưa được job vào hàng đợi'));
}

export async function upload(
  deps: ExtractionDeps, tenantId: string,
  file: { name: string; data: Buffer }, fields: z.output<typeof UploadFields>,
) {
  // Đầu file có thể có vài byte thừa; các trình đọc PDF chấp nhận trong 1024 byte đầu.
  if (!file.data.subarray(0, 1024).includes('%PDF-')) {
    throw new AppError(422, 'NOT_A_PDF', 'File không phải PDF');
  }
  const hash = sha256(file.data);
  const storageKey = `${tenantId}/${hash}.pdf`;
  // Lưu file trước: file mồ côi thì vô hại, còn job trỏ tới file chưa có thì hỏng.
  if (!(await repo.findJob(deps.pool, tenantId, { sha256: hash }))) await deps.storage.put(storageKey, file.data);
  const jobId = await withTransaction(deps.pool, (db) =>
    repo.insertUpload(db, { tenantId, sha256: hash, storageKey, fileName: file.name, fields }),
  );
  if (jobId) await enqueue(deps, jobId);
  return { duplicate: !jobId, job: (await repo.findJob(deps.pool, tenantId, { sha256: hash }))! };
}

export async function getJob(pool: Pool, tenantId: string, jobId: string) {
  const job = await repo.findJob(pool, tenantId, { jobId });
  if (!job) throw notFound('Không tìm thấy job');
  return job;
}

export async function retry(deps: ExtractionDeps, tenantId: string, jobId: string) {
  await getJob(deps.pool, tenantId, jobId);
  if (!(await withTransaction(deps.pool, (db) => repo.requeueFailed(db, tenantId, jobId)))) {
    throw conflict('JOB_NOT_FAILED', 'Chỉ thử lại được job đã lỗi');
  }
  await enqueue(deps, jobId);
  return getJob(deps.pool, tenantId, jobId);
}

/** Đưa lại vào hàng đợi các job còn dở, phòng khi Redis mất dữ liệu hoặc backend tắt giữa chừng. */
export async function requeueOpenJobs(pool: Pool, queue: JobQueue): Promise<void> {
  for (const id of await repo.findOpenJobs(pool)) await queue.add(id);
}

/** Worker chưa bật thì đáng chờ rồi thử lại; các lỗi khác chạy lại ngay cũng không khác. */
const isTemporary = (err: unknown) => err instanceof AppError && err.code === 'WORKER_UNAVAILABLE';

/**
 * Chạy một job. Ném lỗi khi nên thử lại; các trường hợp khác tự ghi SUCCEEDED hoặc FAILED.
 * Yêu cầu và trạng thái SUCCEEDED được lưu trong cùng transaction, nên không có dữ liệu dở.
 */
export async function runJob(
  { pool, log, storage, worker }: Pick<ExtractionDeps, 'pool' | 'log' | 'storage'> & { worker: WorkerClient },
  jobId: string,
  lastAttempt: boolean,
): Promise<void> {
  const job = await repo.startJob(pool, jobId);
  if (!job) return;
  try {
    const response = await worker.extractRequirements({
      meta: { request_id: jobId, tenant_id: job.tenant_id, idempotency_key: job.sha256 },
      pdf: await storage.get(job.storage_object_key),
    });
    const { requirements, deadline } = parseExtraction(response);
    if (!requirements.length) {
      throw new AppError(422, 'NO_REQUIREMENTS', 'Không tìm thấy yêu cầu nào trong file; hãy nhập tay');
    }
    await withTransaction(pool, async (db) => {
      if (!(await repo.lockRunning(db, jobId))) return;
      // Cùng khóa với việc nhập tay, để không lưu hai lần một yêu cầu.
      await db.query('SELECT 1 FROM tender WHERE tender_id = $1 FOR UPDATE', [job.tender_id]);
      const source = { noticeVersionId: job.notice_version_id, versionId: job.version_id, method: 'LLM' as const };
      const existing = await findRequirements(db, job.tenant_id, { noticeVersionId: job.notice_version_id });
      for (const r of requirements) {
        if (!existing.some((e) => isSame(e, r))) await repo.insertRequirement(db, r, source);
      }
      if (deadline) await repo.fillDeadline(db, job.notice_version_id, deadline);
      // Người dùng có thể đã nhập tay và đánh giá trong lúc chờ.
      await onDataChanged(db, job.tenant_id, { tenderId: job.tender_id });
      await repo.finishJob(db, job, {
        model: response.usage?.model_version || null, prompt: response.usage?.prompt_version || null,
      });
    });
  } catch (err) {
    log.error({ err, jobId }, 'Trích xuất HSMT lỗi');
    if (isTemporary(err) && !lastAttempt) throw err;
    const { code, message } = err instanceof AppError ? err : { code: 'INTERNAL_ERROR', message: 'Lỗi hệ thống khi trích xuất' };
    await repo.finishJob(pool, job, { code, message });
  }
}
