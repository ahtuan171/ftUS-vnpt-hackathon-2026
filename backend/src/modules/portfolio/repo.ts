import type { z } from 'zod';
import type { PortfolioSummary, PortfolioVersion } from '../../contracts/bidscale.ts';
import type { Db } from '../../db/pool.ts';
import { sum, toHours } from '../../lib/hours.ts';
import type { PlanEmployee, PlanTask } from './rules.ts';

export type PortfolioRow = z.output<typeof PortfolioVersion>;

export interface SourceTask extends PlanTask {
  task_name: string;
  task_kind: 'SHARED' | 'UNIQUE';
}

/**
 * Công việc cho solver. Tắt dùng chung: mọi việc riêng. Bật: việc dùng chung đã duyệt
 * cộng những việc riêng chưa gộp.
 */
export async function findSourceTasks(db: Db, tenantId: string, bidCaseIds: string[], sharing: boolean): Promise<SourceTask[]> {
  const { rows } = await db.query<SourceTask>(
    `SELECT t.task_id, t.task_name, t.task_kind, round(t.estimated_prep_hours * 60)::int AS work_minutes,
            (SELECT jsonb_agg(jsonb_build_object('skill_code', s.skill_code, 'min_proficiency', ts.min_proficiency) ORDER BY s.skill_code)
               FROM task_skill ts JOIN skill s USING (skill_id) WHERE ts.task_id = t.task_id) AS skills,
            jsonb_agg(jsonb_build_object('bid_case_id', b.bid_case_id, 'review_minutes',
              CASE t.task_kind WHEN 'UNIQUE' THEN 0
                ELSE round(b.est_review_hours * 60) + round(b.est_adaptation_hours * 60) END) ORDER BY b.bid_case_id) AS uses
       FROM task t
       JOIN task_bid_case b USING (task_id)
       LEFT JOIN unique_task u USING (task_id)
       LEFT JOIN shared_task s USING (task_id)
      WHERE t.tenant_id = $1 AND b.bid_case_id = ANY($2)
        AND CASE t.task_kind
              WHEN 'UNIQUE' THEN NOT $3 OR u.parent_shared_task_id IS NULL
              ELSE $3 AND s.approval_status = 'APPROVED' AND b.applicability_status <> 'UNIQUE' END
      GROUP BY t.task_id
      ORDER BY t.sort_order, t.task_id`,
    [tenantId, bidCaseIds, sharing],
  );
  return rows;
}

/** Tổng phút nếu làm riêng từng gói. */
export async function baselineMinutes(db: Db, tenantId: string, bidCaseIds: string[]): Promise<number> {
  return sum((await findSourceTasks(db, tenantId, bidCaseIds, false)).map((t) => t.work_minutes));
}

/** Khóa danh mục của công ty, tạo nếu chưa có; mọi thay đổi phiên bản đi qua khóa này. */
export async function lockPortfolio(db: Db, tenantId: string): Promise<string> {
  const { rows } = await db.query<{ portfolio_id: string }>(
    `INSERT INTO bid_portfolio (tenant_id, portfolio_name) VALUES ($1, 'Danh mục chính')
     ON CONFLICT (tenant_id) DO UPDATE SET portfolio_name = bid_portfolio.portfolio_name RETURNING portfolio_id`,
    [tenantId],
  );
  return rows[0]!.portfolio_id;
}

export interface NewVersion {
  tenantId: string;
  solverStatus: PortfolioRow['solver_status'];
  solveMs: number;
  useSharing: boolean;
  isTrial: boolean;
  baselineMinutes: number;
  totalMinutes: number;
  inputHash: string;
  bidCases: { bid_case_id: string; priority: number; selected: boolean; reason: string | null; shortages: PortfolioRow['excluded'][number]['shortages'] }[];
  tasks: SourceTask[];
  employees: PlanEmployee[];
  assignments: { task_id: string; review_bid_case_id: string; employee_id: string; windows: { window_id: string; minutes: number }[] }[];
}

