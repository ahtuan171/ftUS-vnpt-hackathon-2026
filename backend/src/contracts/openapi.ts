import { OpenApiGeneratorV31, OpenAPIRegistry, type ResponseConfig } from '@asteasolutions/zod-to-openapi';
import type { z } from 'zod';
import type { RoleCode } from '../modules/auth/middleware.ts';
import { AuditEntry, AuditQuery } from './audit.ts';
import * as expand from './bidexpand.ts';
import * as scale from './bidscale.ts';
import * as win from './bidwin.ts';
import { ApiError, idParams, list, ReviewDecision } from './common.ts';
import * as ex from './examples.ts';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface Endpoint {
  method: 'get' | 'post' | 'patch';
  /** Tham số trong đường dẫn luôn là `{id}` kiểu UUID. */
  path: string;
  tag: 'BidExpand' | 'BidScale' | 'BidWin' | 'Chung';
  summary: string;
  description?: string;
  role?: RoleCode;
  query?: z.ZodObject;
  /** `form`: gửi multipart/form-data thay vì JSON. */
  body?: { schema: z.ZodType; example: unknown; form?: boolean };
  /** Không có: trả file XLSX. */
  response?: { schema: z.ZodType; example?: unknown; examples?: Record<string, unknown> };
  status?: 200 | 201;
  /** Mã lỗi 409 và ý nghĩa. */
  conflicts?: Record<string, string>;
  /** Có gọi worker, nên có thể trả 503. */
  worker?: boolean;
}

const BID_NOT_DECIDED = { BID_NOT_DECIDED: 'Có gói chưa được duyệt Bid hoặc Conditional Bid' };

const TENDER_READ_ONLY = { TENDER_READ_ONLY: 'Gói công khai, không sửa được' };

