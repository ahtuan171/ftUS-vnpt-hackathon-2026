import type { Pool } from 'pg';
import type { z } from 'zod';
import type { NewRequirementBody, RequirementReviewBody, TenderPatch } from '../../contracts/bidexpand.ts';
import { type Db, withTransaction } from '../../db/pool.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import type { DemoUser } from '../auth/repo.ts';
import { onDataChanged } from '../change/service.ts';
import { insertRequirement } from '../extraction/repo.ts';
import { isSame } from '../extraction/rules.ts';
import * as repo from './repo.ts';

export async function requirementsOf(pool: Pool, tenantId: string, tenderId: string) {
  const notice = await repo.findNotice(pool, tenantId, tenderId);
  if (!notice) throw notFound('Không tìm thấy gói thầu');
  return repo.findRequirements(pool, tenantId, { noticeVersionId: notice.notice_version_id });
}

/** Khóa gói để hai lần sửa cùng lúc không ghi đè nhau. */
async function lockOwnTender(db: Db, tenantId: string, tenderId: string) {
  await db.query('SELECT 1 FROM tender WHERE tender_id = $1 AND owner_tenant_id = $2 FOR UPDATE', [tenderId, tenantId]);
  const notice = await repo.findNotice(db, tenantId, tenderId);
  if (!notice) throw notFound('Không tìm thấy gói thầu');
  if (!notice.is_own) throw conflict('TENDER_READ_ONLY', 'Gói công khai, không sửa được');
  return notice;
}

export function addRequirement(
  pool: Pool, tenantId: string, tenderId: string, body: z.output<typeof NewRequirementBody>,
) {
  return withTransaction(pool, async (db) => {
    const notice = await lockOwnTender(db, tenantId, tenderId);
    const existing = await repo.findRequirements(db, tenantId, { noticeVersionId: notice.notice_version_id });
    const same = existing.find((r) => isSame(r, body));
    if (same) throw conflict('REQUIREMENT_EXISTS', 'Gói đã có yêu cầu này', { requirement_id: same.requirement_id });
    const id = await insertRequirement(
      db,
      { ...body, page_no: body.page_no ?? null, source_quote: body.source_quote ?? null, bbox: null, needs_review: false },
      { noticeVersionId: notice.notice_version_id, versionId: notice.version_id, method: 'MANUAL' },
    );
    await onDataChanged(db, tenantId, { tenderId });
    return (await repo.findRequirements(db, tenantId, { requirementIds: [id] }))[0]!;
  });
}

export function updateTender(pool: Pool, tenantId: string, tenderId: string, patch: z.output<typeof TenderPatch>) {
  return withTransaction(pool, async (db) => {
    const notice = await lockOwnTender(db, tenantId, tenderId);
    const [before] = await repo.listTenders(db, tenantId, tenderId);
    const decided = ['QUALIFIED', 'CONDITIONAL'].includes(before!.bid_case?.lifecycle_status ?? '');
    if (patch.submission_deadline_at && decided) {
      throw conflict('BID_ALREADY_DECIDED', 'Gói đã duyệt Bid nên không đổi hạn nộp được');
    }
    await repo.updateNotice(db, notice.notice_version_id, patch);
    if (patch.submission_deadline_at) await onDataChanged(db, tenantId, { tenderId });
    return (await repo.listTenders(db, tenantId, tenderId))[0]!;
  });
}

export function reviewRequirement(
  pool: Pool, user: DemoUser, requirementId: string, body: z.output<typeof RequirementReviewBody>,
) {
  return withTransaction(pool, async (db) => {
    const find = () => repo.findRequirements(db, user.tenant_id, { requirementIds: [requirementId] });
    if (!(await find()).length) throw notFound('Không tìm thấy yêu cầu');
    await repo.saveReview(db, { tenantId: user.tenant_id, membershipId: user.membership_id, requirementId, ...body });
    await onDataChanged(db, user.tenant_id, { requirementId });
    return (await find())[0]!;
  });
}
