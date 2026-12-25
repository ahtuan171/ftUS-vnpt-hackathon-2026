import type { z } from 'zod';
import type { Requirement } from '../../contracts/bidexpand.ts';
import type { Cluster, WorkloadSummary } from '../../contracts/bidscale.ts';
import type { Db } from '../../db/pool.ts';
import { sum, toHours, toMinutes } from '../../lib/hours.ts';
import { type MemberLevel, type ReuseLevel, sharedMinutes } from './rules.ts';

export type ClusterRow = z.output<typeof Cluster>;

/** Một yêu cầu của gói và việc riêng phục vụ yêu cầu đó. */
export interface TaskRequirement {
  bid_case_id: string;
  requirement_id: string;
  task_id: string;
  task_type: string;
  task_name: string;
  prep_hours: number;
  review_hours: number;
  /** Đã gộp vào một việc dùng chung được duyệt. */
  linked: boolean;
  evidence_expired: boolean;
}

/** Hết hạn lấy từ kết luận của Rule Engine trong lượt đánh giá hiện hành, không xét lại ở đây. */
export async function findTaskRequirements(db: Db, tenantId: string, bidCaseIds: string[]): Promise<TaskRequirement[]> {
  const { rows } = await db.query<TaskRequirement>(
    `SELECT b.bid_case_id, tr.requirement_id, t.task_id, t.task_type, t.task_name,
            t.estimated_prep_hours AS prep_hours, t.estimated_review_hours AS review_hours,
            u.parent_shared_task_id IS NOT NULL AS linked,
            coalesce(i.qualification_status = 'NOT_MET' AND g.gap_type = 'EVIDENCE', false) AS evidence_expired
       FROM task_bid_case b
       JOIN task t USING (task_id)
       JOIN unique_task u USING (task_id)
       JOIN task_requirement tr USING (task_id)
       LEFT JOIN assessment_run a ON a.bid_case_id = b.bid_case_id AND a.is_current
       LEFT JOIN requirement_assessment i ON i.assessment_run_id = a.assessment_run_id AND i.requirement_id = tr.requirement_id
       LEFT JOIN capability_gap g USING (assessment_item_id)
      WHERE b.tenant_id = $1 AND b.bid_case_id = ANY($2)
      ORDER BY t.sort_order, b.bid_case_id, tr.requirement_id`,
    [tenantId, bidCaseIds],
  );
  return rows;
}

/**
 * Bỏ các nhóm đang chờ của công ty để phân tích lại; nhóm đã duyệt hoặc từ chối được giữ.
 * Nhóm từng nằm trong một danh mục thì không xóa được, chỉ đóng lại để danh mục cũ còn xem được.
 */
export async function deleteProposed(db: Db, tenantId: string): Promise<void> {
  const used = await db.query<{ source_cluster_id: string }>(
    `SELECT source_cluster_id FROM shared_task s
      WHERE tenant_id = $1 AND approval_status = 'PROPOSED' AND EXISTS (SELECT 1 FROM portfolio_task p WHERE p.task_id = s.task_id)`,
    [tenantId],
  );
  for (const c of used.rows) await setClusterStatus(db, c.source_cluster_id, 'REJECTED', null);

  const { rows } = await db.query<{ task_id: string; source_cluster_id: string }>(
    `SELECT task_id, source_cluster_id FROM shared_task WHERE tenant_id = $1 AND approval_status = 'PROPOSED'`,
    [tenantId],
  );
  await db.query('DELETE FROM task WHERE task_id = ANY($1)', [rows.map((r) => r.task_id)]);
  await db.query('DELETE FROM requirement_cluster WHERE cluster_id = ANY($1)', [rows.map((r) => r.source_cluster_id)]);
}

export interface NewCluster {
  taskType: string;
  label: string;
  members: { requirement: TaskRequirement; similarity: number }[];
}

/** Tạo nhóm và việc dùng chung ở trạng thái chờ duyệt; mức dùng chung ghi sau bằng saveLevels. */
export async function insertCluster(db: Db, tenantId: string, cluster: NewCluster): Promise<string> {
  const { rows } = await db.query<{ cluster_id: string }>(
    `INSERT INTO requirement_cluster (tenant_id, cluster_label, reuse_level, reason) VALUES ($1, $2, 'UNIQUE', '') RETURNING cluster_id`,
    [tenantId, cluster.label],
  );
  const clusterId = rows[0]!.cluster_id;
  for (const { requirement: r, similarity } of cluster.members) {
    await db.query(
      `INSERT INTO cluster_member (cluster_id, bid_case_id, requirement_id, tenant_id, similarity_score) VALUES ($1, $2, $3, $4, $5)`,
      [clusterId, r.bid_case_id, r.requirement_id, tenantId, similarity],
    );
  }

  const tasks = [...new Map(cluster.members.map((m) => [m.requirement.task_id, m.requirement])).values()];
  const taskIds = tasks.map((t) => t.task_id);
  const task = await db.query<{ task_id: string }>(
    `INSERT INTO task (tenant_id, task_kind, task_type, task_name, estimated_prep_hours, due_at, sort_order)
     SELECT $1, 'SHARED', $2, $3, max(estimated_prep_hours), min(due_at), min(sort_order) FROM task WHERE task_id = ANY($4)
     RETURNING task_id`,
    [tenantId, cluster.taskType, cluster.label, taskIds],
  );
  const sharedId = task.rows[0]!.task_id;
  await db.query('INSERT INTO shared_task (task_id, tenant_id, source_cluster_id) VALUES ($1, $2, $3)', [sharedId, tenantId, clusterId]);
  await db.query(
    `INSERT INTO task_skill (task_id, tenant_id, skill_id, min_proficiency)
     SELECT $1, $2, skill_id, max(min_proficiency) FROM task_skill WHERE task_id = ANY($3) GROUP BY skill_id`,
    [sharedId, tenantId, taskIds],
  );
  for (const t of tasks) {
    await db.query(
      `INSERT INTO task_bid_case (task_id, bid_case_id, tenant_id, applicability_status, est_review_hours) VALUES ($1, $2, $3, 'UNIQUE', $4)`,
      [sharedId, t.bid_case_id, tenantId, t.review_hours],
    );
  }
  return clusterId;
}

