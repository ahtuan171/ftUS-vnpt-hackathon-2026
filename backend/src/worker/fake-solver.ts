import type { Assignment } from './generated/bidscale/aiworker/v1/Assignment.ts';
import type { OptimizePortfolioRequest__Output } from './generated/bidscale/aiworker/v1/OptimizePortfolioRequest.ts';
import type { OptimizePortfolioResponse } from './generated/bidscale/aiworker/v1/OptimizePortfolioResponse.ts';
import type { SkillRequirement__Output } from './generated/bidscale/aiworker/v1/SkillRequirement.ts';

const MAX_BID_CASES = 10;

interface Job {
  task_id: string;
  review_bid_case_id: string;
  minutes: number;
  skills: SkillRequirement__Output[];
  deadline: number;
}

/**
 * Thay tạm cho CP-SAT của B: thử mọi tổ hợp gói, giao việc theo kiểu tham lam.
 * Nghiệm luôn hợp lệ nhưng có thể chưa tốt nhất, nên chỉ trả FEASIBLE.
 */
export function fakeOptimize(req: OptimizePortfolioRequest__Output): OptimizePortfolioResponse {
  const started = performance.now();
  const cases = req.bid_cases;
  if (cases.length > MAX_BID_CASES) throw new Error(`Worker giả chỉ nhận tối đa ${MAX_BID_CASES} gói`);

  function jobsOf(selected: string[]): Job[] {
    const deadlineOf = (ids: string[]) =>
      Math.min(...cases.filter((c) => ids.includes(c.bid_case_id)).map((c) => Date.parse(c.deadline)));
    return req.tasks.flatMap((task) => {
      const uses = task.uses.filter((u) => selected.includes(u.bid_case_id));
      if (!uses.length) return [];
      const base = { task_id: task.task_id, skills: task.skills };
      const main: Job = {
        ...base,
        review_bid_case_id: '',
        minutes: task.work_minutes,
        deadline: deadlineOf(uses.map((u) => u.bid_case_id)),
      };
      const reviews = uses.length < 2 ? [] : uses.filter((u) => u.review_minutes > 0);
      return [
        main,
        ...reviews.map((u) => ({
          ...base,
          review_bid_case_id: u.bid_case_id,
          minutes: u.review_minutes,
          deadline: deadlineOf([u.bid_case_id]),
        })),
      ];
    });
  }

  const canDo = (skills: SkillRequirement__Output[]) =>
    req.employees.filter((e) =>
      skills.every((s) =>
        e.skills.some((h) => h.skill_code === s.skill_code && h.proficiency >= s.min_proficiency),
      ),
    );

  function assign(jobs: Job[]): Assignment[] | null {
    const free = new Map(
      req.employees.flatMap((e) => e.windows.map((w) => [w.window_id, w.available_minutes])),
    );
    // Việc ít người làm được, hạn sớm, dài hơn thì xếp trước.
    const order = jobs
      .map((job) => ({ job, people: canDo(job.skills) }))
      .sort(
        (a, b) =>
          a.people.length - b.people.length ||
          a.job.deadline - b.job.deadline ||
          b.job.minutes - a.job.minutes,
      );
    const result: Assignment[] = [];
    for (const { job, people } of order) {
      const best = people
        .map((e) => {
          const windows = e.windows
            .filter((w) => Date.parse(w.end) <= job.deadline)
            .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
          return { e, windows, total: windows.reduce((n, w) => n + free.get(w.window_id)!, 0) };
        })
        .sort((a, b) => b.total - a.total)[0];
      if (!best || best.total < job.minutes) return null;

      let left = job.minutes;
      const windows = [];
      for (const w of best.windows) {
        const minutes = Math.min(left, free.get(w.window_id)!);
        if (minutes <= 0) continue;
        free.set(w.window_id, free.get(w.window_id)! - minutes);
        windows.push({ window_id: w.window_id, minutes });
        left -= minutes;
      }
      result.push({
        task_id: job.task_id,
        review_bid_case_id: job.review_bid_case_id,
        employee_id: best.e.employee_id,
        windows,
      });
    }
    return result;
  }

  function shortages(selected: string[]) {
    const need = new Map<string, number>();
    for (const job of jobsOf(selected)) {
      for (const s of job.skills) need.set(s.skill_code, (need.get(s.skill_code) ?? 0) + job.minutes);
    }
    return [...need]
      .map(([skill_code, need_minutes]) => ({
        skill_code,
        need_minutes,
        have_minutes: req.employees
          .filter((e) => e.skills.some((s) => s.skill_code === skill_code))
          .flatMap((e) => e.windows)
          .reduce((n, w) => n + w.available_minutes, 0),
      }))
      .filter((s) => s.need_minutes > s.have_minutes)
      .sort((a, b) => b.need_minutes - b.have_minutes - (a.need_minutes - a.have_minutes));
  }

  const exclude = (id: string, selected: string[]) => {
    const missing = shortages([...selected, id]);
    const reason = missing.length ? 'Thiếu giờ của kỹ năng cần thiết' : 'Không xếp đủ người phù hợp';
    return { bid_case_id: id, shortages: missing, reason };
  };

  const minutesOf = (ids: string[]) => jobsOf(ids).reduce((n, j) => n + j.minutes, 0);
  const options = Array.from({ length: 2 ** cases.length }, (_, mask) =>
    cases.filter((_c, i) => mask & (1 << i)),
  )
    .filter((option) => cases.every((c) => !c.mandatory || option.includes(c)))
    .map((option) => {
      const ids = option.map((c) => c.bid_case_id);
      return { ids, minutes: minutesOf(ids), priority: option.reduce((n, c) => n + c.priority, 0) };
    })
    .sort((a, b) => b.ids.length - a.ids.length || a.minutes - b.minutes || b.priority - a.priority);

  for (const { ids, minutes } of options) {
    const assignments = assign(jobsOf(ids));
    if (!assignments) continue;
    return {
      status: 'SOLVER_STATUS_FEASIBLE',
      selected_bid_case_ids: ids,
      excluded: cases
        .filter((c) => !ids.includes(c.bid_case_id))
        .map((c) => exclude(c.bid_case_id, ids)),
      assignments,
      total_minutes: minutes,
      solve_ms: Math.round(performance.now() - started),
    };
  }
  const mandatory = cases.filter((c) => c.mandatory).map((c) => c.bid_case_id);
  return {
    status: 'SOLVER_STATUS_INFEASIBLE',
    excluded: mandatory.map((id) => exclude(id, mandatory.filter((m) => m !== id))),
  };
}
