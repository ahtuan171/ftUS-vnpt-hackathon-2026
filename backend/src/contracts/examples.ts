import type { z } from 'zod';
import { stableId } from '../lib/stable-id.ts';
import type { AuditEntry } from './audit.ts';
import type * as expand from './bidexpand.ts';
import type * as scale from './bidscale.ts';
import type * as win from './bidwin.ts';

// Ví dụ theo bộ mẫu demo/data. Mã của gói, yêu cầu, nhân sự trùng với dữ liệu `npm run db:seed`.

const DEADLINE = '2027-01-15T17:00:00+07:00';
const NOW = '2027-01-04T09:00:00+07:00';

const TENDERS = {
  T1: { title: 'Mua sắm máy tính xách tay cho khối văn phòng', priority: 3, count: 8, mandatory: 8 },
  T2: { title: 'Trang bị máy trạm di động và phần mềm bảo mật', priority: 2, count: 10, mandatory: 9 },
  T3: { title: 'Mua sắm thiết bị CNTT cho cơ sở đào tạo', priority: 1, count: 9, mandatory: 8 },
};
type Code = keyof typeof TENDERS;
const CODES = Object.keys(TENDERS) as Code[];
const caseId = (code: Code) => stableId(`bid-case:${code}`);
const caseRef = (code: Code) => ({ bid_case_id: caseId(code), tender_title: TENDERS[code].title });

export const bidCase: z.output<typeof expand.BidCase> = {
  bid_case_id: caseId('T2'),
  tender_id: stableId('tender:T2'),
  is_mandatory: false,
  priority: 2,
  lifecycle_status: 'DRAFT',
};

export const tenders: z.output<typeof expand.Tender>[] = CODES.map((code) => ({
  tender_id: stableId(`tender:${code}`),
  code,
  title: TENDERS[code].title,
  submission_deadline_at: DEADLINE,
  status: 'OPEN',
  requirement_count: TENDERS[code].count,
  mandatory_count: TENDERS[code].mandatory,
  needs_review_count: 0,
  bid_case: code === 'T2' ? bidCase : null,
  extraction: null,
}));

export const extractionJob: z.output<typeof expand.ExtractionJob> = {
  job_id: stableId('job:upload'),
  tender_id: stableId('tender:upload'),
  status: 'QUEUED',
  error: null,
  created_at: NOW,
  started_at: null,
  finished_at: null,
};
export const failedJob: typeof extractionJob = {
  ...extractionJob,
  status: 'FAILED',
  error: { code: 'WORKER_UNAVAILABLE', message: 'Worker AI chưa sẵn sàng' },
  started_at: NOW,
  finished_at: NOW,
};
export const succeededJob: typeof extractionJob = { ...failedJob, status: 'SUCCEEDED', error: null };

const requirement = (
  code: string,
  page_no: number,
  text: string,
  rest: Pick<z.output<typeof expand.Requirement>, 'category' | 'constraint'>,
): z.output<typeof expand.Requirement> => ({
  requirement_id: stableId(`requirement:${code}`),
  mandatory_status: 'MANDATORY',
  requirement_text: text,
  verification_status: 'VERIFIED',
  confirmed: true,
  review_note: null,
  sources: [
    {
      evidence_id: stableId(`requirement-quote:${code}`),
      document_title: 'HSMT_T2_gia-lap.pdf',
      page_no,
      source_quote: text,
    },
  ],
  ...rest,
});

const iso27001 = requirement('T2-R03', 14, 'Có chứng chỉ ISO 27001 còn hiệu lực đến thời điểm đóng thầu', {
  category: 'CERTIFICATE',
  constraint: { attribute: 'iso_27001', operator: 'EXISTS', value: null, unit: null },
});
const ram = requirement('T2-R07', 24, 'RAM tối thiểu 32 GB', {
  category: 'TECHNICAL',
  constraint: { attribute: 'ram', operator: 'GTE', value: 32, unit: 'GB' },
});
const energy: z.output<typeof expand.Requirement> = {
  ...requirement('T2-R10', 25, 'Ưu tiên thiết bị có chứng nhận tiết kiệm năng lượng', {
    category: 'TECHNICAL',
    constraint: { attribute: 'energy_label', operator: 'EXISTS', value: null, unit: null },
  }),
  mandatory_status: 'SCORED',
};
export const requirements = [iso27001, ram, energy];