export const endpoints: Endpoint[] = [
  // ------------------------------------------------------------ BidExpand
  {
    method: 'get',
    path: '/tenders',
    tag: 'BidExpand',
    summary: 'Danh sách gói thầu',
    response: { schema: list(expand.Tender), example: { items: ex.tenders } },
  },
  {
    method: 'post',
    path: '/tenders/upload',
    tag: 'BidExpand',
    summary: 'Tải HSMT để trích xuất yêu cầu',
    description:
      'Trả về ngay, việc trích xuất chạy nền; hỏi lại `GET /jobs/{id}` mỗi vài giây. Lỗi riêng: 413 `FILE_TOO_LARGE`, 422 `NOT_A_PDF`, 422 `INVALID_UPLOAD`.',
    body: { form: true, schema: expand.UploadBody, example: { file: 'hsmt.pdf', title: 'Mua sắm máy tính xách tay' } },
    status: 201,
    response: { schema: expand.UploadResult, example: { duplicate: false, job: ex.extractionJob } },
  },
  {
    method: 'get',
    path: '/jobs/{id}',
    tag: 'BidExpand',
    summary: 'Trạng thái trích xuất',
    response: {
      schema: expand.ExtractionJob,
      examples: { dang_cho: ex.extractionJob, xong: ex.succeededJob, loi: ex.failedJob },
    },
  },
  {
    method: 'post',
    path: '/jobs/{id}/retry',
    tag: 'BidExpand',
    summary: 'Thử lại job lỗi',
    description: 'Không tạo yêu cầu trùng.',
    response: { schema: expand.ExtractionJob, example: ex.extractionJob },
    conflicts: { JOB_NOT_FAILED: 'Job đang chạy hoặc đã xong' },
  },
  {
    method: 'get',
    path: '/tenders/{id}/requirements',
    tag: 'BidExpand',
    summary: 'Yêu cầu của gói, kèm trang và câu gốc',
    response: { schema: list(expand.Requirement), example: { items: ex.requirements } },
  },
  {
    method: 'post',
    path: '/tenders/{id}/requirements',
    tag: 'BidExpand',
    summary: 'Nhập tay yêu cầu',
    description:
      'Dùng khi AI lỗi hoặc bỏ sót. Yêu cầu nhập tay được coi là đã xác nhận. Gói đã đánh giá thì được chạy lại luật ngay; yêu cầu mới ở `UNVERIFIED` cho tới khi bấm chạy đánh giá để tìm năng lực phù hợp.',
    status: 201,
    body: {
      schema: expand.NewRequirementBody,
      example: {
        category: 'TECHNICAL', mandatory_status: 'MANDATORY', requirement_text: 'RAM tối thiểu 32 GB',
        constraint: { attribute: 'ram', operator: 'GTE', value: 32, unit: 'GB' }, page_no: 24, source_quote: 'RAM tối thiểu 32 GB',
      },
    },
    response: { schema: expand.Requirement, example: ex.requirements[1] },
    conflicts: { ...TENDER_READ_ONLY, REQUIREMENT_EXISTS: 'Gói đã có yêu cầu này' },
  },
  {
    method: 'patch',
    path: '/tenders/{id}',
    tag: 'BidExpand',
    summary: 'Sửa tên, mã, hạn nộp của gói tự tải lên',
    description: 'Dùng khi AI không đọc được hạn nộp.',
    body: { schema: expand.TenderPatch, example: { submission_deadline_at: ex.tenders[1]!.submission_deadline_at } },
    response: { schema: expand.Tender, example: ex.tenders[1] },
    conflicts: { ...TENDER_READ_ONLY, BID_ALREADY_DECIDED: 'Gói đã duyệt Bid nên không đổi hạn nộp được' },
  },
  {
    method: 'patch',
    path: '/requirements/{id}/review',
    tag: 'BidExpand',
    summary: 'Xác nhận hoặc sửa yêu cầu',
    description: 'Gọi thành công là đã xác nhận. Bản AI trích xuất vẫn được giữ. AI trích thừa thì đặt `INFORMATIONAL` để không chặn hồ sơ. Hồ sơ đang dùng yêu cầu này được chạy lại luật ngay, thành một lượt đánh giá mới.',
    body: { schema: expand.RequirementReviewBody, example: { mandatory_status: 'MANDATORY', note: 'Đã đối chiếu HSMT' } },
    response: { schema: expand.Requirement, example: { ...ex.requirements[1], review_note: 'Đã đối chiếu HSMT' } },
  },
  {
    method: 'get',
    path: '/capabilities',
    tag: 'BidExpand',
    summary: 'Kho năng lực công ty',
    response: { schema: list(expand.Capability), example: { items: ex.capabilities } },
  },
  {
    method: 'patch',
    path: '/capabilities/{id}',
    tag: 'BidExpand',
    summary: 'Sửa tên, giá trị của năng lực',
    description: '`attributes` thay toàn bộ danh sách cũ. Hồ sơ đang dùng năng lực này được chạy lại luật ngay.',
    body: { schema: expand.CapabilityPatch, example: { attributes: ex.capabilities[1]!.attributes } },
    response: { schema: expand.Capability, example: ex.capabilities[1] },
  },
  {
    method: 'post',
    path: '/capabilities/{id}/evidence',
    tag: 'BidExpand',
    summary: 'Thêm hoặc thay minh chứng',
    description:
      'Thay minh chứng tạo phiên bản tài liệu mới, bản cũ vẫn giữ. Hồ sơ đã duyệt dùng minh chứng cũ sẽ có phiên bản mới ở DRAFT và phải duyệt lại.',
    status: 201,
    body: {
      schema: expand.NewEvidenceBody,
      example: {
        replaces_evidence_id: ex.capability.evidence[0]!.evidence_id,
        document_title: 'iso27001-2027.pdf',
        valid_until: '2029-11-30',
        page_no: 1,
      },
    },
    response: { schema: expand.Capability, example: ex.renewedCapability },
    conflicts: { EVIDENCE_NOT_CURRENT: 'Minh chứng cần thay không phải bản đang dùng' },
  },
  {
    method: 'post',
    path: '/bid-cases',
    tag: 'BidExpand',
    summary: 'Theo đuổi một gói',
    status: 201,
    body: { schema: expand.NewBidCaseBody, example: { tender_id: ex.bidCase.tender_id, priority: 2 } },
    response: { schema: expand.BidCase, example: ex.bidCase },
    conflicts: { BID_CASE_EXISTS: 'Công ty đã theo đuổi gói này' },
  },
  {
    method: 'post',
    path: '/bid-cases/{id}/assessments',
    tag: 'BidExpand',
    summary: 'Chạy đánh giá',
    description: 'Mỗi lần chạy tạo một lượt mới, lượt cũ vẫn được giữ. Nếu kết quả kém hơn điều đã duyệt thì hồ sơ về DRAFT và phải duyệt lại.',
    status: 201,
    response: { schema: expand.Assessment, example: ex.assessment },
    conflicts: {
      DEADLINE_MISSING: 'Gói chưa có hạn nộp nên không xét được hiệu lực',
      NO_REQUIREMENTS: 'Gói chưa có yêu cầu nào',
    },
    worker: true,
  },
  {
    method: 'get',
    path: '/bid-cases/{id}/assessments/current',
    tag: 'BidExpand',
    summary: 'Lượt đánh giá hiện hành',
    description: 'Ví dụ rút gọn còn 3 trong 10 yêu cầu của T2. Chưa chạy lần nào thì trả 404.',
    response: { schema: expand.Assessment, example: ex.assessment },
  },
  {
    method: 'post',
    path: '/assessments/{id}/decision',
    tag: 'BidExpand',
    summary: 'Quyết định Bid, Conditional Bid hoặc No-bid',
    description: 'BID hoặc CONDITIONAL_BID sẽ sinh 9 công việc cho gói nếu chưa có.',
    role: 'APPROVER',
    body: {
      schema: expand.AssessmentDecisionBody,
      example: { decision: 'CONDITIONAL_BID', reason: 'Đang gia hạn ISO 27001' },
    },
    response: { schema: expand.Assessment, example: ex.decidedAssessment },
    conflicts: {
      MANDATORY_NOT_MET: 'Không thể chọn BID khi còn yêu cầu bắt buộc chưa Đạt',
      ASSESSMENT_NOT_CURRENT: 'Đã có lượt đánh giá mới hơn',
    },
  },
  {
    method: 'get',
    path: '/bid-cases/{id}/tasks',
    tag: 'BidExpand',
    summary: 'Công việc của gói',
    response: { schema: list(expand.Task), example: { items: [ex.task] } },
  },
  {
    method: 'patch',
    path: '/tasks/{id}',
    tag: 'BidExpand',
    summary: 'Sửa giờ ước tính',
    body: { schema: expand.TaskPatch, example: { estimated_prep_hours: 4 } },
    response: { schema: expand.Task, example: ex.task },
  },

  // ------------------------------------------------------------ BidScale
  {
    method: 'get',
    path: '/employees',
    tag: 'BidScale',
    summary: 'Nhân sự, kỹ năng, giờ trống',
    response: { schema: list(scale.Employee), example: { items: [ex.employee] } },
  },
  {
    method: 'patch',
    path: '/employees/{id}/availability',
    tag: 'BidScale',
    summary: 'Sửa giờ thật của nhân sự',
    description: 'Muốn thử số giờ khác mà không lưu thì dùng `hour_overrides` khi tối ưu.',
    role: 'BID_MANAGER',
    body: {
      schema: scale.AvailabilityPatch,
      example: { availability_id: ex.employee.availability[0]!.availability_id, allocated_hours: 25 },
    },
    response: { schema: scale.Employee, example: ex.employee },
    conflicts: { COMMITTED_EXCEEDS_ALLOCATED: 'Giờ đã cam kết vượt giờ phân bổ' },
  },
  {
    method: 'post',
    path: '/consolidation/analyze',
    tag: 'BidScale',
    summary: 'Tìm việc giống nhau giữa các gói',
    description: 'Giữ nguyên các nhóm đã duyệt, chỉ thay các nhóm đang chờ.',
    body: { schema: scale.AnalyzeBody, example: { bid_case_ids: ex.portfolio.selected.map((s) => s.bid_case_id) } },
    response: { schema: list(scale.Cluster), example: { items: [ex.cluster] } },
    conflicts: BID_NOT_DECIDED,
    worker: true,
  },
  {
    method: 'get',
    path: '/clusters',
    tag: 'BidScale',
    summary: 'Các nhóm chờ duyệt và đã duyệt',
    description: 'Nhóm đã duyệt mà dữ liệu đổi khiến không còn dùng chung được thì quay về PROPOSED.',
    response: { schema: list(scale.Cluster), example: { items: [ex.cluster] } },
  },
  {
    method: 'post',
    path: '/clusters/{id}/decision',
    tag: 'BidScale',
    summary: 'Duyệt hoặc từ chối dùng chung',
    role: 'BID_MANAGER',
    body: { schema: ReviewDecision, example: { decision: 'APPROVED' } },
    response: { schema: scale.Cluster, example: { ...ex.cluster, review_status: 'APPROVED' } },
    conflicts: {
      NOT_REUSABLE: 'Nhóm ở mức UNIQUE, phải làm riêng',
      ALREADY_DECIDED: 'Nhóm đã được quyết định',
    },
  },
  {
    method: 'get',
    path: '/workload-summary',
    tag: 'BidScale',
    summary: 'Giờ trước, sau và tiết kiệm',
    description: 'Tính trên mọi gói đang theo đuổi. Chỉ nhóm đã duyệt mới được tính là tiết kiệm.',
    response: { schema: scale.WorkloadSummary, example: ex.workload },
  },
  {
    method: 'post',
    path: '/portfolios/optimize',
    tag: 'BidScale',
    summary: 'Tối ưu và lưu phiên bản danh mục mới',
    description:
      'INFEASIBLE và UNKNOWN vẫn trả 201, với `selected` rỗng. Nghiệm được kiểm tra lại; sai thì trả 503 `WORKER_INVALID_RESULT` và không lưu.',
    status: 201,
    body: {
      schema: scale.OptimizeBody,
      example: { bid_case_ids: ex.portfolio.selected.map((s) => s.bid_case_id), use_sharing: true },
    },
    response: {
      schema: scale.PortfolioVersion,
      examples: { chon_ca_3_goi: ex.portfolio, thu_NV4_con_23_gio: ex.trialPortfolio },
    },
    conflicts: BID_NOT_DECIDED,
    worker: true,
  },
  {
    method: 'get',
    path: '/portfolio-versions',
    tag: 'BidScale',
    summary: 'Các phiên bản danh mục, mới nhất trước',
    response: { schema: list(scale.PortfolioSummary), example: { items: [ex.portfolioSummary] } },
  },
  {
    method: 'get',
    path: '/portfolio-versions/{id}',
    tag: 'BidScale',
    summary: 'Gói được chọn, bị loại và phân công',
    description: 'Danh sách phân công trong ví dụ được rút gọn.',
    response: { schema: scale.PortfolioVersion, example: ex.portfolio },
  },
  {
    method: 'post',
    path: '/portfolio-versions/{id}/decision',
    tag: 'BidScale',
    summary: 'Duyệt danh mục',
    description: 'Duyệt xong thì mỗi phân công có `assignment_id` và ở trạng thái PROPOSED. Danh mục đang áp dụng trước đó được thay, phân công của nó thành RELEASED.',
    role: 'APPROVER',
    body: { schema: ReviewDecision, example: { decision: 'APPROVED' } },
    response: { schema: scale.PortfolioVersion, example: ex.approvedPortfolio },
    conflicts: {
      TRIAL_PORTFOLIO: 'Danh mục chạy với giờ thử nghiệm, không duyệt được',
      NO_SOLUTION: 'Danh mục không có gói nào được chọn',
      STALE_INPUT: 'Giờ, công việc hoặc nhân sự đã đổi sau khi tối ưu, cần chạy lại',
      ALREADY_DECIDED: 'Danh mục đã được quyết định',
    },
  },
  {
    method: 'post',
    path: '/assignments/{id}/decision',
    tag: 'BidScale',
    summary: 'Duyệt phân công',
    role: 'BID_MANAGER',
    body: { schema: scale.AssignmentDecisionBody, example: { decision: 'APPROVED', row_version: 1 } },
    response: { schema: scale.PortfolioAssignment, example: ex.assignment },
    conflicts: {
      VERSION_CONFLICT: 'Người khác vừa sửa phân công này, cần tải lại',
      ALREADY_DECIDED: 'Phân công đã được quyết định',
    },
  },

  {
    method: 'post',
    path: '/assignments/{id}/reassign',
    tag: 'BidScale',
    summary: 'Đổi người phụ trách',
    description:
      'Phân công cũ thành `RELEASED`, trả về phân công mới ở `ASSIGNED`. Dùng được cả khi phân công đã bị từ chối. Gặp `ASSIGNMENT_WARNINGS` thì hiện `details.warnings` cho người dùng; họ vẫn muốn giao thì gửi lại với `accept_warnings: true`.',
    role: 'BID_MANAGER',
    body: { schema: scale.ReassignBody, example: { employee_id: ex.assignment.employee_id, reason: 'NV4 nghỉ phép', row_version: 1 } },
    status: 201,
    response: { schema: scale.PortfolioAssignment, example: { ...ex.assignment, status: 'ASSIGNED', is_manual: true, decision_reason: 'NV4 nghỉ phép' } },
    conflicts: {
      ASSIGNMENT_WARNINGS: 'Người mới quá giờ (`OVER_CAPACITY`) hoặc thiếu kỹ năng (`MISSING_SKILL`)',
      VERSION_CONFLICT: 'Người khác vừa sửa phân công này, cần tải lại',
      SAME_EMPLOYEE: 'Người này đang phụ trách rồi',
      ASSIGNMENT_RELEASED: 'Phân công đã thu hồi hoặc đã chuyển cho người khác',
    },
  },

  // ------------------------------------------------------------ BidWin
  {
    method: 'post',
    path: '/bid-cases/{id}/packages',
    tag: 'BidWin',
    summary: 'Tạo hoặc làm mới hồ sơ',
    description:
      'Tạo phiên bản mới ở DRAFT từ lượt đánh giá hiện hành. Phiên bản cũ chỉ còn để xem. Khi đã có hồ sơ, dữ liệu đổi làm nội dung khác đi thì hệ thống tự tạo phiên bản mới.',
    status: 201,
    response: { schema: win.PackageVersion, example: ex.packageVersion },
    conflicts: BID_NOT_DECIDED,
  },
  {
    method: 'get',
    path: '/bid-cases/{id}/packages/current',
    tag: 'BidWin',
    summary: 'Phiên bản hồ sơ mới nhất',
    description: '404 nếu gói chưa có hồ sơ.',
    response: { schema: win.PackageVersion, example: ex.packageVersion },
  },
  {
    method: 'get',
    path: '/package-versions/{id}',
    tag: 'BidWin',
    summary: 'Bảng đáp ứng và lỗi',
    response: {
      schema: win.PackageVersion,
      examples: { con_loi_nghiem_trong: ex.packageVersion, da_duyet: ex.approvedPackage },
    },
  },
  {
    method: 'post',
    path: '/package-versions/{id}/decision',
    tag: 'BidWin',
    summary: 'Duyệt hoặc từ chối hồ sơ',
    role: 'APPROVER',
    body: { schema: ReviewDecision, example: { decision: 'APPROVED' } },
    response: { schema: win.PackageVersion, example: ex.approvedPackage },
    conflicts: {
      CRITICAL_FINDINGS: 'Còn lỗi nghiêm trọng; `details.critical_count` là số lỗi',
      NOT_LATEST: 'Đã có phiên bản mới hơn',
      ALREADY_DECIDED: 'Phiên bản đã được quyết định',
      ...BID_NOT_DECIDED,
    },
  },
  {
    method: 'post',
    path: '/package-versions/{id}/ready',
    tag: 'BidWin',
    summary: 'Đánh dấu sẵn sàng nộp',
    response: { schema: win.PackageVersion, example: ex.readyPackage },
    conflicts: {
      NOT_APPROVED: 'Hồ sơ chưa được duyệt',
      CRITICAL_FINDINGS: 'Còn lỗi nghiêm trọng',
      NOT_LATEST: 'Đã có phiên bản mới hơn',
      ...BID_NOT_DECIDED,
    },
  },
  {
    method: 'get',
    path: '/package-versions/{id}/export.xlsx',
    tag: 'BidWin',
    summary: 'Xuất bảng đáp ứng',
  },

  // ------------------------------------------------------------ Chung
  {
    method: 'get',
    path: '/audit-log',
    tag: 'Chung',
    summary: 'Nhật ký: ai sửa gì, lúc nào',
    description:
      'Mới nhất đứng trước. Có cả thay đổi do hệ thống tự làm theo thao tác của người dùng, ví dụ đánh giá lại sau khi thay minh chứng. Không có thay đổi của job chạy nền.',
    query: AuditQuery,
    response: { schema: list(AuditEntry), example: { items: ex.auditEntries } },
  },
];

