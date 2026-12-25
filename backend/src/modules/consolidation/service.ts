import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { z } from 'zod';
import type { ReviewDecision } from '../../contracts/common.ts';
import { type Db, withTransaction } from '../../db/pool.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { toMinutes } from '../../lib/hours.ts';
import type { WorkerClient } from '../../worker/client.ts';
import { toWorkerRequirement } from '../../worker/mapping.ts';
import { requireDecided } from '../assessment/service.ts';
import type { DemoUser } from '../auth/repo.ts';
import { findRequirements } from '../tender/repo.ts';
import * as repo from './repo.ts';
import { classify } from './rules.ts';

const MIN_SIMILARITY = 0.75;

/** Xét mức dùng chung của một nhóm yêu cầu cùng loại việc, theo dữ liệu hiện tại. */
function evaluateGroup(members: repo.TaskRequirement[], requirements: Map<string, repo.RequirementRow>) {
  const byCase = Map.groupBy(members, (m) => m.bid_case_id);
  return classify(
    [...byCase].map(([bid_case_id, items]) => ({
      bid_case_id,
      prep_minutes: toMinutes(items[0]!.prep_hours),
      extra_minutes: toMinutes(items[0]!.review_hours),
      constraints: items.map((i) => requirements.get(i.requirement_id)!.constraint),
      evidence_expired: items.some((i) => i.evidence_expired),
    })),
  );
}

async function requirementMap(db: Db, tenantId: string, ids: string[]) {
  const rows = await findRequirements(db, tenantId, { requirementIds: ids });
  return new Map(rows.map((r) => [r.requirement_id, r]));
}

const keyOf = (r: { bid_case_id: string; requirement_id: string }) => `${r.bid_case_id} ${r.requirement_id}`;

export async function analyze(pool: Pool, worker: WorkerClient, tenantId: string, ids: string[]) {
  const bidCaseIds = [...new Set(ids)];
  await requireDecided(pool, tenantId, bidCaseIds);
  const before = (await repo.findTaskRequirements(pool, tenantId, bidCaseIds)).filter((r) => !r.linked);
  const requirements = await requirementMap(pool, tenantId, before.map((r) => r.requirement_id));

  // Gọi worker trước khi mở transaction để không giữ khóa trong lúc chờ.
  const { clusters } = await worker.clusterRequirements({
    meta: { request_id: randomUUID(), tenant_id: tenantId },
    items: before.map((r) => ({
      item_id: keyOf(r),
      bid_case_id: r.bid_case_id,
      requirement: toWorkerRequirement(requirements.get(r.requirement_id)!),
    })),
    min_similarity: MIN_SIMILARITY,
  });

  return withTransaction(pool, async (db) => {
    // Mỗi công ty chỉ phân tích một lượt tại một thời điểm.
    await db.query('SELECT 1 FROM organization WHERE tenant_id = $1 FOR UPDATE', [tenantId]);
    const current = (await repo.findTaskRequirements(db, tenantId, bidCaseIds)).filter((r) => !r.linked);
    const items = new Map(current.map((r) => [keyOf(r), r]));
    await repo.deleteProposed(db, tenantId);

    // Nhiều nhóm yêu cầu (RAM, SSD) có thể cùng thuộc một việc (khảo sát cấu hình) nên gộp theo loại việc.
    const groups = new Map<string, Map<string, repo.NewCluster['members'][number]>>();
    for (const cluster of clusters) {
      const known = cluster.members.flatMap((m) => {
        const requirement = items.get(m.item_id);
        const valid = requirement && m.similarity >= 0 && m.similarity <= 1;
        return valid ? [{ requirement, similarity: m.similarity }] : [];
      });
      for (const [type, members] of Map.groupBy(known, (m) => m.requirement.task_type)) {
        if (new Set(members.map((m) => m.requirement.bid_case_id)).size < 2) continue;
        const group = groups.get(type) ?? new Map();
        for (const m of members) group.set(keyOf(m.requirement), m);
        groups.set(type, group);
      }
    }
    for (const [taskType, group] of groups) {
      const members = [...group.values()];
      const label = members[0]!.requirement.task_name;
      const clusterId = await repo.insertCluster(db, tenantId, { taskType, label, members });
      await repo.saveLevels(db, clusterId, evaluateGroup(members.map((m) => m.requirement), requirements));
    }
    return listOpen(db, tenantId);
  });
}

/** Nhóm chờ duyệt và đã duyệt; nhóm bị từ chối chỉ để lưu vết. */
export async function listOpen(db: Db, tenantId: string) {
  return (await repo.findClusters(db, tenantId)).filter((c) => c.review_status !== 'REJECTED');
}

export function decide(pool: Pool, user: DemoUser, id: string, body: z.output<typeof ReviewDecision>) {
  return withTransaction(pool, async (db) => {
    const cluster = await repo.lockCluster(db, user.tenant_id, id);
    if (!cluster) throw notFound('Không tìm thấy nhóm việc');
    if (cluster.review_status !== 'PROPOSED') throw conflict('ALREADY_DECIDED', 'Nhóm đã được quyết định');
    if (body.decision === 'APPROVED' && cluster.reuse_level === 'UNIQUE') {
      throw conflict('NOT_REUSABLE', `Phải làm riêng: ${cluster.reason}`);
    }
    await repo.setClusterStatus(db, id, body.decision, { membershipId: user.membership_id, reason: body.reason });
    return (await repo.findClusters(db, user.tenant_id, id))[0]!;
  });
}

/**
 * Xét lại nhóm của các gói vừa đổi dữ liệu. Nhóm đã duyệt mà có gói không còn dùng chung được
 * thì quay về chờ duyệt, và không còn được tính là tiết kiệm.
 */
export async function revalidate(db: Db, tenantId: string, bidCaseIds: string[]): Promise<void> {
  for (const cluster of await repo.findOpenClusters(db, tenantId, bidCaseIds)) {
    const keys = new Set(cluster.members.map(keyOf));
    const cases = [...new Set(cluster.members.map((m) => m.bid_case_id))];
    const members = (await repo.findTaskRequirements(db, tenantId, cases)).filter((r) => keys.has(keyOf(r)));
    const requirements = await requirementMap(db, tenantId, members.map((r) => r.requirement_id));
    const result = evaluateGroup(members, requirements);

    if (cluster.review_status === 'APPROVED') {
      const [saved] = await repo.findClusters(db, tenantId, cluster.cluster_id);
      const inUse = saved!.members.filter((m) => m.reuse_level !== 'UNIQUE').map((m) => m.bid_case_id);
      const broken = result.members.some((m) => m.level === 'UNIQUE' && inUse.includes(m.bid_case_id));
      if (!broken) continue;
      await repo.setClusterStatus(db, cluster.cluster_id, 'PROPOSED', null);
    }
    await repo.saveLevels(db, cluster.cluster_id, result);
  }
}
