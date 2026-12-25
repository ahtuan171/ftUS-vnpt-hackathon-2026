import type { z } from 'zod';
import type { Task, TaskPatch } from '../../contracts/bidexpand.ts';
import type { Db } from '../../db/pool.ts';
import { TASK_TEMPLATES } from './templates.ts';

export type TaskRow = z.output<typeof Task>;

/** Sinh việc theo mẫu; gói đã có việc thì giữ nguyên. Gọi khi đang khóa bid_case. */
export async function createTasks(
  db: Db,
  input: { tenantId: string; bidCaseId: string; dueAt: string | null },
): Promise<void> {
  const existing = await db.query('SELECT 1 FROM task_bid_case WHERE bid_case_id = $1 LIMIT 1', [input.bidCaseId]);
  if (existing.rowCount) return;
  for (const [i, t] of TASK_TEMPLATES.entries()) {
    const { rows } = await db.query<{ task_id: string }>(
      `INSERT INTO task (tenant_id, task_kind, task_type, task_name, estimated_prep_hours, estimated_review_hours, due_at, sort_order)
       VALUES ($1, 'UNIQUE', $2, $3, $4, $5, $6, $7) RETURNING task_id`,
      [input.tenantId, t.task_type, t.task_name, t.prep_hours, t.review_hours, input.dueAt, i],
    );
    const taskId = rows[0]!.task_id;
    await db.query('INSERT INTO unique_task (task_id, tenant_id) VALUES ($1, $2)', [taskId, input.tenantId]);
    await db.query(
      `INSERT INTO task_bid_case (task_id, bid_case_id, tenant_id, applicability_status) VALUES ($1, $2, $3, 'UNIQUE')`,
      [taskId, input.bidCaseId, input.tenantId],
    );
    const skill = await db.query(
      'INSERT INTO task_skill (task_id, tenant_id, skill_id) SELECT $1, $2, skill_id FROM skill WHERE skill_code = $3',
      [taskId, input.tenantId, t.skill],
    );
    if (!skill.rowCount) throw new Error(`Chưa có kỹ năng ${t.skill} trong database`);
  }
  await syncTasks(db, input.tenantId, [input.bidCaseId]);
}

/**
 * Hạn và yêu cầu của việc theo đúng gói, sau khi người dùng sửa gói. Chỉ thêm yêu cầu, không gỡ:
 * nhóm dùng chung đã duyệt cần thấy yêu cầu vừa bị sửa để xét lại.
 */
export async function syncTasks(db: Db, tenantId: string, bidCaseIds: string[]): Promise<void> {
  const own = `FROM task t JOIN task_bid_case b USING (task_id) JOIN bid_case c USING (bid_case_id)
     JOIN LATERAL (SELECT notice_version_id, submission_deadline_at FROM notice_version WHERE tender_id = c.tender_id
                    ORDER BY version_no DESC LIMIT 1) n ON true`;
  const mine = `t.tenant_id = $1 AND t.task_kind = 'UNIQUE' AND b.bid_case_id = ANY($2)`;
  await db.query(
    `UPDATE task SET due_at = s.due FROM (SELECT t.task_id, n.submission_deadline_at AS due ${own} WHERE ${mine}) s
      WHERE task.task_id = s.task_id AND task.due_at IS DISTINCT FROM s.due`,
    [tenantId, bidCaseIds],
  );
  const pairs = TASK_TEMPLATES.flatMap((t) => t.attributes.map((attribute) => [t.task_type, attribute] as const));
  await db.query(
    `INSERT INTO task_requirement (task_id, requirement_id, tenant_id)
     SELECT t.task_id, r.requirement_id, t.tenant_id ${own}
       JOIN requirement_for($1) r USING (notice_version_id)
       JOIN unnest($3::text[], $4::text[]) p(task_type, attribute)
         ON p.task_type = t.task_type AND p.attribute = r.constraint ->> 'attribute'
      WHERE ${mine} AND r.verification_status NOT IN ('REJECTED', 'SUPERSEDED')
     ON CONFLICT DO NOTHING`,
    [tenantId, bidCaseIds, pairs.map((p) => p[0]), pairs.map((p) => p[1])],
  );
}

/** Việc riêng của các gói, hoặc một việc theo mã. */
export async function findTasks(
  db: Db, tenantId: string, filter: { bidCaseId: string } | { taskId: string },
): Promise<TaskRow[]> {
  const byCase = 'bidCaseId' in filter;
  const { rows } = await db.query<TaskRow>(
    `SELECT t.task_id, t.task_name, t.task_type, t.task_kind,
            (SELECT array_agg(s.skill_code ORDER BY s.skill_code) FROM task_skill ts JOIN skill s USING (skill_id)
              WHERE ts.task_id = t.task_id) AS skill_codes,
            t.estimated_prep_hours, t.estimated_review_hours, t.due_at, u.parent_shared_task_id AS shared_task_id
       FROM task t LEFT JOIN unique_task u USING (task_id)
      WHERE t.tenant_id = $1
        AND ${byCase ? `t.task_kind = 'UNIQUE' AND EXISTS (SELECT 1 FROM task_bid_case b WHERE b.task_id = t.task_id AND b.bid_case_id = $2)` : 't.task_id = $2'}
      ORDER BY t.sort_order`,
    [tenantId, byCase ? filter.bidCaseId : filter.taskId],
  );
  return rows;
}

export async function updateTask(db: Db, tenantId: string, taskId: string, patch: z.output<typeof TaskPatch>): Promise<void> {
  await db.query(
    `UPDATE task SET estimated_prep_hours = coalesce($3, estimated_prep_hours),
                     estimated_review_hours = coalesce($4, estimated_review_hours)
      WHERE tenant_id = $1 AND task_id = $2`,
    [tenantId, taskId, patch.estimated_prep_hours ?? null, patch.estimated_review_hours ?? null],
  );
}
