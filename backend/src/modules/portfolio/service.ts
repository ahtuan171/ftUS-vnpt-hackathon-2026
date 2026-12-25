import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { z } from 'zod';
import type { OptimizeBody } from '../../contracts/bidscale.ts';
import { type Db, withTransaction } from '../../db/pool.ts';
import { AppError, notFound } from '../../lib/errors.ts';
import { toHours, toMinutes } from '../../lib/hours.ts';
import { sha256 } from '../../lib/stable-id.ts';
import type { WorkerClient } from '../../worker/client.ts';
import type { ExcludedBidCase__Output } from '../../worker/generated/bidscale/aiworker/v1/ExcludedBidCase.ts';
import { requireDecided } from '../assessment/service.ts';
import { findEmployees } from '../employee/repo.ts';
import { findNotice } from '../tender/repo.ts';
import * as repo from './repo.ts';
import { buildWindows, type PlanInput, verifySolution } from './rules.ts';

const SOLVER_SECONDS = 8;

type Options = Pick<z.output<typeof OptimizeBody>, 'bid_case_ids' | 'use_sharing' | 'hour_overrides'>;

/** Đọc mọi dữ liệu solver cần. Cùng dữ liệu luôn ra cùng `hash`, dùng để biết danh mục đã cũ chưa. */
async function buildInput(db: Db, tenantId: string, options: Options) {
  const ids = [...new Set(options.bid_case_ids)].sort();
  const cases = await requireDecided(db, tenantId, ids);
  const bid_cases = [];
  for (const c of cases) {
    const notice = await findNotice(db, tenantId, c.tender_id);
    // Đã đánh giá thì chắc chắn có hạn nộp.
    bid_cases.push({
      bid_case_id: c.bid_case_id,
      deadline: notice!.submission_deadline_at!,
      priority: c.priority,
      mandatory: c.is_mandatory,
    });
  }

  const staff = (await findEmployees(db, tenantId)).filter((e) => e.active);
  const overrides = new Map(options.hour_overrides.map((o) => [o.employee_id, toMinutes(o.available_hours)]));
  for (const id of overrides.keys()) {
    if (!staff.some((e) => e.employee_id === id && e.availability.length)) {
      const issue = { path: 'hour_overrides', message: `Không có nhân sự ${id} hoặc người này chưa có khoảng thời gian` };
      throw new AppError(422, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', [issue]);
    }
  }
  const deadlines = bid_cases.map((c) => c.deadline);
  const employees = staff.map((e) => ({
    employee_id: e.employee_id,
    skills: e.skills.map((s) => ({ skill_code: s.skill_code, proficiency: s.proficiency_level })),
    windows: buildWindows(
      e.employee_id,
      e.availability.map((a) => ({ start: a.bucket_start, end: a.bucket_end, free_minutes: toMinutes(a.free_hours) })),
      deadlines,
      overrides.get(e.employee_id),
    ),
  }));

  const tasks = await repo.findSourceTasks(db, tenantId, ids, options.use_sharing);
  const input: PlanInput = {
    bid_cases,
    employees,
    tasks: tasks.map(({ task_id, work_minutes, skills, uses }) => ({ task_id, work_minutes, skills, uses })),
  };
  return { input, tasks, hash: sha256(JSON.stringify(input)) };
}

/** Lý do loại viết từ số liệu; solver không nêu được kỹ năng thiếu thì dùng lời của solver. */
function explain(excluded: ExcludedBidCase__Output | undefined) {
  const shortages = (excluded?.shortages ?? []).map((s) => ({
    skill_code: s.skill_code, need_hours: toHours(s.need_minutes), have_hours: toHours(s.have_minutes),
  }));
  const [worst] = excluded?.shortages ?? [];
  const n = (minutes: number) => toHours(minutes).toLocaleString('vi-VN');
  const reason = worst
    ? `Thiếu ${n(worst.need_minutes - worst.have_minutes)} giờ kỹ năng ${worst.skill_code} (cần ${n(worst.need_minutes)}, có ${n(worst.have_minutes)})`
    : excluded?.reason || 'Solver không chọn gói này';
  return { reason, shortages };
}

export async function optimize(pool: Pool, worker: WorkerClient, tenantId: string, options: Options) {
  const { input, tasks, hash } = await buildInput(pool, tenantId, options);
  const solution = await worker.optimizePortfolio({
    meta: { request_id: randomUUID(), tenant_id: tenantId },
    ...input,
    time_limit_seconds: SOLVER_SECONDS,
  });
  const errors = verifySolution(input, solution);
  if (errors.length) {
    throw new AppError(503, 'WORKER_INVALID_RESULT', 'Nghiệm của solver không hợp lệ nên không được lưu', { errors });
  }

  const selected = new Set(solution.selected_bid_case_ids);
  return withTransaction(pool, async (db) => {
    const id = await repo.insertVersion(db, {
      tenantId,
      solverStatus: solution.status.replace('SOLVER_STATUS_', '') as repo.NewVersion['solverStatus'],
      solveMs: solution.solve_ms,
      useSharing: options.use_sharing,
      isTrial: options.hour_overrides.length > 0,
      baselineMinutes: await repo.baselineMinutes(db, tenantId, [...selected]),
      totalMinutes: solution.total_minutes,
      inputHash: hash,
      bidCases: input.bid_cases.map((c) => ({
        bid_case_id: c.bid_case_id,
        priority: c.priority,
        ...(selected.has(c.bid_case_id)
          ? { selected: true, reason: null, shortages: [] }
          : { selected: false, ...explain(solution.excluded.find((e) => e.bid_case_id === c.bid_case_id)) }),
      })),
      tasks,
      employees: input.employees,
      assignments: solution.assignments,
    });
    return (await repo.findVersion(db, tenantId, id))!;
  });
}

export async function getVersion(db: Db, tenantId: string, id: string) {
  const version = await repo.findVersion(db, tenantId, id);
  if (!version) throw notFound('Không tìm thấy phiên bản danh mục');
  return version;
}