const evidence = (code: string, document_title: string, valid_until: string | null) => ({
  evidence_id: stableId(`evidence:${code}`),
  document_title,
  page_no: 1,
  source_quote: null,
  document_version_no: 1,
  valid_until,
});

export const capability: z.output<typeof expand.Capability> = {
  capability_id: stableId('capability:E07'),
  capability_type: 'CERTIFICATE',
  name: 'ISO 27001',
  attributes: [{ attribute: 'iso_27001', value: null, unit: null }],
  evidence: [evidence('E07', 'iso27001.pdf', '2026-11-30')],
};
const laptop: z.output<typeof expand.Capability> = {
  capability_id: stableId('capability:laptop'),
  capability_type: 'PRODUCT',
  name: 'Cấu hình laptop dự kiến chào',
  attributes: [
    { attribute: 'ram', value: 32, unit: 'GB' },
    { attribute: 'ssd', value: 512, unit: 'GB' },
  ],
  evidence: [evidence('E03', 'cau-hinh-laptop.pdf', null)],
};
export const capabilities = [capability, laptop];

export const renewedCapability: typeof capability = {
  ...capability,
  evidence: [
    { ...evidence('E07-v2', 'iso27001-2027.pdf', '2029-11-30'), document_version_no: 2 },
  ],
};

export const assessment: z.output<typeof expand.Assessment> = {
  assessment_run_id: stableId('assessment:T2'),
  bid_case_id: caseId('T2'),
  run_seq: 1,
  is_current: true,
  completed_at: NOW,
  counts: { VERIFIED_MET: 1, PARTIALLY_MET: 0, NOT_MET: 1, UNVERIFIED: 1 },
  recommendation: 'CONDITIONAL_BID',
  decision: null,
  rows: [
    {
      assessment_item_id: stableId('assessment-item:T2-R03'),
      requirement: iso27001,
      status: 'NOT_MET',
      reason: 'Hết hạn ngày 30/11/2026',
      gap: { gap_type: 'EVIDENCE', description: 'ISO 27001 hết hạn trước hạn nộp', fixable: true },
      match: {
        capability_id: capability.capability_id,
        capability_name: capability.name,
        score: 0.94,
        evidence: capability.evidence,
      },
    },
    {
      assessment_item_id: stableId('assessment-item:T2-R07'),
      requirement: ram,
      status: 'VERIFIED_MET',
      reason: '32 GB ≥ 32 GB',
      gap: null,
      match: {
        capability_id: laptop.capability_id,
        capability_name: laptop.name,
        score: 0.87,
        evidence: laptop.evidence,
      },
    },
    {
      assessment_item_id: stableId('assessment-item:T2-R10'),
      requirement: energy,
      status: 'UNVERIFIED',
      reason: 'Chưa có minh chứng',
      gap: { gap_type: 'EVIDENCE', description: 'Chưa có chứng nhận tiết kiệm năng lượng', fixable: true },
      match: null,
    },
  ],
};

export const decidedAssessment: typeof assessment = {
  ...assessment,
  decision: {
    decision: 'CONDITIONAL_BID',
    reason: 'Đang gia hạn ISO 27001',
    decided_by: 'Người phê duyệt (minh họa)',
    decided_at: NOW,
  },
};

export const task: z.output<typeof expand.Task> = {
  task_id: stableId('task:T2-S4'),
  task_name: 'Khảo sát cấu hình laptop',
  task_type: 'PRODUCT_SURVEY',
  task_kind: 'UNIQUE',
  skill_codes: ['tech'],
  estimated_prep_hours: 4,
  estimated_review_hours: 0.67,
  due_at: DEADLINE,
  shared_task_id: null,
};

const STAFF = [
  { code: 'NV1', role: 'Bid Manager', hours: 20 },
  { code: 'NV2', role: 'Bid Executive', hours: 20 },
  { code: 'NV3', role: 'Bid Executive', hours: 20 },
  { code: 'NV4', role: 'Presales Engineer', hours: 25 },
  { code: 'NV5', role: 'Finance Executive', hours: 12 },
];
const employeeId = (code: string) => stableId(`employee:${code}`);

