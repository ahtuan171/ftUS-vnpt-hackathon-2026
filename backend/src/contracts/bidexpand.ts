import { z } from 'zod';
import { date, Decision, hours, id, timestamp } from './common.ts';

export const MandatoryStatus = z.enum(['MANDATORY', 'SCORED', 'INFORMATIONAL', 'UNKNOWN']);
export const VerificationStatus = z.enum(['DRAFT', 'NEEDS_REVIEW', 'VERIFIED', 'REJECTED', 'SUPERSEDED']);
export const Recommendation = z.enum(['BID', 'CONDITIONAL_BID', 'NO_BID']);
export const QualificationStatus = z
  .enum(['VERIFIED_MET', 'PARTIALLY_MET', 'NOT_MET', 'UNVERIFIED'])
  .meta({ id: 'QualificationStatus', description: 'PARTIALLY_MET để dành, hiện chưa có luật nào sinh ra' });

export const BidCase = z
  .object({
    bid_case_id: id,
    tender_id: id,
    is_mandatory: z.boolean().meta({ description: 'Bắt buộc có trong danh mục' }),
    priority: z.number().int().meta({ description: 'Lớn hơn thì ưu tiên hơn khi hai phương án ngang nhau' }),
    lifecycle_status: z.enum(['DRAFT', 'QUALIFIED', 'CONDITIONAL', 'DECLINED']).meta({
      description: 'Theo quyết định: BID → QUALIFIED, CONDITIONAL_BID → CONDITIONAL, NO_BID → DECLINED',
    }),
  })
  .meta({ id: 'BidCase' });

