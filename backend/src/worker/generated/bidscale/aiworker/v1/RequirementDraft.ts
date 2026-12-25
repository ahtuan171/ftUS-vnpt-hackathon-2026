// Original file: ../proto/ai_worker.proto

import type { RequirementCategory as _bidscale_aiworker_v1_RequirementCategory, RequirementCategory__Output as _bidscale_aiworker_v1_RequirementCategory__Output } from '../../../bidscale/aiworker/v1/RequirementCategory.ts';
import type { MandatoryStatus as _bidscale_aiworker_v1_MandatoryStatus, MandatoryStatus__Output as _bidscale_aiworker_v1_MandatoryStatus__Output } from '../../../bidscale/aiworker/v1/MandatoryStatus.ts';
import type { Constraint as _bidscale_aiworker_v1_Constraint, Constraint__Output as _bidscale_aiworker_v1_Constraint__Output } from '../../../bidscale/aiworker/v1/Constraint.ts';
import type { BoundingBox as _bidscale_aiworker_v1_BoundingBox, BoundingBox__Output as _bidscale_aiworker_v1_BoundingBox__Output } from '../../../bidscale/aiworker/v1/BoundingBox.ts';

export interface RequirementDraft {
  'text'?: (string);
  'category'?: (_bidscale_aiworker_v1_RequirementCategory);
  'mandatory_status'?: (_bidscale_aiworker_v1_MandatoryStatus);
  'constraint'?: (_bidscale_aiworker_v1_Constraint | null);
  'page_no'?: (number);
  'source_quote'?: (string);
  'bbox'?: (_bidscale_aiworker_v1_BoundingBox | null);
  'needs_review'?: (boolean);
}

export interface RequirementDraft__Output {
  'text': (string);
  'category': (_bidscale_aiworker_v1_RequirementCategory__Output);
  'mandatory_status': (_bidscale_aiworker_v1_MandatoryStatus__Output);
  'constraint': (_bidscale_aiworker_v1_Constraint__Output | null);
  'page_no': (number);
  'source_quote': (string);
  'bbox': (_bidscale_aiworker_v1_BoundingBox__Output | null);
  'needs_review': (boolean);
}
