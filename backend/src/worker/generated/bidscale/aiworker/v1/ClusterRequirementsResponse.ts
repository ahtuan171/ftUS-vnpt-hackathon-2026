// Original file: ../proto/ai_worker.proto

import type { RequirementCluster as _bidscale_aiworker_v1_RequirementCluster, RequirementCluster__Output as _bidscale_aiworker_v1_RequirementCluster__Output } from '../../../bidscale/aiworker/v1/RequirementCluster.ts';
import type { AIUsageMetrics as _bidscale_aiworker_v1_AIUsageMetrics, AIUsageMetrics__Output as _bidscale_aiworker_v1_AIUsageMetrics__Output } from '../../../bidscale/aiworker/v1/AIUsageMetrics.ts';

export interface ClusterRequirementsResponse {
  'clusters'?: (_bidscale_aiworker_v1_RequirementCluster)[];
  'usage'?: (_bidscale_aiworker_v1_AIUsageMetrics | null);
}

export interface ClusterRequirementsResponse__Output {
  'clusters': (_bidscale_aiworker_v1_RequirementCluster__Output)[];
  'usage': (_bidscale_aiworker_v1_AIUsageMetrics__Output | null);
}
