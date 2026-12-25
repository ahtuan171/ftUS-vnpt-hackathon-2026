import type { z } from 'zod';
import type { Requirement } from '../contracts/bidexpand.ts';
import type { Requirement as WorkerRequirement } from './generated/bidscale/aiworker/v1/Requirement.ts';

/** Yêu cầu trong API đổi sang dạng gửi worker. */
export function toWorkerRequirement(r: z.output<typeof Requirement>): WorkerRequirement {
  const { attribute, operator, value, unit } = r.constraint;
  return {
    requirement_id: r.requirement_id,
    text: r.requirement_text,
    category: `REQUIREMENT_CATEGORY_${r.category}`,
    constraint: {
      attribute: attribute ?? '',
      operator: operator ? `CONSTRAINT_OPERATOR_${operator}` : 'CONSTRAINT_OPERATOR_UNSPECIFIED',
      unit: unit ?? '',
      ...(value !== null && { value }),
    },
  };
}
