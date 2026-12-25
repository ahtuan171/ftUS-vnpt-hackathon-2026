import { sum } from '../../lib/hours.ts';
import type { OptimizePortfolioResponse__Output } from '../../worker/generated/bidscale/aiworker/v1/OptimizePortfolioResponse.ts';

/** Dữ liệu gửi solver và phần kiểm tra lại nghiệm. Hàm thuần. */

export interface PlanBidCase {
  bid_case_id: string;
  deadline: string;
  priority: number;
  mandatory: boolean;
}
export interface PlanTask {
  task_id: string;
  work_minutes: number;
  skills: { skill_code: string; min_proficiency: number }[];
  uses: { bid_case_id: string; review_minutes: number }[];
}
export interface PlanWindow {
  window_id: string;
  start: string;
  end: string;
  available_minutes: number;
}
export interface PlanEmployee {
  employee_id: string;
  skills: { skill_code: string; proficiency: number }[];
  windows: PlanWindow[];
}
/** Khớp với OptimizePortfolioRequest trong proto, nhưng mọi trường đều bắt buộc. */
export interface PlanInput {
  bid_cases: PlanBidCase[];
  tasks: PlanTask[];
  employees: PlanEmployee[];
}

export interface Bucket {
  start: string;
  end: string;
  free_minutes: number;
}

/**
 * Cắt khoảng thời gian tại các hạn nộp, chia giờ trống theo độ dài từng đoạn.
 * `total` thay tổng giờ trống thật khi chạy thử nghiệm. Tổng số phút luôn được giữ đúng.
 */
export function buildWindows(employeeId: string, buckets: Bucket[], deadlines: string[], total?: number): PlanWindow[] {
  const cuts = [...new Set(deadlines.map((d) => Date.parse(d)))].sort((a, b) => a - b);
  const segments = buckets.flatMap((b) => {
    const [start, end] = [Date.parse(b.start), Date.parse(b.end)];
    const points = [start, ...cuts.filter((c) => c > start && c < end), end];
    return points.slice(1).map((to, i) => {
      const share = (to - points[i]!) / (end - start);
      return { start: points[i]!, end: to, weight: b.free_minutes * share, length: to - points[i]! };
    });
  });

  const target = total ?? sum(buckets.map((b) => b.free_minutes));
  const hasFree = segments.some((s) => s.weight > 0);
  const weightOf = (s: (typeof segments)[number]) => (hasFree ? s.weight : s.length);
  const all = sum(segments.map(weightOf));
  let seen = 0;
  let given = 0;
  return segments.map((s) => {
    // Làm tròn theo tổng dồn để không mất hay thừa phút.
    seen += weightOf(s);
    const minutes = Math.round((target * seen) / all) - given;
    given += minutes;
    const start = new Date(s.start).toISOString();
    return { window_id: `${employeeId}@${start}`, start, end: new Date(s.end).toISOString(), available_minutes: minutes };
  });
}

/**
 * Người này có làm kịp không, xét tại từng hạn từ `from` trở đi: việc phải xong trước hạn đó
 * so với giờ trống trước hạn đó. Trả hạn đầu tiên bị thiếu giờ, null nếu đủ.
 */
export function findOverload(windows: PlanWindow[], work: { minutes: number; deadline: string }[], from: string) {
  const due = [...new Set(work.map((w) => Date.parse(w.deadline)))].filter((d) => d >= Date.parse(from)).sort((a, b) => a - b);
  for (const deadline of due) {
    const need = sum(work.filter((w) => Date.parse(w.deadline) <= deadline).map((w) => w.minutes));
    const have = sum(windows.filter((w) => Date.parse(w.end) <= deadline).map((w) => w.available_minutes));
    if (need > have) return { need, have };
  }
  return null;
}

interface Part {
  task: PlanTask;
  review_bid_case_id: string;
  minutes: number;
  /** Hạn sớm nhất trong các gói được chọn đang dùng phần việc này. */
  deadline: number;
}

