import { z } from 'zod';
import { CapabilityEvidence, QualificationStatus, Requirement } from './bidexpand.ts';
import { Decision, id, timestamp } from './common.ts';

export const Finding = z
  .object({
    finding_id: id,
    severity: z.enum(['CRITICAL', 'WARNING', 'INFO']),
    requirement_id: id.nullable(),
    description: z.string(),
    suggested_fix: z.string().nullable(),
  })
  .meta({ id: 'Finding' });

export const PackageVersion = z
  .object({
    package_version_id: id,
    bid_case_id: id,
    version_no: z.number().int(),
    review_status: z.enum(['DRAFT', 'APPROVED', 'REJECTED', 'READY_FOR_SUBMISSION']),
    is_latest: z.boolean().meta({ description: 'false: đã có phiên bản mới hơn, chỉ xem' }),
    created_at: timestamp,
    critical_count: z.number().int().meta({ description: 'Lớn hơn 0 thì không duyệt được' }),
    warning_count: z.number().int(),
    decision: Decision.nullable(),
    rows: z.array(
      z.object({
        row_id: id,
        requirement: Requirement,
        proposed_value: z.string().nullable(),
        compliance_status: QualificationStatus,
        evidence: z.array(CapabilityEvidence),
      }),
    ),
    findings: z.array(Finding),
  })
  .meta({ id: 'PackageVersion' });
