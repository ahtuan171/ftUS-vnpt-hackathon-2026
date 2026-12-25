import type { z } from 'zod';
import type { Assessment, BidCase, NewBidCaseBody } from '../../contracts/bidexpand.ts';
import type { Db } from '../../db/pool.ts';
import { findRequirements } from '../tender/repo.ts';
import type { assessRequirement } from './rules.ts';

export type BidCaseRow = z.output<typeof BidCase>;
export type AssessmentRow = z.output<typeof Assessment>;

const BID_CASE = 'bid_case_id, tender_id, is_mandatory, priority, lifecycle_status';

/** Trả null nếu công ty đã theo đuổi gói này. */
export async function insertBidCase(
  db: Db, tenantId: string, body: z.output<typeof NewBidCaseBody>,
): Promise<BidCaseRow | null> {
  const { rows } = await db.query<BidCaseRow>(
    `INSERT INTO bid_case (tenant_id, tender_id, is_mandatory, priority) VALUES ($1, $2, $3, $4)
     ON CONFLICT (tenant_id, tender_id, lot_id) DO NOTHING RETURNING ${BID_CASE}`,
    [tenantId, body.tender_id, body.is_mandatory, body.priority],
  );
  return rows[0] ?? null;
}

export async function findBidCase(db: Db, tenantId: string, id: string, lock = false): Promise<BidCaseRow | null> {
  const { rows } = await db.query<BidCaseRow>(
    `SELECT ${BID_CASE} FROM bid_case WHERE bid_case_id = $2 AND tenant_id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [tenantId, id],
  );
  return rows[0] ?? null;
}

export async function setLifecycle(db: Db, bidCaseId: string, status: BidCaseRow['lifecycle_status']): Promise<void> {
  await db.query('UPDATE bid_case SET lifecycle_status = $2 WHERE bid_case_id = $1', [bidCaseId, status]);
}

export interface NewRun {
  tenantId: string;
  bidCase: BidCaseRow;
  noticeVersionId: string;
  trigger: 'MANUAL' | 'DATA_CHANGED';
  recommendation: AssessmentRow['recommendation'];
  rows: ({ requirementId: string; mandatory: boolean } & ReturnType<typeof assessRequirement>)[];
}

/** Lưu lượt mới và chuyển nó thành lượt hiện hành. Gọi sau khi đã khóa bid_case. */
export async function insertRun(db: Db, run: NewRun): Promise<string> {
  await db.query('UPDATE assessment_run SET is_current = false WHERE bid_case_id = $1 AND is_current', [
    run.bidCase.bid_case_id,
  ]);
  const inserted = await db.query<{ assessment_run_id: string }>(
    `INSERT INTO assessment_run (bid_case_id, tenant_id, tender_id, notice_version_id, run_seq, is_current, trigger_reason, recommendation)
     SELECT $1, $2, $3, $4, coalesce(max(run_seq), 0) + 1, true, $5, $6 FROM assessment_run WHERE bid_case_id = $1
     RETURNING assessment_run_id`,
    [run.bidCase.bid_case_id, run.tenantId, run.bidCase.tender_id, run.noticeVersionId, run.trigger, run.recommendation],
  );
  const runId = inserted.rows[0]!.assessment_run_id;

  for (const row of run.rows) {
    const item = await db.query<{ assessment_item_id: string }>(
      `INSERT INTO requirement_assessment (assessment_run_id, tenant_id, requirement_id, notice_version_id, qualification_status, rationale)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING assessment_item_id`,
      [runId, run.tenantId, row.requirementId, run.noticeVersionId, row.status, row.reason],
    );
    const itemId = item.rows[0]!.assessment_item_id;
    if (row.gap) {
      await db.query(
        `INSERT INTO capability_gap (assessment_item_id, tenant_id, gap_type, severity, description, fixable)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [itemId, run.tenantId, row.gap.gap_type, row.mandatory ? 'CRITICAL' : 'WARNING', row.reason, row.gap.fixable],
      );
    }
    for (const result of row.results) {
      const { capability } = result;
      const match = await db.query<{ match_id: string }>(
        `INSERT INTO capability_match (assessment_item_id, tenant_id, capability_id, score, is_selected, comparison_result, proposed_value_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING match_id`,
        [
          itemId, run.tenantId, capability.capability_id, result.score, result === row.selected,
          result.verdict.status, { name: capability.name, attributes: capability.attributes },
        ],
      );
      await db.query(
        `INSERT INTO match_evidence (match_id, tenant_id, evidence_id) SELECT $1, $2, unnest($3::uuid[])`,
        [match.rows[0]!.match_id, run.tenantId, capability.evidence.map((e) => e.evidence_id)],
      );
    }
  }
  return runId;
}