export async function insertVersion(db: Db, v: NewVersion): Promise<string> {
  const portfolioId = await lockPortfolio(db, v.tenantId);
  const inserted = await db.query<{ portfolio_version_id: string }>(
    `INSERT INTO portfolio_version (portfolio_id, tenant_id, version_no, solver_status, solve_ms, use_sharing, is_trial,
                                    baseline_minutes, total_minutes, input_snapshot_hash)
     SELECT $1, $2, coalesce(max(version_no), 0) + 1, $3, $4, $5, $6, $7, $8, $9 FROM portfolio_version WHERE portfolio_id = $1
     RETURNING portfolio_version_id`,
    [portfolioId, v.tenantId, v.solverStatus, v.solveMs, v.useSharing, v.isTrial, v.baselineMinutes, v.totalMinutes, v.inputHash],
  );
  const versionId = inserted.rows[0]!.portfolio_version_id;

  for (const c of v.bidCases) {
    await db.query(
      `INSERT INTO portfolio_tender (portfolio_version_id, bid_case_id, tenant_id, selected, priority_score, reason, exclusion_detail_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [versionId, c.bid_case_id, v.tenantId, c.selected, c.priority, c.reason, c.selected ? null : { shortages: c.shortages }],
    );
  }

  const snapshotIds = new Map<string, string>();
  for (const e of v.employees) {
    for (const w of e.windows) {
      const { rows } = await db.query<{ snapshot_id: string }>(
        `INSERT INTO resource_snapshot (snapshot_id, portfolio_version_id, employee_id, tenant_id, bucket_start, bucket_end, available_minutes)
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6) RETURNING snapshot_id`,
        [versionId, e.employee_id, v.tenantId, w.start, w.end, w.available_minutes],
      );
      snapshotIds.set(w.window_id, rows[0]!.snapshot_id);
    }
  }

  const selected = v.bidCases.filter((c) => c.selected).map((c) => c.bid_case_id);
  for (const [taskId, parts] of Map.groupBy(v.assignments, (a) => a.task_id)) {
    const task = v.tasks.find((t) => t.task_id === taskId)!;
    const { rows } = await db.query<{ portfolio_task_id: string }>(
      `INSERT INTO portfolio_task (portfolio_version_id, task_id, tenant_id, task_name, task_kind, skill_codes, bid_case_ids)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING portfolio_task_id`,
      [
        versionId, taskId, v.tenantId, task.task_name, task.task_kind, task.skills.map((s) => s.skill_code),
        task.uses.map((u) => u.bid_case_id).filter((id) => selected.includes(id)),
      ],
    );
    for (const part of parts) {
      for (const w of part.windows) {
        await db.query(
          `INSERT INTO planned_allocation (portfolio_task_id, review_bid_case_id, snapshot_id, tenant_id, allocated_minutes)
           VALUES ($1, $2, $3, $4, $5)`,
          [rows[0]!.portfolio_task_id, part.review_bid_case_id || null, snapshotIds.get(w.window_id), v.tenantId, w.minutes],
        );
      }
    }
  }
  return versionId;
}

const SUMMARY = `
  v.portfolio_version_id, v.version_no, v.solver_status, v.approval_status, v.is_active, v.use_sharing, v.is_trial,
  v.total_minutes, v.created_at,
  (SELECT count(*)::int FROM portfolio_tender WHERE portfolio_version_id = v.portfolio_version_id AND selected) AS selected_count`;

export async function listVersions(db: Db, tenantId: string): Promise<z.output<typeof PortfolioSummary>[]> {
  const { rows } = await db.query(
    `SELECT ${SUMMARY} FROM portfolio_version v WHERE v.tenant_id = $1 ORDER BY v.version_no DESC`, [tenantId],
  );
  return rows.map(({ total_minutes, ...v }) => ({ ...v, total_hours: toHours(total_minutes) }));
}

export async function findVersion(db: Db, tenantId: string, id: string): Promise<PortfolioRow | null> {
  const versions = await db.query(
    `SELECT ${SUMMARY}, v.solve_ms, v.baseline_minutes FROM portfolio_version v
      WHERE v.tenant_id = $1 AND v.portfolio_version_id = $2`,
    [tenantId, id],
  );
  if (!versions.rows[0]) return null;
  const { total_minutes, baseline_minutes, ...version } = versions.rows[0];

  const cases = await db.query(
    `SELECT p.bid_case_id, n.title_raw AS tender_title, p.selected, p.reason, p.exclusion_detail_json AS detail
       FROM portfolio_tender p JOIN bid_case b USING (bid_case_id)
       JOIN LATERAL (SELECT title_raw FROM notice_version WHERE tender_id = b.tender_id ORDER BY version_no DESC LIMIT 1) n ON true
      WHERE p.portfolio_version_id = $1 ORDER BY p.priority_score DESC, n.title_raw`,
    [id],
  );
  const load = await db.query(
    `SELECT e.employee_id, e.employee_code, coalesce(sum(s.available_minutes), 0)::int AS available
       FROM resource_snapshot s JOIN employee_resource e USING (employee_id)
      WHERE s.portfolio_version_id = $1 GROUP BY e.employee_id ORDER BY e.employee_code`,
    [id],
  );
  const parts = await findParts(db, { versionId: id });
  // Phần bị từ chối thì chưa có ai làm.
  const taken = parts.filter((p) => p.status !== 'REJECTED');
  return {
    ...version,
    baseline_hours: toHours(baseline_minutes),
    total_hours: toHours(total_minutes),
    selected: cases.rows.filter((c) => c.selected).map(({ bid_case_id, tender_title }) => ({ bid_case_id, tender_title })),
    excluded: cases.rows
      .filter((c) => !c.selected)
      .map(({ bid_case_id, tender_title, reason, detail }) => ({ bid_case_id, tender_title, reason, shortages: detail.shortages })),
    assignments: parts.map(toAssignment),
    staff_load: load.rows.map(({ available, ...e }) => ({
      ...e,
      available_hours: toHours(available),
      used_hours: toHours(sum(taken.filter((p) => p.employee_id === e.employee_id).map((p) => p.minutes))),
    })),
  };
}

type Assignment = PortfolioRow['assignments'][number];
type Part = Omit<Assignment, 'hours'> & { minutes: number };
const toAssignment = ({ minutes, ...a }: Part): Assignment => ({ ...a, hours: toHours(minutes) });

export async function findAssignment(db: Db, id: string): Promise<Assignment> {
  return toAssignment((await findParts(db, { assignmentId: id }))[0]!);
}

/**
 * Từng phần việc và người phụ trách hiện tại: theo kế hoạch của solver, hoặc người mới nhất
 * nếu danh mục đã duyệt và có đổi người.
 */
export async function findParts(
  db: Db, filter: { versionId: string } | { assignmentId: string },
): Promise<Part[]> {
  const byVersion = 'versionId' in filter;
  const { rows } = await db.query<Part>(
    `SELECT a.assignment_id, a.assignment_status AS status, a.row_version, t.task_id, t.task_name,
            CASE WHEN p.review_bid_case_id IS NOT NULL THEN 'REVIEW' ELSE t.task_kind END AS work_kind,
            CASE WHEN p.review_bid_case_id IS NOT NULL THEN ARRAY[p.review_bid_case_id] ELSE t.bid_case_ids END AS bid_case_ids,
            t.skill_codes, e.employee_id, e.employee_code, p.minutes,
            coalesce(a.assignment_mode = 'MANUAL', false) AS is_manual, a.decision_reason
       FROM (SELECT x.portfolio_task_id, x.review_bid_case_id, s.employee_id, sum(x.allocated_minutes)::int AS minutes
               FROM planned_allocation x JOIN resource_snapshot s USING (snapshot_id)
              GROUP BY x.portfolio_task_id, x.review_bid_case_id, s.employee_id) p
       JOIN portfolio_task t USING (portfolio_task_id)
       JOIN task k ON k.task_id = t.task_id
       LEFT JOIN task_execution x ON x.portfolio_task_id = p.portfolio_task_id
                                 AND x.review_bid_case_id IS NOT DISTINCT FROM p.review_bid_case_id
       LEFT JOIN LATERAL (SELECT * FROM task_assignment WHERE execution_id = x.execution_id
                           ORDER BY created_at DESC LIMIT 1) a ON true
       JOIN employee_resource e ON e.employee_id = coalesce(a.employee_id, p.employee_id)
      WHERE ${byVersion ? 't.portfolio_version_id' : 'a.assignment_id'} = $1
      ORDER BY k.sort_order, t.task_id, p.review_bid_case_id NULLS FIRST`,
    [byVersion ? filter.versionId : filter.assignmentId],
  );
  return rows;
}

export interface VersionState {
  approval_status: PortfolioRow['approval_status'];
  solver_status: PortfolioRow['solver_status'];
  is_trial: boolean;
  use_sharing: boolean;
  input_snapshot_hash: string;
  bid_case_ids: string[];
}

export async function findVersionState(db: Db, tenantId: string, id: string): Promise<VersionState | null> {
  const { rows } = await db.query<VersionState>(
    `SELECT approval_status, solver_status, is_trial, use_sharing, input_snapshot_hash,
            ARRAY(SELECT bid_case_id FROM portfolio_tender WHERE portfolio_version_id = v.portfolio_version_id) AS bid_case_ids
       FROM portfolio_version v WHERE tenant_id = $1 AND portfolio_version_id = $2`,
    [tenantId, id],
  );
  return rows[0] ?? null;
}

export async function rejectVersion(db: Db, id: string): Promise<void> {
  await db.query(`UPDATE portfolio_version SET approval_status = 'REJECTED' WHERE portfolio_version_id = $1`, [id]);
}

/** Áp dụng phiên bản: thu hồi phân công của phiên bản trước rồi tạo phân công ở PROPOSED. */
export async function activateVersion(db: Db, tenantId: string, portfolioId: string, id: string): Promise<void> {
  await db.query(
    `WITH old AS (
       SELECT x.execution_id FROM portfolio_version v JOIN portfolio_task t USING (portfolio_version_id)
         JOIN task_execution x USING (portfolio_task_id) WHERE v.portfolio_id = $1 AND v.is_active)
     , released AS (
       UPDATE task_assignment SET assignment_status = 'RELEASED', released_at = now(), row_version = row_version + 1
        WHERE execution_id IN (SELECT execution_id FROM old) AND assignment_status IN ('PROPOSED', 'ASSIGNED'))
     UPDATE task_execution SET exec_status = 'CANCELLED' WHERE execution_id IN (SELECT execution_id FROM old)`,
    [portfolioId],
  );
  await db.query('UPDATE portfolio_version SET is_active = false WHERE portfolio_id = $1 AND is_active', [portfolioId]);
  await db.query(
    `UPDATE portfolio_version SET is_active = true, approval_status = 'APPROVED' WHERE portfolio_version_id = $1`, [id],
  );
  await db.query(
    `WITH part AS (
       SELECT a.portfolio_task_id, a.review_bid_case_id, s.employee_id, sum(a.allocated_minutes)::int AS minutes
         FROM planned_allocation a JOIN resource_snapshot s USING (snapshot_id)
        WHERE s.portfolio_version_id = $1 GROUP BY 1, 2, 3)
     , execution AS (
       INSERT INTO task_execution (portfolio_task_id, review_bid_case_id, tenant_id)
       SELECT portfolio_task_id, review_bid_case_id, $2 FROM part RETURNING execution_id, portfolio_task_id, review_bid_case_id)
     INSERT INTO task_assignment (execution_id, employee_id, tenant_id, assigned_minutes)
     SELECT x.execution_id, p.employee_id, $2, p.minutes
       FROM part p JOIN execution x ON x.portfolio_task_id = p.portfolio_task_id
                                   AND x.review_bid_case_id IS NOT DISTINCT FROM p.review_bid_case_id`,
    [id, tenantId],
  );
}

export async function lockAssignment(db: Db, tenantId: string, id: string) {
  const { rows } = await db.query<{
    assignment_status: NonNullable<Assignment['status']>; row_version: number;
    execution_id: string; employee_id: string; assigned_minutes: number;
  }>(
    `SELECT assignment_status, row_version, execution_id, employee_id, assigned_minutes
       FROM task_assignment WHERE assignment_id = $2 AND tenant_id = $1 FOR UPDATE`,
    [tenantId, id],
  );
  return rows[0] ?? null;
}

/** Phần việc của phân công trong danh mục đang áp dụng; null nếu đã có người khác nhận hoặc danh mục đã thay. */
export async function findOpenPart(db: Db, assignmentId: string) {
  const { rows } = await db.query<{ portfolio_version_id: string; task_id: string; deadline: string }>(
    `SELECT t.portfolio_version_id, t.task_id,
            (SELECT min(n.submission_deadline_at) FROM bid_case b
               JOIN LATERAL (SELECT submission_deadline_at FROM notice_version WHERE tender_id = b.tender_id
                              ORDER BY version_no DESC LIMIT 1) n ON true
              WHERE b.bid_case_id = ANY(CASE WHEN x.review_bid_case_id IS NULL THEN t.bid_case_ids ELSE ARRAY[x.review_bid_case_id] END)) AS deadline
       FROM task_assignment a JOIN task_execution x USING (execution_id)
       JOIN portfolio_task t USING (portfolio_task_id) JOIN portfolio_version v USING (portfolio_version_id)
      WHERE a.assignment_id = $1 AND v.is_active
        AND NOT EXISTS (SELECT 1 FROM task_assignment n WHERE n.execution_id = a.execution_id AND n.created_at > a.created_at)`,
    [assignmentId],
  );
  return rows[0] ?? null;
}

/** Kỹ năng việc này cần mà nhân sự chưa có hoặc chưa đủ mức. */
export async function missingSkills(db: Db, taskId: string, employeeId: string): Promise<string[]> {
  const { rows } = await db.query<{ skill_code: string }>(
    `SELECT s.skill_code FROM task_skill t JOIN skill s USING (skill_id)
       LEFT JOIN resource_skill r ON r.skill_id = t.skill_id AND r.employee_id = $2
      WHERE t.task_id = $1 AND coalesce(r.proficiency_level, 0) < t.min_proficiency ORDER BY s.skill_code`,
    [taskId, employeeId],
  );
  return rows.map((r) => r.skill_code);
}

/** Giờ trống của nhân sự lúc lập danh mục: cả kỳ và phần nằm trước hạn. */
export async function findCapacity(db: Db, versionId: string, employeeId: string, deadline: string) {
  const { rows } = await db.query<{ total: number; before_deadline: number }>(
    `SELECT coalesce(sum(available_minutes), 0)::int AS total,
            coalesce(sum(available_minutes) FILTER (WHERE bucket_end <= $3), 0)::int AS before_deadline
       FROM resource_snapshot WHERE portfolio_version_id = $1 AND employee_id = $2`,
    [versionId, employeeId, deadline],
  );
  return rows[0]!;
}

export async function replaceAssignment(
  db: Db, id: string, d: { employeeId: string; membershipId: string; reason: string },
): Promise<string> {
  // Phân công đã bị từ chối thì giữ REJECTED để còn biết ai từ chối.
  await db.query(
    `UPDATE task_assignment SET assignment_status = 'RELEASED', released_at = now(), row_version = row_version + 1
      WHERE assignment_id = $1 AND assignment_status <> 'REJECTED'`,
    [id],
  );
  const { rows } = await db.query<{ assignment_id: string }>(
    `INSERT INTO task_assignment (execution_id, employee_id, tenant_id, assigned_minutes, assignment_mode, assignment_status,
                                  approved_by_membership_id, decision_reason, assigned_at, created_at)
     SELECT execution_id, $2, tenant_id, assigned_minutes, 'MANUAL', 'ASSIGNED', $3, $4, now(), clock_timestamp()
       FROM task_assignment WHERE assignment_id = $1 RETURNING assignment_id`,
    [id, d.employeeId, d.membershipId, d.reason],
  );
  return rows[0]!.assignment_id;
}

export async function decideAssignment(
  db: Db, id: string, d: { status: 'ASSIGNED' | 'REJECTED'; membershipId: string; reason?: string | undefined },
): Promise<void> {
  await db.query(
    `UPDATE task_assignment SET assignment_status = $2, approved_by_membership_id = $3, decision_reason = $4,
            row_version = row_version + 1, assigned_at = CASE WHEN $2 = 'ASSIGNED' THEN now() END
      WHERE assignment_id = $1`,
    [id, d.status, d.membershipId, d.reason ?? null],
  );
}
