// Original file: ../proto/ai_worker.proto

import type { RequirementCategory as _bidscale_aiworker_v1_RequirementCategory, RequirementCategory__Output as _bidscale_aiworker_v1_RequirementCategory__Output } from '../../../bidscale/aiworker/v1/RequirementCategory.ts';
import type { Constraint as _bidscale_aiworker_v1_Constraint, Constraint__Output as _bidscale_aiworker_v1_Constraint__Output } from '../../../bidscale/aiworker/v1/Constraint.ts';

export interface Requirement {
  'requirement_id'?: (string);
  'text'?: (string);
  'category'?: (_bidscale_aiworker_v1_RequirementCategory);
  'constraint'?: (_bidscale_aiworker_v1_Constraint | null);
}

export interface Requirement__Output {
  'requirement_id': (string);
  'text': (string);
  'category': (_bidscale_aiworker_v1_RequirementCategory__Output);
  'constraint': (_bidscale_aiworker_v1_Constraint__Output | null);
}
