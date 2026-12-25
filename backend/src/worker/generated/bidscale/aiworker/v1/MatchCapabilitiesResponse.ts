// Original file: ../proto/ai_worker.proto

import type { MatchCandidate as _bidscale_aiworker_v1_MatchCandidate, MatchCandidate__Output as _bidscale_aiworker_v1_MatchCandidate__Output } from '../../../bidscale/aiworker/v1/MatchCandidate.ts';
import type { AIUsageMetrics as _bidscale_aiworker_v1_AIUsageMetrics, AIUsageMetrics__Output as _bidscale_aiworker_v1_AIUsageMetrics__Output } from '../../../bidscale/aiworker/v1/AIUsageMetrics.ts';

export interface MatchCapabilitiesResponse {
  'candidates'?: (_bidscale_aiworker_v1_MatchCandidate)[];
  'usage'?: (_bidscale_aiworker_v1_AIUsageMetrics | null);
}

export interface MatchCapabilitiesResponse__Output {
  'candidates': (_bidscale_aiworker_v1_MatchCandidate__Output)[];
  'usage': (_bidscale_aiworker_v1_AIUsageMetrics__Output | null);
}
