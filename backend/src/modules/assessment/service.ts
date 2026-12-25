import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { z } from 'zod';
import type { AssessmentDecisionBody, NewBidCaseBody } from '../../contracts/bidexpand.ts';
import { type Db, withTransaction } from '../../db/pool.ts';
import { AppError, conflict, notFound } from '../../lib/errors.ts';
import type { WorkerClient } from '../../worker/client.ts';
import { toWorkerRequirement } from '../../worker/mapping.ts';
import type { DemoUser } from '../auth/repo.ts';
import { findCapabilities } from '../capability/repo.ts';
import { createTasks } from '../task/repo.ts';
import { findNotice, findRequirements, type Notice } from '../tender/repo.ts';
import * as repo from './repo.ts';
import { assessRequirement, isMandatory, recommend } from './rules.ts';

const MAX_CANDIDATES = 5;

const bidCaseMissing = () => notFound('Không tìm thấy hồ sơ theo đuổi');
const runMissing = () => notFound('Không tìm thấy lượt đánh giá');

export async function createBidCase(pool: Pool, tenantId: string, body: z.output<typeof NewBidCaseBody>) {
  if (!(await findNotice(pool, tenantId, body.tender_id))) throw notFound('Không tìm thấy gói thầu');
  const created = await withTransaction(pool, (db) => repo.insertBidCase(db, tenantId, body));
  if (!created) throw conflict('BID_CASE_EXISTS', 'Công ty đã theo đuổi gói này');
  return created;
}

interface Pair {
  requirement_id: string;
  capability_id: string;
  score: number;
}

/** Hỏi worker các cặp có thể khớp. Bỏ cặp có mã lạ hoặc điểm sai thay vì tin worker. */
async function askWorker(db: Db, worker: WorkerClient, tenantId: string, notice: Notice): Promise<Pair[]> {
  const [requirements, capabilities] = await Promise.all([
    findRequirements(db, tenantId, { noticeVersionId: notice.notice_version_id }),
    findCapabilities(db, tenantId),
  ]);
  const { candidates } = await worker.matchCapabilities({
    meta: { request_id: randomUUID(), tenant_id: tenantId },
    requirements: requirements.map(toWorkerRequirement),
    capabilities: capabilities.map((c) => ({
      capability_id: c.capability_id,
      name: c.name,
      attributes: c.attributes.map((a) => ({
        attribute: a.attribute,
        unit: a.unit ?? '',
        ...(a.value !== null && { value: a.value }),
      })),
    })),
    max_candidates: MAX_CANDIDATES,
  });

  const known = new Set([
    ...requirements.map((r) => r.requirement_id),
    ...capabilities.map((c) => c.capability_id),
  ]);
  const pairs = new Map<string, Pair>();
  for (const { requirement_id, capability_id, score } of candidates) {
    const valid = known.has(requirement_id) && known.has(capability_id) && score >= 0 && score <= 1;
    if (valid) pairs.set(`${requirement_id} ${capability_id}`, { requirement_id, capability_id, score });
  }
  return [...pairs.values()];
}

/** Chạy luật trên dữ liệu hiện tại rồi lưu lượt mới. `bidCase` phải đang được khóa. */
async function runRules(
  db: Db, tenantId: string, bidCase: repo.BidCaseRow, notice: Notice, pairs: Pair[], trigger: repo.NewRun['trigger'],
) {
  const deadline = notice.submission_deadline_at;
  if (!deadline) throw conflict('DEADLINE_MISSING', 'Gói chưa có hạn nộp nên không xét được hiệu lực');
  const requirements = await findRequirements(db, tenantId, { noticeVersionId: notice.notice_version_id });
  // Không có gì để xét thì mọi điều kiện đều "đạt", nên phải chặn.
  if (!requirements.length) throw conflict('NO_REQUIREMENTS', 'Gói chưa có yêu cầu nào');
  const capabilities = new Map((await findCapabilities(db, tenantId)).map((c) => [c.capability_id, c]));

  const rows = requirements.map((requirement) => {
    const candidates = pairs
      .filter((p) => p.requirement_id === requirement.requirement_id && capabilities.has(p.capability_id))
      .map((p) => ({ capability: capabilities.get(p.capability_id)!, score: p.score }));
    return {
      requirement,
      requirementId: requirement.requirement_id,
      mandatory: isMandatory(requirement),
      ...assessRequirement(requirement, candidates, deadline),
    };
  });
  const recommendation = recommend(rows);
  const runId = await repo.insertRun(db, {
    tenantId, bidCase, noticeVersionId: notice.notice_version_id, trigger, recommendation, rows,
  });
  return { runId, recommendation };
}

/** Quyết định cũ chỉ còn hiệu lực khi kết quả mới không kém hơn điều đã duyệt. */
async function dropOutdatedDecision(db: Db, bidCase: repo.BidCaseRow, recommendation: string) {
  const outdated =
    (bidCase.lifecycle_status === 'QUALIFIED' && recommendation !== 'BID') ||
    (bidCase.lifecycle_status === 'CONDITIONAL' && recommendation === 'NO_BID');
  if (outdated) await repo.setLifecycle(db, bidCase.bid_case_id, 'DRAFT');
}