export async function saveLevels(
  db: Db, clusterId: string, result: { level: ReuseLevel; reason: string; members: MemberLevel[] },
): Promise<void> {
  await db.query('UPDATE requirement_cluster SET reuse_level = $2, reason = $3 WHERE cluster_id = $1', [
    clusterId, result.level, result.reason,
  ]);
  for (const m of result.members) {
    await db.query(
      `UPDATE task_bid_case b SET applicability_status = $3, applicability_reason = $4
         FROM shared_task s WHERE s.task_id = b.task_id AND s.source_cluster_id = $1 AND b.bid_case_id = $2`,
      [clusterId, m.bid_case_id, m.level, m.reason],
    );
  }
}

/**
 * Đổi trạng thái nhóm và việc dùng chung cùng lúc. Chỉ khi APPROVED thì việc riêng của các gói
 * dùng chung được mới trỏ về việc dùng chung.
 */
export async function setClusterStatus(
  db: Db, clusterId: string, status: ClusterRow['review_status'],
  by: { membershipId: string; reason?: string | undefined } | null,
): Promise<void> {
  await db.query(
    `UPDATE requirement_cluster SET review_status = $2, decided_by_membership_id = $3, decision_reason = $4,
            decided_at = CASE WHEN $3::uuid IS NULL THEN NULL ELSE now() END WHERE cluster_id = $1`,
    [clusterId, status, by?.membershipId ?? null, by?.reason ?? null],
  );
  const { rows } = await db.query<{ task_id: string }>(
    'UPDATE shared_task SET approval_status = $2 WHERE source_cluster_id = $1 RETURNING task_id', [clusterId, status],
  );
  const sharedId = rows[0]!.task_id;
  if (status !== 'APPROVED') {
    await db.query('UPDATE unique_task SET parent_shared_task_id = NULL WHERE parent_shared_task_id = $1', [sharedId]);
    return;
  }
  await db.query(
    `UPDATE unique_task u SET parent_shared_task_id = $1
       FROM task t JOIN task_bid_case own USING (task_id)
       JOIN task_bid_case s ON s.bid_case_id = own.bid_case_id AND s.task_id = $1 AND s.applicability_status <> 'UNIQUE'
      WHERE u.task_id = t.task_id AND t.task_type = (SELECT task_type FROM task WHERE task_id = $1)`,
    [sharedId],
  );
}

/** Yêu cầu trong từng nhóm, để xét lại mức dùng chung khi dữ liệu đổi. */
export async function findOpenClusters(db: Db, tenantId: string, bidCaseIds: string[]) {
  const { rows } = await db.query<{
    cluster_id: string;
    review_status: ClusterRow['review_status'];
    members: { bid_case_id: string; requirement_id: string }[];
  }>(
    `SELECT c.cluster_id, c.review_status,
            (SELECT jsonb_agg(jsonb_build_object('bid_case_id', bid_case_id, 'requirement_id', requirement_id))
               FROM cluster_member WHERE cluster_id = c.cluster_id) AS members
       FROM requirement_cluster c
      WHERE c.tenant_id = $1 AND c.review_status <> 'REJECTED'
        AND EXISTS (SELECT 1 FROM cluster_member m WHERE m.cluster_id = c.cluster_id AND m.bid_case_id = ANY($2))
      ORDER BY c.cluster_id FOR UPDATE OF c`,
    [tenantId, bidCaseIds],
  );
  return rows;
}

export async function lockCluster(db: Db, tenantId: string, id: string) {
  await db.query('SELECT 1 FROM requirement_cluster WHERE cluster_id = $2 AND tenant_id = $1 FOR UPDATE', [tenantId, id]);
  return (await findClusters(db, tenantId, id))[0] ?? null;
}

