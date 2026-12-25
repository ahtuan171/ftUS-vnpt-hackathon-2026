import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { z } from 'zod';
import type { ReviewDecision } from '../../contracts/common.ts';
import { type Db, withTransaction } from '../../db/pool.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { findAssessment, findBidCase, insertDecision } from '../assessment/repo.ts';
import { requireDecided } from '../assessment/service.ts';
import type { DemoUser } from '../auth/repo.ts';
import * as repo from './repo.ts';
import { findingsOf, proposedValue } from './rules.ts';

const missing = () => notFound('Không tìm thấy phiên bản hồ sơ');

/** Nội dung hồ sơ theo lượt đánh giá hiện hành. `bid_case` phải đang được khóa. */
async function build(db: Db, tenantId: string, bidCaseId: string): Promise<repo.NewVersion> {
  const run = (await findAssessment(db, tenantId, { bidCaseId }))!;
  const offered = await repo.findOffered(db, run.assessment_run_id);
  const rows = run.rows.map((source) => ({
    source,
    proposed_value: proposedValue(source.requirement.constraint.attribute, offered.get(source.assessment_item_id)),
  }));
  const findings = findingsOf(run.rows);
  // Chỉ băm nội dung người dùng thấy, không băm mã của lượt đánh giá.
  const content = rows.map((r) => [r.source.requirement, r.source.status, r.proposed_value, r.source.match?.evidence]);
  const hash = createHash('sha256').update(JSON.stringify([content, findings])).digest('hex');
  return { tenantId, bidCaseId, runId: run.assessment_run_id, hash, rows, findings };
}

export function createVersion(pool: Pool, tenantId: string, bidCaseId: string) {
  return withTransaction(pool, async (db) => {
    await findBidCase(db, tenantId, bidCaseId, true);
    await requireDecided(db, tenantId, [bidCaseId]);
    const versionId = await repo.insertVersion(db, await build(db, tenantId, bidCaseId));
    return (await repo.findVersion(db, tenantId, { versionId }))!;
  });
}

/**
 * Đánh giá vừa đổi: hồ sơ đã có mà nội dung khác đi thì tạo phiên bản DRAFT mới.
 * Bản đã duyệt vẫn còn để xem nhưng không còn là bản mới nhất, nên phải duyệt lại.
 */
export async function refreshPackages(db: Db, tenantId: string, bidCaseIds: string[]): Promise<void> {
  for (const id of await repo.findCasesWithPackage(db, tenantId, bidCaseIds)) {
    const next = await build(db, tenantId, id);
    if (next.hash !== (await repo.latestHash(db, id))) await repo.insertVersion(db, next);
  }
}

export async function getVersion(pool: Pool, tenantId: string, versionId: string) {
  const version = await repo.findVersion(pool, tenantId, { versionId });
  if (!version) throw missing();
  return version;
}

export async function currentVersion(pool: Pool, tenantId: string, bidCaseId: string) {
  if (!(await findBidCase(pool, tenantId, bidCaseId))) throw notFound('Không tìm thấy hồ sơ theo đuổi');
  const version = await repo.findVersion(pool, tenantId, { bidCaseId });
  if (!version) throw notFound('Gói chưa có hồ sơ');
  return version;
}

/** Khóa hồ sơ theo đuổi rồi đọc lại, để không duyệt phiên bản vừa bị thay. */
async function lockLatest(db: Db, tenantId: string, versionId: string) {
  const found = await repo.findVersion(db, tenantId, { versionId });
  if (!found) throw missing();
  await findBidCase(db, tenantId, found.bid_case_id, true);
  const version = (await repo.findVersion(db, tenantId, { versionId }))!;
  if (!version.is_latest) throw conflict('NOT_LATEST', 'Đã có phiên bản hồ sơ mới hơn');
  return version;
}

async function requireSubmittable(db: Db, tenantId: string, version: repo.PackageRow) {
  if (version.critical_count) {
    throw conflict('CRITICAL_FINDINGS', `Còn ${version.critical_count} lỗi nghiêm trọng`, {
      critical_count: version.critical_count,
    });
  }
  // Dữ liệu từng xấu đi có thể đã làm quyết định dự thầu mất hiệu lực.
  await requireDecided(db, tenantId, [version.bid_case_id]);
}

export function decide(pool: Pool, user: DemoUser, versionId: string, body: z.output<typeof ReviewDecision>) {
  return withTransaction(pool, async (db) => {
    const version = await lockLatest(db, user.tenant_id, versionId);
    if (version.review_status !== 'DRAFT') throw conflict('ALREADY_DECIDED', 'Phiên bản đã được quyết định');
    if (body.decision === 'APPROVED') await requireSubmittable(db, user.tenant_id, version);
    await insertDecision(db, {
      tenantId: user.tenant_id, membershipId: user.membership_id, target: { package_version_id: versionId }, ...body,
    });
    await repo.setStatus(db, versionId, body.decision);
    return (await repo.findVersion(db, user.tenant_id, { versionId }))!;
  });
}

export function markReady(pool: Pool, tenantId: string, versionId: string) {
  return withTransaction(pool, async (db) => {
    const version = await lockLatest(db, tenantId, versionId);
    if (version.review_status === 'READY_FOR_SUBMISSION') return version;
    await requireSubmittable(db, tenantId, version);
    if (version.review_status !== 'APPROVED') throw conflict('NOT_APPROVED', 'Hồ sơ chưa được duyệt');
    await repo.setStatus(db, versionId, 'READY_FOR_SUBMISSION');
    return (await repo.findVersion(db, tenantId, { versionId }))!;
  });
}