/** `onAssessed` xét lại những gì được tạo ra từ kết quả cũ, trong cùng transaction. */
export async function runAssessment(
  pool: Pool, worker: WorkerClient, tenantId: string, bidCaseId: string,
  onAssessed: (db: Db, tenantId: string, bidCaseIds: string[]) => Promise<void>,
) {
  const bidCase = await repo.findBidCase(pool, tenantId, bidCaseId);
  if (!bidCase) throw bidCaseMissing();
  const notice = (await findNotice(pool, tenantId, bidCase.tender_id))!;
  if (!notice.submission_deadline_at) {
    throw conflict('DEADLINE_MISSING', 'Gói chưa có hạn nộp nên không xét được hiệu lực');
  }
  // Gọi worker trước khi mở transaction để không giữ khóa trong lúc chờ.
  const pairs = await askWorker(pool, worker, tenantId, notice);

  return withTransaction(pool, async (db) => {
    // Hạn nộp có thể vừa bị sửa trong lúc chờ worker nên phải đọc lại. Khóa gói trước hồ sơ, cùng thứ tự với lúc sửa gói.
    await db.query('SELECT 1 FROM tender WHERE tender_id = $1 FOR SHARE', [bidCase.tender_id]);
    const locked = (await repo.findBidCase(db, tenantId, bidCaseId, true))!;
    const latest = (await findNotice(db, tenantId, bidCase.tender_id))!;
    const { runId, recommendation } = await runRules(db, tenantId, locked, latest, pairs, 'MANUAL');
    await dropOutdatedDecision(db, locked, recommendation);
    await onAssessed(db, tenantId, [bidCaseId]);
    return (await repo.findAssessment(db, tenantId, { runId }))!;
  });
}

/**
 * Gọi trong cùng transaction với việc sửa năng lực hoặc yêu cầu, để không lúc nào kết quả
 * hiện hành còn dựa trên dữ liệu cũ. Dùng lại các cặp đã có nên không cần worker.
 */
export async function reassessAffected(
  db: Db, tenantId: string, changed: Parameters<typeof repo.findAffectedBidCases>[2],
): Promise<string[]> {
  const affected = await repo.findAffectedBidCases(db, tenantId, changed);
  for (const id of affected) {
    const bidCase = (await repo.findBidCase(db, tenantId, id, true))!;
    const notice = (await findNotice(db, tenantId, bidCase.tender_id))!;
    const pairs = await repo.findCurrentPairs(db, id);
    const { recommendation } = await runRules(db, tenantId, bidCase, notice, pairs, 'DATA_CHANGED');
    await dropOutdatedDecision(db, bidCase, recommendation);
  }
  return affected;
}

export async function currentAssessment(pool: Pool, tenantId: string, bidCaseId: string) {
  if (!(await repo.findBidCase(pool, tenantId, bidCaseId))) throw bidCaseMissing();
  const assessment = await repo.findAssessment(pool, tenantId, { bidCaseId });
  if (!assessment) throw new AppError(404, 'NOT_FOUND', 'Gói chưa chạy đánh giá');
  return assessment;
}

/** Chỉ gói đã duyệt Bid hoặc Conditional Bid mới có công việc để gộp và xếp người. */
export async function requireDecided(db: Db, tenantId: string, bidCaseIds: string[]): Promise<repo.BidCaseRow[]> {
  const cases: repo.BidCaseRow[] = [];
  for (const id of bidCaseIds) {
    const c = await repo.findBidCase(db, tenantId, id);
    if (!c) throw bidCaseMissing();
    if (c.lifecycle_status !== 'QUALIFIED' && c.lifecycle_status !== 'CONDITIONAL') {
      throw conflict('BID_NOT_DECIDED', 'Có gói chưa được duyệt Bid hoặc Conditional Bid', { bid_case_id: c.bid_case_id });
    }
    cases.push(c);
  }
  return cases;
}

const LIFECYCLE = { BID: 'QUALIFIED', CONDITIONAL_BID: 'CONDITIONAL', NO_BID: 'DECLINED' } as const;

export function decide(pool: Pool, user: DemoUser, runId: string, body: z.output<typeof AssessmentDecisionBody>) {
  return withTransaction(pool, async (db) => {
    const found = await repo.findAssessment(db, user.tenant_id, { runId });
    if (!found) throw runMissing();
    // Khóa rồi đọc lại: lượt mới có thể vừa được tạo.
    const bidCase = (await repo.findBidCase(db, user.tenant_id, found.bid_case_id, true))!;
    const run = (await repo.findAssessment(db, user.tenant_id, { runId }))!;
    if (!run.is_current) throw conflict('ASSESSMENT_NOT_CURRENT', 'Đã có lượt đánh giá mới hơn');

    const unmet = run.rows.filter((r) => isMandatory(r.requirement) && r.status !== 'VERIFIED_MET');
    if (body.decision === 'BID' && unmet.length) {
      throw conflict('MANDATORY_NOT_MET', `Còn ${unmet.length} yêu cầu bắt buộc chưa Đạt`, {
        requirement_ids: unmet.map((r) => r.requirement.requirement_id),
      });
    }
    await repo.insertDecision(db, {
      tenantId: user.tenant_id, membershipId: user.membership_id, target: { assessment_run_id: runId }, ...body,
    });
    await repo.setLifecycle(db, run.bid_case_id, LIFECYCLE[body.decision]);
    if (body.decision !== 'NO_BID') {
      const notice = (await findNotice(db, user.tenant_id, bidCase.tender_id))!;
      await createTasks(db, {
        tenantId: user.tenant_id,
        bidCaseId: run.bid_case_id,
        dueAt: notice.submission_deadline_at,
      });
    }
    return (await repo.findAssessment(db, user.tenant_id, { runId }))!;
  });
}
