import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { z } from 'zod';
import type { AssignmentDecisionBody, OptimizeBody, ReassignBody } from '../../contracts/bidscale.ts';
import type { ReviewDecision } from '../../contracts/common.ts';
import { type Db, withTransaction } from '../../db/pool.ts';
import { AppError, conflict, notFound } from '../../lib/errors.ts';
import { toHours, toMinutes } from '../../lib/hours.ts';
import { sha256 } from '../../lib/stable-id.ts';
import type { WorkerClient } from '../../worker/client.ts';
import type { ExcludedBidCase__Output } from '../../worker/generated/bidscale/aiworker/v1/ExcludedBidCase.ts';
import { insertDecision } from '../assessment/repo.ts';
import { requireDecided } from '../assessment/service.ts';
import type { DemoUser } from '../auth/repo.ts';
import { type EmployeeRow, findEmployees } from '../employee/repo.ts';
import { findNotice } from '../tender/repo.ts';
import * as repo from './repo.ts';
import { buildWindows, findOverload, type PlanInput, verifySolution } from './rules.ts';

const SOLVER_SECONDS = 8;

const versionMissing = () => notFound('Không tìm thấy phiên bản danh mục');

type Options = Pick<z.output<typeof OptimizeBody>, 'bid_case_ids' | 'use_sharing' | 'hour_overrides'>;

/** Giờ trống hiện tại của nhân sự, cắt tại các hạn nộp. */
const windowsOf = (e: EmployeeRow, deadlines: string[], total?: number) =>
  buildWindows(
    e.employee_id,
    e.availability.map((a) => ({ start: a.bucket_start, end: a.bucket_end, free_minutes: toMinutes(a.free_hours) })),
    deadlines,
    total,
  );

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
    windows: windowsOf(e, deadlines, overrides.get(e.employee_id)),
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
  if (!version) throw versionMissing();
  return version;
}

/** Đầu vào hiện tại có còn giống lúc tối ưu không; gói không còn được duyệt cũng tính là đã đổi. */
async function isStale(db: Db, tenantId: string, state: repo.VersionState): Promise<boolean> {
  const options = { bid_case_ids: state.bid_case_ids, use_sharing: state.use_sharing, hour_overrides: [] };
  try {
    return (await buildInput(db, tenantId, options)).hash !== state.input_snapshot_hash;
  } catch (err) {
    if (err instanceof AppError) return true;
    throw err;
  }
}

export function decideVersion(pool: Pool, user: DemoUser, id: string, body: z.output<typeof ReviewDecision>) {
  return withTransaction(pool, async (db) => {
    const portfolioId = await repo.lockPortfolio(db, user.tenant_id);
    const state = await repo.findVersionState(db, user.tenant_id, id);
    if (!state) throw versionMissing();
    if (state.approval_status !== 'PROPOSED') throw conflict('ALREADY_DECIDED', 'Danh mục đã được quyết định');

    if (body.decision === 'REJECTED') {
      await repo.rejectVersion(db, id);
    } else {
      if (state.is_trial) throw conflict('TRIAL_PORTFOLIO', 'Danh mục chạy với giờ thử nghiệm, không duyệt được');
      const { selected } = (await repo.findVersion(db, user.tenant_id, id))!;
      if (!selected.length) throw conflict('NO_SOLUTION', 'Danh mục không có gói nào được chọn');
      if (await isStale(db, user.tenant_id, state)) {
        throw conflict('STALE_INPUT', 'Dữ liệu đã đổi sau khi tối ưu, cần chạy lại');
      }
      await repo.activateVersion(db, user.tenant_id, portfolioId, id);
    }
    await insertDecision(db, {
      tenantId: user.tenant_id, membershipId: user.membership_id, target: { portfolio_version_id: id }, ...body,
    });
    return (await repo.findVersion(db, user.tenant_id, id))!;
  });
}