export const employee: z.output<typeof scale.Employee> = {
  employee_id: employeeId('NV4'),
  employee_code: 'NV4',
  full_name: 'Presales Engineer',
  active: true,
  skills: [{ skill_code: 'tech', skill_name: 'Kỹ thuật', proficiency_level: 3 }],
  availability: [
    {
      availability_id: stableId('availability:NV4'),
      bucket_start: '2026-12-28T00:00:00+07:00',
      bucket_end: DEADLINE,
      allocated_hours: 25,
      committed_hours: 0,
      free_hours: 25,
    },
  ],
};

export const cluster: z.output<typeof scale.Cluster> = {
  cluster_id: stableId('cluster:S4'),
  shared_task_id: stableId('shared-task:S4'),
  label: 'Khảo sát cấu hình laptop',
  review_status: 'PROPOSED',
  reuse_level: 'PARTIAL',
  reason: 'Cùng thuộc tính và đơn vị, khác ngưỡng RAM',
  prep_hours: 4,
  baseline_hours: 12,
  shared_hours: 6,
  saved_hours: 6,
  members: CODES.map((code) => ({
    ...caseRef(code),
    task_id: stableId(`task:${code}-S4`),
    requirement_text: `RAM tối thiểu ${code === 'T2' ? 32 : 16} GB`,
    reuse_level: 'PARTIAL',
    reason: 'Dùng chung khảo sát, kiểm tra ngưỡng riêng',
    adaptation_hours: 0,
    review_hours: 0.67,
  })),
};

export const workload: z.output<typeof scale.WorkloadSummary> = {
  baseline_hours: 90,
  optimized_hours: 66.5,
  saved_hours: 23.5,
  saved_percent: 26.1,
  pending_cluster_count: 0,
};

/** Kịch bản 2 của bộ mẫu: bật dùng chung, chọn cả 3 gói. Danh sách phân công được rút gọn. */
export const portfolio: z.output<typeof scale.PortfolioVersion> = {
  portfolio_version_id: stableId('portfolio-version:1'),
  version_no: 1,
  solver_status: 'OPTIMAL',
  solve_ms: 40,
  approval_status: 'PROPOSED',
  is_active: false,
  created_at: NOW,
  selected_count: 3,
  use_sharing: true,
  is_trial: false,
  baseline_hours: 90,
  total_hours: 66.5,
  selected: CODES.map(caseRef),
  excluded: [],
  assignments: [
    {
      assignment_id: null,
      status: null,
      row_version: null,
      is_manual: false,
      decision_reason: null,
      task_id: stableId('shared-task:S4'),
      task_name: 'Khảo sát cấu hình laptop',
      work_kind: 'SHARED',
      bid_case_ids: CODES.map(caseId),
      skill_codes: ['tech'],
      employee_id: employeeId('NV4'),
      employee_code: 'NV4',
      hours: 4,
    },
    {
      assignment_id: null,
      status: null,
      row_version: null,
      is_manual: false,
      decision_reason: null,
      task_id: stableId('shared-task:S4'),
      task_name: 'Khảo sát cấu hình laptop',
      work_kind: 'REVIEW',
      bid_case_ids: [caseId('T2')],
      skill_codes: ['tech'],
      employee_id: employeeId('NV4'),
      employee_code: 'NV4',
      hours: 0.67,
    },
    {
      assignment_id: null,
      status: null,
      row_version: null,
      is_manual: false,
      decision_reason: null,
      task_id: stableId('task:T1-U2'),
      task_name: 'Bảng giá',
      work_kind: 'UNIQUE',
      bid_case_ids: [caseId('T1')],
      skill_codes: ['finance'],
      employee_id: employeeId('NV5'),
      employee_code: 'NV5',
      hours: 2,
    },
  ],
  staff_load: STAFF.map((s, i) => ({
    employee_id: employeeId(s.code),
    employee_code: s.code,
    available_hours: s.hours,
    used_hours: [18, 4.17, 11.33, 24, 9][i]!,
  })),
};

export const portfolioSummary: z.output<typeof scale.PortfolioSummary> = {
  portfolio_version_id: portfolio.portfolio_version_id,
  version_no: 1,
  created_at: NOW,
  solver_status: 'OPTIMAL',
  approval_status: 'PROPOSED',
  is_active: false,
  use_sharing: true,
  is_trial: false,
  selected_count: 3,
  total_hours: 66.5,
};