export const ExtractionJob = z
  .object({
    job_id: id,
    tender_id: id,
    status: z.enum(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED']),
    error: z.object({ code: z.string(), message: z.string() }).nullable().meta({ description: 'Chỉ có khi FAILED' }),
    created_at: timestamp,
    started_at: timestamp.nullable(),
    finished_at: timestamp.nullable(),
  })
  .meta({ id: 'ExtractionJob', description: 'Trích xuất yêu cầu từ file HSMT' });

/** Các trường đi kèm file; bỏ trống thì điền sau. */
export const UploadFields = z.object({
  title: z.string().trim().min(1).optional().meta({ description: 'Bỏ trống thì lấy tên file' }),
  code: z.string().trim().min(1).optional().meta({ description: 'Mã thông báo mời thầu' }),
  submission_deadline_at: timestamp.optional().meta({ description: 'Bỏ trống thì lấy hạn nộp AI đọc được' }),
});
export const UploadBody = UploadFields.extend({
  file: z.string().meta({ format: 'binary', description: 'PDF, tối đa 50 MB' }),
});
export const UploadResult = z.object({
  duplicate: z.boolean().meta({ description: 'true: file này đã tải trước đó, trả lại gói và job cũ' }),
  job: ExtractionJob,
});

export const Tender = z
  .object({
    tender_id: id,
    code: z.string().nullable(),
    title: z.string(),
    submission_deadline_at: timestamp.nullable(),
    status: z.enum(['OPEN', 'CLOSED', 'CANCELLED', 'SUSPENDED', 'UNKNOWN']),
    requirement_count: z.number().int(),
    mandatory_count: z.number().int(),
    needs_review_count: z.number().int(),
    bid_case: BidCase.nullable().meta({ description: 'null: công ty chưa theo đuổi gói này' }),
    extraction: ExtractionJob.nullable().meta({ description: 'null: gói không tạo từ file tải lên' }),
  })
  .meta({ id: 'Tender' });

export const Constraint = z
  .object({
    attribute: z.string().nullable().meta({ description: 'Mã thuộc tính, xem proto/README.md' }),
    operator: z.enum(['EXISTS', 'GTE', 'LTE', 'EQ']).nullable(),
    value: z.number().nullable(),
    unit: z.string().nullable(),
  })
  .meta({ id: 'Constraint' });

export const SourceQuote = z
  .object({
    evidence_id: id,
    document_title: z.string(),
    page_no: z.number().int().nullable(),
    source_quote: z.string().nullable(),
  })
  .meta({ id: 'SourceQuote' });

export const Requirement = z
  .object({
    requirement_id: id,
    category: z.enum(['LEGAL', 'CERTIFICATE', 'FINANCIAL', 'EXPERIENCE', 'PERSONNEL', 'TECHNICAL', 'OTHER']),
    mandatory_status: MandatoryStatus.meta({ description: 'Đã áp dụng chỉnh sửa của người dùng nếu có' }),
    requirement_text: z.string(),
    constraint: Constraint,
    verification_status: VerificationStatus,
    confirmed: z.boolean().meta({ description: 'false thì yêu cầu không thể thành Đạt' }),
    review_note: z.string().nullable(),
    sources: z.array(SourceQuote),
  })
  .meta({ id: 'Requirement' });

/** Điều kiện do người nhập: phép so giá trị thì phải có số. */
export const ConstraintInput = Constraint.refine(
  (c) => c.operator === null || c.operator === 'EXISTS' || c.value !== null,
  { path: ['value'], message: 'Phép so này cần có giá trị' },
);

export const RequirementReviewBody = z.object({
  mandatory_status: MandatoryStatus.exclude(['UNKNOWN']).optional().meta({ description: 'Bỏ trống nếu giữ nguyên' }),
  requirement_text: z.string().trim().min(1).optional().meta({ description: 'Sửa câu chữ AI đọc sai' }),
  constraint: ConstraintInput.optional().meta({ description: 'Thay toàn bộ điều kiện cũ' }),
  note: z.string().trim().min(1).optional(),
});

export const NewRequirementBody = z.object({
  category: Requirement.shape.category,
  mandatory_status: MandatoryStatus.exclude(['UNKNOWN']),
  requirement_text: z.string().trim().min(1),
  constraint: ConstraintInput,
  page_no: z.number().int().positive().optional().meta({ description: 'Trang trong HSMT' }),
  source_quote: z.string().trim().min(1).optional().meta({ description: 'Câu gốc trong HSMT' }),
});

export const TenderPatch = z
  .object({ title: z.string().trim().min(1), code: z.string().trim().min(1), submission_deadline_at: timestamp })
  .partial();

export const CapabilityAttribute = z
  .object({ attribute: z.string(), value: z.number().nullable(), unit: z.string().nullable() })
  .meta({ id: 'CapabilityAttribute' });

export const CapabilityEvidence = SourceQuote.extend({
  document_version_no: z.number().int(),
  valid_until: date.nullable().meta({ description: 'null: không có thời hạn' }),
}).meta({ id: 'CapabilityEvidence' });

export const Capability = z
  .object({
    capability_id: id,
    capability_type: z.enum(['PRODUCT', 'CERTIFICATE', 'EXPERIENCE', 'PERSONNEL', 'FINANCIAL']),
    name: z.string(),
    attributes: z.array(CapabilityAttribute),
    evidence: z.array(CapabilityEvidence).meta({ description: 'Chỉ minh chứng đang dùng' }),
  })
  .meta({ id: 'Capability' });

export const CapabilityPatch = z
  .object({ name: z.string().trim().min(1), attributes: z.array(CapabilityAttribute).min(1) })
  .partial();

export const NewEvidenceBody = z.object({
  replaces_evidence_id: id.optional().meta({ description: 'Bỏ trống để thêm minh chứng mới' }),
  document_title: z.string().trim().min(1),
  valid_from: date.optional(),
  valid_until: date.optional(),
  page_no: z.number().int().positive().optional(),
  source_quote: z.string().trim().min(1).optional(),
}).refine((b) => !b.valid_from || !b.valid_until || b.valid_from <= b.valid_until, {
  path: ['valid_until'],
  message: 'Ngày hết hạn phải sau ngày bắt đầu',
});

export const NewBidCaseBody = z.object({
  tender_id: id,
  is_mandatory: z.boolean().default(false),
  priority: z.number().int().min(0).default(0),
});

export const AssessmentRow = z
  .object({
    assessment_item_id: id,
    requirement: Requirement,
    status: QualificationStatus,
    reason: z.string(),
    gap: z
      .object({
        gap_type: z.enum(['EVIDENCE', 'CAPABILITY', 'INFORMATION', 'RESOURCE']),
        description: z.string(),
        fixable: z.boolean().meta({ description: 'Bổ sung kịp trước hạn nộp hay không' }),
      })
      .nullable(),
    match: z
      .object({
        capability_id: id,
        capability_name: z.string(),
        score: z.number().min(0).max(1).meta({ description: 'Điểm AI chỉ để tham khảo, không quyết định trạng thái' }),
        evidence: z.array(CapabilityEvidence),
      })
      .nullable(),
  })
  .meta({ id: 'AssessmentRow' });

export const Assessment = z
  .object({
    assessment_run_id: id,
    bid_case_id: id,
    run_seq: z.number().int(),
    is_current: z.boolean(),
    completed_at: timestamp,
    counts: z.object({ VERIFIED_MET: z.number(), PARTIALLY_MET: z.number(), NOT_MET: z.number(), UNVERIFIED: z.number() }),
    recommendation: Recommendation.meta({ description: 'Đề xuất của hệ thống, chưa phải quyết định' }),
    decision: Decision.nullable(),
    rows: z.array(AssessmentRow),
  })
  .meta({ id: 'Assessment' });

export const AssessmentDecisionBody = z.object({
  decision: Recommendation,
  reason: z.string().trim().min(1).optional(),
});

export const Task = z
  .object({
    task_id: id,
    task_name: z.string(),
    task_type: z.string(),
    task_kind: z.enum(['UNIQUE', 'SHARED']),
    skill_codes: z.array(z.string()),
    estimated_prep_hours: hours,
    estimated_review_hours: hours,
    due_at: timestamp.nullable(),
    shared_task_id: id.nullable().meta({ description: 'Khác null: việc này đã gộp vào việc dùng chung' }),
  })
  .meta({ id: 'Task' });

export const TaskPatch = z.object({ estimated_prep_hours: hours, estimated_review_hours: hours }).partial();
