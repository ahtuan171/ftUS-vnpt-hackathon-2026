// Original file: ../proto/ai_worker.proto

import type { JobMetadata as _bidscale_aiworker_v1_JobMetadata, JobMetadata__Output as _bidscale_aiworker_v1_JobMetadata__Output } from '../../../bidscale/aiworker/v1/JobMetadata.ts';
import type { ClusterItem as _bidscale_aiworker_v1_ClusterItem, ClusterItem__Output as _bidscale_aiworker_v1_ClusterItem__Output } from '../../../bidscale/aiworker/v1/ClusterItem.ts';

export interface ClusterRequirementsRequest {
  'meta'?: (_bidscale_aiworker_v1_JobMetadata | null);
  'items'?: (_bidscale_aiworker_v1_ClusterItem)[];
  'min_similarity'?: (number | string);
}

export interface ClusterRequirementsRequest__Output {
  'meta': (_bidscale_aiworker_v1_JobMetadata__Output | null);
  'items': (_bidscale_aiworker_v1_ClusterItem__Output)[];
  'min_similarity': (number);
}
