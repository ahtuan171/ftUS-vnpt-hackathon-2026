import { z } from 'zod';
import { hours, id, ReviewDecision, timestamp } from './common.ts';

export const Employee = z
  .object({
    employee_id: id,
    employee_code: z.string(),
    full_name: z.string(),
    active: z.boolean(),
    skills: z.array(
      z.object({ skill_code: z.string(), skill_name: z.string(), proficiency_level: z.number().int().min(1).max(5) }),
    ),
    availability: z.array(
      z.object({
        availability_id: id,
        bucket_start: timestamp,
        bucket_end: timestamp,
        allocated_hours: hours,
        committed_hours: hours,
        free_hours: hours,
      }),
    ),
  })
  .meta({ id: 'Employee' });

export const AvailabilityPatch = z.object({
  availability_id: id,
  allocated_hours: hours.optional(),
  committed_hours: hours.optional(),
});

export const AnalyzeBody = z.object({ bid_case_ids: z.array(id).min(2) });

export const Cluster = z
  .object({
    cluster_id: id,
    shared_task_id: id.meta({ description: 'Sửa giờ làm chung bằng `PATCH /tasks/{id}`' }),
    label: z.string(),
    review_status: z.enum(['PROPOSED', 'APPROVED', 'REJECTED']),
    reuse_level: z
      .enum(['FULL', 'PARTIAL', 'UNIQUE'])
      .meta({ description: 'UNIQUE: phải làm riêng, không duyệt dùng chung được' }),
    reason: z.string(),
    prep_hours: hours.meta({ description: 'Giờ làm một lần' }),
    baseline_hours: hours.meta({ description: 'Tổng giờ nếu làm riêng từng gói' }),
    shared_hours: hours.meta({ description: 'Tổng giờ nếu dùng chung' }),
    saved_hours: hours,
    members: z.array(
      z.object({
        bid_case_id: id,
        tender_title: z.string(),
        task_id: id,
        requirement_text: z.string().nullable(),
        reuse_level: z.enum(['FULL', 'PARTIAL', 'UNIQUE']),
        reason: z.string(),
        adaptation_hours: hours,
        review_hours: hours,
      }),
    ),
  })
  .meta({ id: 'Cluster' });

export const WorkloadSummary = z
  .object({
    baseline_hours: hours,
    optimized_hours: hours,
    saved_hours: hours,
    saved_percent: z.number(),
    pending_cluster_count: z.number().int().meta({ description: 'Nhóm chờ duyệt, chưa tính vào giờ tiết kiệm' }),
  })
  .meta({ id: 'WorkloadSummary' });

export const OptimizeBody = z.object({
  bid_case_ids: z.array(id).min(1),
  use_sharing: z.boolean().default(true),
  hour_overrides: z
    .array(z.object({ employee_id: id, available_hours: hours }))
    .default([])
    .meta({ description: 'Giờ thử nghiệm, không sửa giờ thật của nhân sự' }),
});

export const PortfolioAssignment = z
  .object({
    assignment_id: id.nullable().meta({ description: 'null cho tới khi danh mục được duyệt' }),
    status: z.enum(['PROPOSED', 'ASSIGNED', 'REJECTED']).nullable(),
    row_version: z.number().int().nullable().meta({ description: 'Gửi lại khi duyệt để tránh ghi đè người khác' }),
    task_id: id,
    task_name: z.string(),
    work_kind: z.enum(['UNIQUE', 'SHARED', 'REVIEW']).meta({ description: 'REVIEW: kiểm tra việc dùng chung cho một gói' }),
    bid_case_ids: z.array(id),
    skill_codes: z.array(z.string()),
    employee_id: id,
    employee_code: z.string(),
    hours,
  })
  .meta({ id: 'PortfolioAssignment' });

export const PortfolioVersion = z
  .object({
    portfolio_version_id: id,
    version_no: z.number().int(),
    solver_status: z
      .enum(['OPTIMAL', 'FEASIBLE', 'INFEASIBLE', 'UNKNOWN'])
      .meta({ description: 'FEASIBLE: hiện "chưa chứng minh tối ưu"' }),
    solve_ms: z.number().int(),
    approval_status: z.enum(['PROPOSED', 'APPROVED', 'REJECTED']),
    use_sharing: z.boolean(),
    is_trial: z.boolean().meta({ description: 'Chạy với giờ thử nghiệm, không duyệt được' }),
    baseline_hours: hours.meta({ description: 'Giờ nếu làm riêng các gói được chọn' }),
    total_hours: hours,
    selected: z.array(z.object({ bid_case_id: id, tender_title: z.string() })),
    excluded: z.array(
      z.object({
        bid_case_id: id,
        tender_title: z.string(),
        reason: z.string(),
        shortages: z.array(z.object({ skill_code: z.string(), need_hours: hours, have_hours: hours })),
      }),
    ),
    assignments: z.array(PortfolioAssignment),
    staff_load: z.array(
      z.object({ employee_id: id, employee_code: z.string(), available_hours: hours, used_hours: hours }),
    ),
  })
  .meta({ id: 'PortfolioVersion' });

export const AssignmentDecisionBody = ReviewDecision.safeExtend({ row_version: z.number().int().positive() });
