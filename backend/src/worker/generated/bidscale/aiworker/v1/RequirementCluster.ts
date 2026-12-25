// Original file: ../proto/ai_worker.proto

import type { ClusterMember as _bidscale_aiworker_v1_ClusterMember, ClusterMember__Output as _bidscale_aiworker_v1_ClusterMember__Output } from '../../../bidscale/aiworker/v1/ClusterMember.ts';

export interface RequirementCluster {
  'label'?: (string);
  'reason'?: (string);
  'members'?: (_bidscale_aiworker_v1_ClusterMember)[];
}

export interface RequirementCluster__Output {
  'label': (string);
  'reason': (string);
  'members': (_bidscale_aiworker_v1_ClusterMember__Output)[];
}