export async function findClusters(db: Db, tenantId: string, id?: string): Promise<ClusterRow[]> {
  const { rows } = await db.query(
    `SELECT c.cluster_id, c.cluster_label AS label, c.review_status, c.reuse_level, c.reason,
            s.task_id AS shared_task_id, t.estimated_prep_hours AS prep_hours,
            (SELECT jsonb_agg(jsonb_build_object(
                      'bid_case_id', b.bid_case_id, 'tender_title', n.title_raw, 'task_id', own.task_id,
                      'requirement_text', (SELECT string_agg(r.requirement_text, '; ' ORDER BY r.requirement_text)
                                             FROM cluster_member m JOIN requirement_for($1) r USING (requirement_id)
                                            WHERE m.cluster_id = c.cluster_id AND m.bid_case_id = b.bid_case_id),
                      'reuse_level', b.applicability_status, 'reason', b.applicability_reason,
                      'adaptation_hours', b.est_adaptation_hours, 'review_hours', b.est_review_hours,
                      'own_hours', own.estimated_prep_hours) ORDER BY n.notice_number_raw, b.bid_case_id)
               FROM task_bid_case b
               JOIN bid_case bc USING (bid_case_id)
               JOIN LATERAL (SELECT title_raw, notice_number_raw FROM notice_version WHERE tender_id = bc.tender_id
                              ORDER BY version_no DESC LIMIT 1) n ON true
               JOIN LATERAL (SELECT x.task_id, x.estimated_prep_hours FROM task x JOIN task_bid_case y USING (task_id)
                              WHERE y.bid_case_id = b.bid_case_id AND x.task_type = t.task_type AND x.task_kind = 'UNIQUE') own ON true
              WHERE b.task_id = s.task_id) AS members
       FROM requirement_cluster c
       JOIN shared_task s ON s.source_cluster_id = c.cluster_id
       JOIN task t ON t.task_id = s.task_id
      WHERE c.tenant_id = $1 AND ($2::uuid IS NULL OR c.cluster_id = $2)
      ORDER BY t.sort_order, c.created_at`,
    [tenantId, id ?? null],
  );
  return rows.map(({ members, ...cluster }) => {
    type Member = ClusterRow['members'][number] & { own_hours: number };
    const all = members as Member[];
    const shared = all.filter((m) => m.reuse_level !== 'UNIQUE');
    const own = (list: Member[]) => sum(list.map((m) => toMinutes(m.own_hours)));
    const extras = shared.map((m) => toMinutes(m.adaptation_hours) + toMinutes(m.review_hours));
    const baseline = own(all);
    const after = own(all.filter((m) => m.reuse_level === 'UNIQUE')) + sharedMinutes(toMinutes(cluster.prep_hours), extras);
    return {
      ...cluster,
      baseline_hours: toHours(baseline),
      shared_hours: toHours(after),
      saved_hours: toHours(Math.max(0, baseline - after)),
      members: all.map(({ own_hours: _, ...m }) => m),
    };
  });
}

/** Các gói đang theo đuổi, trừ gói đã quyết định No-bid. */
export async function workloadSummary(db: Db, tenantId: string): Promise<z.output<typeof WorkloadSummary>> {
  const { rows } = await db.query<{ prep: number; parent: string | null; bid_case_id: string }>(
    `SELECT t.estimated_prep_hours AS prep, u.parent_shared_task_id AS parent, b.bid_case_id
       FROM unique_task u JOIN task t USING (task_id) JOIN task_bid_case b USING (task_id)
       JOIN bid_case c USING (bid_case_id)
      WHERE t.tenant_id = $1 AND c.lifecycle_status <> 'DECLINED'`,
    [tenantId],
  );
  const shared = await db.query<{ task_id: string; prep: number; bid_case_id: string; review: number; adaptation: number }>(
    `SELECT t.task_id, t.estimated_prep_hours AS prep, b.bid_case_id, b.est_review_hours AS review, b.est_adaptation_hours AS adaptation
       FROM shared_task s JOIN task t USING (task_id) JOIN task_bid_case b USING (task_id) JOIN bid_case c USING (bid_case_id)
      WHERE s.tenant_id = $1 AND s.approval_status = 'APPROVED' AND b.applicability_status <> 'UNIQUE'
        AND c.lifecycle_status <> 'DECLINED'`,
    [tenantId],
  );
  const pending = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM requirement_cluster WHERE tenant_id = $1 AND review_status = 'PROPOSED' AND reuse_level <> 'UNIQUE'`,
    [tenantId],
  );

  const baseline = sum(rows.map((r) => toMinutes(r.prep)));
  const separate = sum(rows.filter((r) => !r.parent).map((r) => toMinutes(r.prep)));
  const byTask = Map.groupBy(shared.rows, (r) => r.task_id);
  const optimized = separate + sum([...byTask.values()].map((uses) =>
    sharedMinutes(toMinutes(uses[0]!.prep), uses.map((u) => toMinutes(u.review) + toMinutes(u.adaptation)))));
  return {
    baseline_hours: toHours(baseline),
    optimized_hours: toHours(optimized),
    saved_hours: toHours(Math.max(0, baseline - optimized)),
    saved_percent: baseline ? Math.round((Math.max(0, baseline - optimized) / baseline) * 1000) / 10 : 0,
    pending_cluster_count: pending.rows[0]!.n,
  };
}

export type RequirementRow = z.output<typeof Requirement>;
