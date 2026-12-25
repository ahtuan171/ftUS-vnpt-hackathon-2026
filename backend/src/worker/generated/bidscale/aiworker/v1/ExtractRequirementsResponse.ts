// Original file: ../proto/ai_worker.proto

import type { RequirementDraft as _bidscale_aiworker_v1_RequirementDraft, RequirementDraft__Output as _bidscale_aiworker_v1_RequirementDraft__Output } from '../../../bidscale/aiworker/v1/RequirementDraft.ts';
import type { AIUsageMetrics as _bidscale_aiworker_v1_AIUsageMetrics, AIUsageMetrics__Output as _bidscale_aiworker_v1_AIUsageMetrics__Output } from '../../../bidscale/aiworker/v1/AIUsageMetrics.ts';

export interface ExtractRequirementsResponse {
  'requirements'?: (_bidscale_aiworker_v1_RequirementDraft)[];
  'submission_deadline'?: (string);
  'page_count'?: (number);
  'usage'?: (_bidscale_aiworker_v1_AIUsageMetrics | null);
  '_submission_deadline'?: "submission_deadline";
}

export interface ExtractRequirementsResponse__Output {
  'requirements': (_bidscale_aiworker_v1_RequirementDraft__Output)[];
  'submission_deadline'?: (string);
  'page_count': (number);
  'usage': (_bidscale_aiworker_v1_AIUsageMetrics__Output | null);
  '_submission_deadline'?: "submission_deadline";
}