function errorResponse(description: string, code: string, message: string): ResponseConfig {
  return {
    description,
    content: { 'application/json': { schema: ApiError, example: { code, message, details: null } } },
  };
}

function responsesOf(e: Endpoint): Record<string, ResponseConfig> {
  const responses: Record<string, ResponseConfig> = {
    [e.status ?? 200]: {
      description: 'Thành công',
      content: e.response
        ? {
            'application/json': {
              schema: e.response.schema,
              ...(e.response.examples
                ? { examples: Object.fromEntries(Object.entries(e.response.examples).map(([k, value]) => [k, { value }])) }
                : { example: e.response.example }),
            },
          }
        : { [XLSX]: { schema: { type: 'string', contentMediaType: XLSX } } },
    },
    401: errorResponse('Chưa chọn người dùng', 'UNAUTHENTICATED', 'Chưa chọn người dùng hợp lệ'),
  };
  if (e.role) responses[403] = errorResponse(`Cần vai trò ${e.role}`, 'FORBIDDEN', 'Người dùng không có quyền thực hiện việc này');
  if (e.path.includes('{id}')) responses[404] = errorResponse('Không tìm thấy', 'NOT_FOUND', 'Không tìm thấy');
  if (e.conflicts) {
    const all = Object.entries(e.conflicts);
    const description = all.map(([code, meaning]) => `- \`${code}\`: ${meaning}`).join('\n');
    responses[409] = errorResponse(description, ...all[0]!);
  }
  if (e.body || e.query || e.path.includes('{id}')) {
    responses[422] = errorResponse('Sai đầu vào; `details` liệt kê từng trường', 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ');
  }
  if (e.worker) responses[503] = errorResponse('Worker AI không sẵn sàng hoặc quá hạn', 'WORKER_UNAVAILABLE', 'Worker AI chưa sẵn sàng');
  return responses;
}

export function buildOpenApi() {
  const registry = new OpenAPIRegistry();
  const demoUser = registry.registerComponent('securitySchemes', 'DemoUser', {
    type: 'apiKey',
    in: 'header',
    name: 'X-Demo-User',
    description: '`user_id` lấy từ `GET /demo-users`. Chỉ để minh họa, không phải bảo mật.',
  });
  for (const e of endpoints) {
    const notes = [e.description, e.role && `Vai trò: **${e.role}**.`].filter(Boolean).join('\n\n');
    registry.registerPath({
      method: e.method,
      path: e.path,
      tags: [e.tag],
      summary: e.summary,
      ...(notes && { description: notes }),
      security: [{ [demoUser.name]: [] }],
      request: {
        ...(e.path.includes('{id}') && { params: idParams }),
        ...(e.query && { query: e.query }),
        ...(e.body && {
          body: { required: true, content: { [e.body.form ? 'multipart/form-data' : 'application/json']: { schema: e.body.schema, example: e.body.example } } },
        }),
      },
      responses: responsesOf(e),
    });
  }
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'BidScale AI API',
      version: '0.1.0',
      description:
        'Hợp đồng API giai đoạn 1–4. Giờ công là số thập phân tính bằng giờ. Lỗi luôn có dạng `{ code, message, details }`. Ngoài các API dưới đây còn có `GET /demo-users` và `GET /me`, xem backend/README.md.',
    },
    servers: [{ url: 'http://localhost:3000/api/v1' }],
  });
}