async function lockUnchanged(db: Db, tenantId: string, id: string, rowVersion: number) {
  const current = await repo.lockAssignment(db, tenantId, id);
  if (!current) throw notFound('Không tìm thấy phân công');
  if (current.row_version !== rowVersion) {
    throw conflict('VERSION_CONFLICT', 'Người khác vừa sửa phân công này, cần tải lại', { row_version: current.row_version });
  }
  return current;
}

export function decideAssignment(pool: Pool, user: DemoUser, id: string, body: z.output<typeof AssignmentDecisionBody>) {
  return withTransaction(pool, async (db) => {
    const current = await lockUnchanged(db, user.tenant_id, id, body.row_version);
    if (current.assignment_status !== 'PROPOSED') throw conflict('ALREADY_DECIDED', 'Phân công đã được quyết định');
    await repo.decideAssignment(db, id, {
      status: body.decision === 'APPROVED' ? 'ASSIGNED' : 'REJECTED',
      membershipId: user.membership_id,
      reason: body.reason,
    });
    return repo.findAssignment(db, id);
  });
}

export function reassign(pool: Pool, user: DemoUser, id: string, body: z.output<typeof ReassignBody>) {
  return withTransaction(pool, async (db) => {
    // Khóa cả danh mục: hai lần đổi người cùng lúc phải thấy giờ của nhau.
    await repo.lockPortfolio(db, user.tenant_id);
    const current = await lockUnchanged(db, user.tenant_id, id, body.row_version);
    const part = await repo.findOpenPart(db, id);
    if (!part || current.assignment_status === 'RELEASED') {
      throw conflict('ASSIGNMENT_RELEASED', 'Phân công đã thu hồi hoặc đã chuyển cho người khác');
    }
    const [employee] = await findEmployees(db, user.tenant_id, body.employee_id);
    if (!employee?.active) throw notFound('Không tìm thấy nhân sự đang làm việc');
    if (current.assignment_status !== 'REJECTED' && current.employee_id === body.employee_id) {
      throw conflict('SAME_EMPLOYEE', 'Người này đang phụ trách rồi');
    }

    // Xét theo giờ trống hiện tại: người này có thể đã bận thêm sau khi lập danh mục.
    const deadlines = await repo.findDeadlines(db, part.portfolio_version_id);
    const workOf = (p: { minutes: number; bid_case_ids: string[] }) => ({
      minutes: p.minutes, deadline: p.bid_case_ids.map((c) => deadlines.get(c)!).sort()[0]!,
    });
    const parts = await repo.findParts(db, { versionId: part.portfolio_version_id });
    const added = workOf(parts.find((p) => p.assignment_id === id)!);
    const others = parts.filter((p) => p.employee_id === body.employee_id && p.assignment_id !== id && p.status !== 'REJECTED');
    const overload = findOverload(windowsOf(employee, [...deadlines.values()]), [...others.map(workOf), added], added.deadline);
    const missing = await repo.missingSkills(db, part.task_id, body.employee_id);
    const h = (minutes: number) => toHours(minutes).toLocaleString('vi-VN');
    const warnings = [
      ...(overload
        ? [{ code: 'OVER_CAPACITY', message: `${employee.employee_code} phải làm ${h(overload.need)} giờ trước hạn nộp, chỉ có ${h(overload.have)}` }]
        : []),
      ...(missing.length ? [{ code: 'MISSING_SKILL', message: `${employee.employee_code} thiếu kỹ năng ${missing.join(', ')}` }] : []),
    ];
    if (warnings.length && !body.accept_warnings) {
      throw conflict('ASSIGNMENT_WARNINGS', warnings.map((w) => w.message).join('; '), { warnings });
    }
    const newId = await repo.replaceAssignment(db, id, {
      employeeId: body.employee_id, membershipId: user.membership_id, reason: body.reason,
    });
    return repo.findAssignment(db, newId);
  });
}