/** Kịch bản 3: NV4 thử với 23 giờ. */
export const trialPortfolio: typeof portfolio = {
  ...portfolio,
  portfolio_version_id: stableId('portfolio-version:2'),
  version_no: 2,
  is_trial: true,
  selected_count: 2,
  baseline_hours: 60,
  total_hours: 49.33,
  selected: [caseRef('T1'), caseRef('T2')],
  excluded: [
    {
      ...caseRef('T3'),
      reason: 'Thiếu 1 giờ kỹ năng tech (cần 24, có 23)',
      shortages: [{ skill_code: 'tech', need_hours: 24, have_hours: 23 }],
    },
  ],
  assignments: [
    { ...portfolio.assignments[0]!, bid_case_ids: [caseId('T1'), caseId('T2')] },
    ...portfolio.assignments.slice(1),
  ],
  staff_load: portfolio.staff_load.map((s, i) => ({
    ...s,
    available_hours: s.employee_code === 'NV4' ? 23 : s.available_hours,
    used_hours: [19, 1.17, 4.5, 18, 6.67][i]!,
  })),
};

export const approvedPortfolio: typeof portfolio = {
  ...portfolio,
  approval_status: 'APPROVED',
  is_active: true,
  assignments: portfolio.assignments.map((a, i) => ({
    ...a,
    assignment_id: stableId(`assignment:${i}`),
    status: 'PROPOSED',
    row_version: 1,
  })),
};

export const assignment: z.output<typeof scale.PortfolioAssignment> = {
  ...approvedPortfolio.assignments[0]!,
  status: 'ASSIGNED',
  row_version: 2,
};

export const packageVersion: z.output<typeof win.PackageVersion> = {
  package_version_id: stableId('package-version:T2-1'),
  bid_case_id: caseId('T2'),
  version_no: 1,
  review_status: 'DRAFT',
  is_latest: true,
  created_at: NOW,
  critical_count: 1,
  warning_count: 1,
  decision: null,
  rows: assessment.rows.map((row) => ({
    row_id: stableId(`row:${row.assessment_item_id}`),
    requirement: row.requirement,
    proposed_value: row.requirement === ram ? '32 GB' : (row.match?.capability_name ?? null),
    compliance_status: row.status,
    evidence: row.match?.evidence ?? [],
  })),
  findings: [
    {
      finding_id: stableId('finding:T2-R03'),
      severity: 'CRITICAL',
      requirement_id: iso27001.requirement_id,
      description: 'ISO 27001: Hết hạn ngày 30/11/2026',
      suggested_fix: 'Cập nhật ISO 27001 còn hiệu lực',
    },
    {
      finding_id: stableId('finding:T2-R10'),
      severity: 'WARNING',
      requirement_id: energy.requirement_id,
      description: 'Chưa có minh chứng tiết kiệm năng lượng',
      suggested_fix: 'Bổ sung minh chứng',
    },
  ],
};

/** Sau khi thay ISO 27001: phiên bản 2 hết lỗi nghiêm trọng và được duyệt. */
export const approvedPackage: typeof packageVersion = {
  ...packageVersion,
  package_version_id: stableId('package-version:T2-2'),
  version_no: 2,
  review_status: 'APPROVED',
  critical_count: 0,
  decision: { decision: 'APPROVED', reason: null, decided_by: 'Người phê duyệt (minh họa)', decided_at: NOW },
  rows: packageVersion.rows.map((row) =>
    row.requirement === iso27001
      ? { ...row, compliance_status: 'VERIFIED_MET', evidence: renewedCapability.evidence }
      : row,
  ),
  findings: packageVersion.findings.filter((f) => f.severity !== 'CRITICAL'),
};

export const readyPackage: typeof packageVersion = { ...approvedPackage, review_status: 'READY_FOR_SUBMISSION' };

export const auditEntries: z.output<typeof AuditEntry>[] = [
  {
    seq: 42,
    occurred_at: NOW,
    actor: 'Người phê duyệt (minh họa)',
    action: 'UPDATED',
    entity: 'bid_case',
    entity_id: caseId('T2'),
    changes: { lifecycle_status: { from: 'DRAFT', to: 'CONDITIONAL' } },
  },
];