/** Tìm lượt theo mã, hoặc lượt hiện hành của một hồ sơ. */
export async function findAssessment(
  db: Db, tenantId: string, filter: { runId: string } | { bidCaseId: string },
): Promise<AssessmentRow | null> {
  const byRun = 'runId' in filter;
  const runs = await db.query(
    `SELECT a.assessment_run_id, a.bid_case_id, a.run_seq, a.is_current, a.completed_at, a.recommendation,
            decision_json(d.approval_id) AS decision
       FROM assessment_run a
       LEFT JOIN LATERAL (SELECT approval_id FROM decision_approval WHERE assessment_run_id = a.assessment_run_id
                           ORDER BY decided_at DESC, approval_id LIMIT 1) d ON true
      WHERE a.tenant_id = $1 AND ${byRun ? 'a.assessment_run_id = $2' : 'a.bid_case_id = $2 AND a.is_current'}`,
    [tenantId, byRun ? filter.runId : filter.bidCaseId],
  );
  const run = runs.rows[0];
  if (!run) return null;

  const items = await db.query(
    `SELECT i.assessment_item_id, i.requirement_id, i.qualification_status AS status, i.rationale AS reason,
            CASE WHEN g.gap_id IS NOT NULL THEN jsonb_build_object(
              'gap_type', g.gap_type, 'description', g.description, 'fixable', g.fixable) END AS gap,
            CASE WHEN m.match_id IS NOT NULL THEN jsonb_build_object(
              'capability_id', m.capability_id, 'capability_name', m.proposed_value_json ->> 'name', 'score', m.score,
              'evidence', coalesce((SELECT jsonb_agg(evidence_json(evidence_id) ORDER BY evidence_id)
                                      FROM match_evidence WHERE match_id = m.match_id), '[]')) END AS match
       FROM requirement_assessment i
       LEFT JOIN capability_gap g USING (assessment_item_id)
       LEFT JOIN capability_match m ON m.assessment_item_id = i.assessment_item_id AND m.is_selected
      WHERE i.assessment_run_id = $1`,
    [run.assessment_run_id],
  );
  const byRequirement = new Map(items.rows.map((i) => [i.requirement_id, i]));
  const requirements = await findRequirements(db, tenantId, { requirementIds: [...byRequirement.keys()] });
  const counts = { VERIFIED_MET: 0, PARTIALLY_MET: 0, NOT_MET: 0, UNVERIFIED: 0 };
  const rows = requirements.map((requirement): AssessmentRow['rows'][number] => {
    const { requirement_id: _, ...item } = byRequirement.get(requirement.requirement_id)!;
    counts[item.status as keyof typeof counts]++;
    return { ...item, requirement };
  });
  return { ...run, counts, rows };
}

/** Cặp yêu cầu – năng lực của lượt hiện hành, để chạy lại luật mà không cần gọi worker. */
export async function findCurrentPairs(db: Db, bidCaseId: string) {
  const { rows } = await db.query<{ requirement_id: string; capability_id: string; score: number }>(
    `SELECT i.requirement_id, m.capability_id, m.score
       FROM assessment_run a JOIN requirement_assessment i USING (assessment_run_id)
       JOIN capability_match m USING (assessment_item_id)
      WHERE a.bid_case_id = $1 AND a.is_current`,
    [bidCaseId],
  );
  return rows;
}

/** Hồ sơ có lượt hiện hành đang dựa vào năng lực hoặc yêu cầu vừa đổi. */
export async function findAffectedBidCases(
  db: Db, tenantId: string, changed: { capabilityId: string } | { requirementId: string } | { tenderId: string },
): Promise<string[]> {
  const [column, id] =
    'capabilityId' in changed ? ['m.capability_id', changed.capabilityId]
    : 'requirementId' in changed ? ['i.requirement_id', changed.requirementId]
    : ['a.tender_id', changed.tenderId];
  const { rows } = await db.query<{ bid_case_id: string }>(
    `SELECT DISTINCT a.bid_case_id
       FROM assessment_run a JOIN requirement_assessment i USING (assessment_run_id)
       LEFT JOIN capability_match m USING (assessment_item_id)
      WHERE a.tenant_id = $1 AND a.is_current AND ${column} = $2
      ORDER BY a.bid_case_id`,
    [tenantId, id],
  );
  return rows.map((r) => r.bid_case_id);
}

export async function insertDecision(
  db: Db,
  d: {
    tenantId: string;
    membershipId: string;
    decision: string;
    reason?: string | undefined;
    target: { assessment_run_id: string } | { portfolio_version_id: string } | { package_version_id: string };
  },
): Promise<void> {
  const [[column, targetId]] = Object.entries(d.target) as [[string, string]];
  await db.query(
    `INSERT INTO decision_approval (tenant_id, membership_id, ${column}, decision, reason) VALUES ($1, $2, $3, $4, $5)`,
    [d.tenantId, d.membershipId, targetId, d.decision, d.reason ?? null],
  );
}

