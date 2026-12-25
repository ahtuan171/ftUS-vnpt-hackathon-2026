import { describe, expect, it } from 'vitest';
import { buildWindows, findOverload, type PlanInput, verifySolution } from '../src/modules/portfolio/rules.ts';
import type { OptimizePortfolioResponse__Output } from '../src/worker/generated/bidscale/aiworker/v1/OptimizePortfolioResponse.ts';

const [START, MID, END] = ['2027-01-01T00:00:00.000Z', '2027-01-11T00:00:00.000Z', '2027-01-21T00:00:00.000Z'];
const window = (id: string, start: string, end: string, available_minutes: number) => ({ window_id: id, start, end, available_minutes });
const skill = (skill_code: string) => ({ skill_code, min_proficiency: 2 });

// A hạn sớm (MID), B hạn muộn (END). S dùng chung cho cả hai, U chỉ của B.
const input: PlanInput = {
  bid_cases: [
    { bid_case_id: 'A', deadline: MID, priority: 1, mandatory: false },
    { bid_case_id: 'B', deadline: END, priority: 1, mandatory: true },
  ],
  tasks: [
    { task_id: 'S', work_minutes: 100, skills: [skill('tech')], uses: [{ bid_case_id: 'A', review_minutes: 10 }, { bid_case_id: 'B', review_minutes: 20 }] },
    { task_id: 'U', work_minutes: 60, skills: [skill('bid')], uses: [{ bid_case_id: 'B', review_minutes: 0 }] },
  ],
  employees: [
    { employee_id: 'tech', skills: [{ skill_code: 'tech', proficiency: 3 }], windows: [window('t1', START, MID, 110), window('t2', MID, END, 20)] },
    { employee_id: 'bid', skills: [{ skill_code: 'bid', proficiency: 3 }], windows: [window('b1', START, MID, 60)] },
    { employee_id: 'junior', skills: [{ skill_code: 'tech', proficiency: 1 }], windows: [window('j1', START, MID, 500)] },
  ],
};
const assign = (task_id: string, review_bid_case_id: string, employee_id: string, window_id: string, minutes: number) => ({
  task_id, review_bid_case_id, employee_id, windows: [{ window_id, minutes }],
});
const valid = (): OptimizePortfolioResponse__Output => ({
  status: 'SOLVER_STATUS_OPTIMAL',
  selected_bid_case_ids: ['A', 'B'],
  excluded: [],
  assignments: [
    assign('S', '', 'tech', 't1', 100),
    assign('S', 'A', 'tech', 't1', 10),
    assign('S', 'B', 'tech', 't2', 20),
    assign('U', '', 'bid', 'b1', 60),
  ],
  total_minutes: 190,
  solve_ms: 1,
});