/** Các phần việc phải làm nếu chọn những gói này: việc dùng chung chỉ có một phần làm chính. */
export function requiredParts(input: PlanInput, selected: Set<string>): Part[] {
  const deadline = new Map(input.bid_cases.map((c) => [c.bid_case_id, Date.parse(c.deadline)]));
  return input.tasks.flatMap((task) => {
    const uses = task.uses.filter((u) => selected.has(u.bid_case_id));
    if (!uses.length) return [];
    const main: Part = {
      task,
      review_bid_case_id: '',
      minutes: task.work_minutes,
      deadline: Math.min(...uses.map((u) => deadline.get(u.bid_case_id)!)),
    };
    if (uses.length < 2) return [main];
    const reviews = uses
      .filter((u) => u.review_minutes > 0)
      .map((u) => ({
        task,
        review_bid_case_id: u.bid_case_id,
        minutes: u.review_minutes,
        deadline: deadline.get(u.bid_case_id)!,
      }));
    return [main, ...reviews];
  });
}

const partKey = (taskId: string, reviewId: string) => `${taskId} ${reviewId}`;

/** Trả danh sách lỗi; rỗng là nghiệm hợp lệ. Không tin kết quả của worker (NFR-41). */
export function verifySolution(input: PlanInput, res: OptimizePortfolioResponse__Output): string[] {
  const errors: string[] = [];
  const solved = res.status === 'SOLVER_STATUS_OPTIMAL' || res.status === 'SOLVER_STATUS_FEASIBLE';
  if (!solved) {
    if (res.status === 'SOLVER_STATUS_UNSPECIFIED') errors.push('Solver không trả trạng thái');
    if (res.status === 'SOLVER_STATUS_INFEASIBLE' && !input.bid_cases.some((c) => c.mandatory)) {
      errors.push('Báo không khả thi dù không có gói bắt buộc');
    }
    if (res.selected_bid_case_ids.length || res.assignments.length) errors.push('Không có nghiệm nhưng vẫn trả danh mục');
    return errors;
  }

  const known = new Set(input.bid_cases.map((c) => c.bid_case_id));
  const selected = new Set(res.selected_bid_case_ids);
  if (selected.size !== res.selected_bid_case_ids.length) errors.push('Gói được chọn bị lặp');
  for (const id of selected) if (!known.has(id)) errors.push(`Gói lạ: ${id}`);
  for (const c of input.bid_cases) {
    if (c.mandatory && !selected.has(c.bid_case_id)) errors.push(`Gói bắt buộc bị loại: ${c.bid_case_id}`);
  }

  const parts = requiredParts(input, selected);
  const pending = new Map(parts.map((p) => [partKey(p.task.task_id, p.review_bid_case_id), p]));
  const employees = new Map(input.employees.map((e) => [e.employee_id, e]));
  const used = new Map<string, number>();

  for (const a of res.assignments) {
    const key = partKey(a.task_id, a.review_bid_case_id);
    const part = pending.get(key);
    if (!part) {
      errors.push(`Phân công thừa hoặc lặp: ${key}`);
      continue;
    }
    pending.delete(key);
    const employee = employees.get(a.employee_id);
    if (!employee) {
      errors.push(`Nhân sự lạ: ${a.employee_id}`);
      continue;
    }
    const qualified = part.task.skills.every((need) =>
      employee.skills.some((s) => s.skill_code === need.skill_code && s.proficiency >= need.min_proficiency),
    );
    if (!qualified) errors.push(`Sai kỹ năng: ${a.employee_id} làm ${key}`);

    for (const w of a.windows) {
      const window = employee.windows.find((x) => x.window_id === w.window_id);
      if (!window) errors.push(`Khoảng thời gian không thuộc ${a.employee_id}: ${w.window_id}`);
      else if (w.minutes < 0) errors.push(`Số phút âm: ${key}`);
      else if (w.minutes > 0 && Date.parse(window.end) > part.deadline) errors.push(`Làm sau hạn nộp: ${key}`);
      used.set(w.window_id, (used.get(w.window_id) ?? 0) + w.minutes);
    }
    if (sum(a.windows.map((w) => w.minutes)) !== part.minutes) errors.push(`Sai số phút: ${key}`);
  }
  for (const key of pending.keys()) errors.push(`Chưa có người phụ trách: ${key}`);
  for (const w of input.employees.flatMap((e) => e.windows)) {
    if ((used.get(w.window_id) ?? 0) > w.available_minutes) errors.push(`Vượt giờ trống: ${w.window_id}`);
  }
  const total = sum(parts.map((p) => p.minutes));
  if (res.total_minutes !== total) errors.push(`Tổng ${res.total_minutes} phút, tính lại được ${total}`);
  return errors;
}
