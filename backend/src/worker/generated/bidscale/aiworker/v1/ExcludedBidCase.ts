// Original file: ../proto/ai_worker.proto

import type { SkillShortage as _bidscale_aiworker_v1_SkillShortage, SkillShortage__Output as _bidscale_aiworker_v1_SkillShortage__Output } from '../../../bidscale/aiworker/v1/SkillShortage.ts';

export interface ExcludedBidCase {
  'bid_case_id'?: (string);
  'shortages'?: (_bidscale_aiworker_v1_SkillShortage)[];
  'reason'?: (string);
}

export interface ExcludedBidCase__Output {
  'bid_case_id': (string);
  'shortages': (_bidscale_aiworker_v1_SkillShortage__Output)[];
  'reason': (string);
}