describe('verifySolution', () => {
  it('nhận nghiệm đúng', () => {
    expect(verifySolution(input, valid())).toEqual([]);
  });

  it('chỉ còn 1 gói dùng việc chung thì không có phần kiểm tra', () => {
    const res = valid();
    res.selected_bid_case_ids = ['B'];
    res.assignments = [assign('S', '', 'tech', 't1', 100), assign('U', '', 'bid', 'b1', 60)];
    res.total_minutes = 160;
    expect(verifySolution(input, res)).toEqual([]);
  });

  type Mutate = (r: OptimizePortfolioResponse__Output) => void;
  it.each<[string, RegExp, Mutate]>([
    ['thiếu việc', /Chưa có người phụ trách: U/, (r) => r.assignments.pop()],
    ['lặp việc', /thừa hoặc lặp/, (r) => r.assignments.push(r.assignments[0]!)],
    ['việc dùng chung tính hai lần', /thừa hoặc lặp/, (r) => r.assignments.push(assign('S', '', 'tech', 't2', 0))],
    ['sai kỹ năng', /Sai kỹ năng/, (r) => (r.assignments[3]!.employee_id = 'tech')],
    ['không đủ trình độ', /Sai kỹ năng/, (r) => (r.assignments[0] = assign('S', '', 'junior', 'j1', 100))],
    ['vượt giờ trống', /Vượt giờ trống: t1/, (r) => (r.assignments[2] = assign('S', 'B', 'tech', 't1', 20))],
    ['làm sau hạn nộp', /Làm sau hạn nộp: S A/, (r) => (r.assignments[1] = assign('S', 'A', 'tech', 't2', 10))],
    ['việc chung theo hạn sớm nhất', /Làm sau hạn nộp: S /, (r) => (r.assignments[0] = assign('S', '', 'tech', 't2', 100))],
    ['dùng giờ của người khác', /không thuộc bid/, (r) => (r.assignments[3] = assign('U', '', 'bid', 't1', 60))],
    ['thiếu phút', /Sai số phút/, (r) => (r.assignments[3]!.windows[0]!.minutes = 59)],
    ['phút âm', /Số phút âm/, (r) => r.assignments[3]!.windows.push({ window_id: 'b1', minutes: -1 })],
    ['nhân sự lạ', /Nhân sự lạ/, (r) => (r.assignments[3]!.employee_id = 'x')],
    ['loại gói bắt buộc', /Gói bắt buộc bị loại: B/, (r) => (r.selected_bid_case_ids = ['A'])],
    ['gói lạ', /Gói lạ/, (r) => r.selected_bid_case_ids.push('X')],
    ['sai tổng', /tính lại được 190/, (r) => (r.total_minutes = 180)],
    ['không có nghiệm mà vẫn trả danh mục', /vẫn trả danh mục/, (r) => (r.status = 'SOLVER_STATUS_UNKNOWN')],
    ['thiếu trạng thái', /không trả trạng thái/, (r) => (r.status = 'SOLVER_STATUS_UNSPECIFIED')],
  ])('từ chối: %s', (_name, error, mutate) => {
    const res = valid();
    mutate(res);
    expect(verifySolution(input, res).join('\n')).toMatch(error);
  });
});

describe('buildWindows', () => {
  const minutes = (...args: Parameters<typeof buildWindows>) => buildWindows(...args).map((w) => w.available_minutes);
  const bucket = (free_minutes: number) => [{ start: START, end: END, free_minutes }];

  it('không cắt khi hạn nộp ở cuối khoảng', () => {
    expect(minutes('e', bucket(100), [END])).toEqual([100]);
  });

  it('cắt tại hạn nộp, giữ đúng tổng phút', () => {
    expect(minutes('e', bucket(101), [MID, END])).toEqual([51, 50]);
    expect(minutes('e', bucket(100), ['2027-01-04T00:00:00Z', MID, END])).toEqual([15, 35, 50]);
  });

  it('giờ thử nghiệm thay tổng giờ trống, kể cả khi giờ thật là 0', () => {
    expect(minutes('e', bucket(100), [MID], 60)).toEqual([30, 30]);
    expect(minutes('e', bucket(0), [MID], 60)).toEqual([30, 30]);
    expect(minutes('e', bucket(0), [MID])).toEqual([0, 0]);
    expect(minutes('e', bucket(100), [MID], 0)).toEqual([0, 0]);
  });
});

describe('findOverload', () => {
  const windows = [window('1', START, MID, 60), window('2', MID, END, 60)];
  const work = (minutes: number, deadline: string) => ({ minutes, deadline });

  it('đủ giờ tại mọi hạn thì không báo', () => {
    expect(findOverload(windows, [work(60, MID), work(60, END)], MID)).toBeNull();
  });

  it('tổng cả kỳ còn đủ nhưng việc khác đã dùng hết giờ trước hạn', () => {
    expect(findOverload(windows, [work(60, MID), work(30, MID)], MID)).toEqual({ need: 90, have: 60 });
  });

  it('việc hạn sớm đẩy việc hạn muộn thành quá giờ', () => {
    expect(findOverload(windows, [work(100, END), work(30, MID)], MID)).toEqual({ need: 130, have: 120 });
  });

  it('không báo phần thiếu có sẵn ở hạn sớm hơn', () => {
    expect(findOverload(windows, [work(70, MID), work(10, END)], END)).toBeNull();
  });
});
