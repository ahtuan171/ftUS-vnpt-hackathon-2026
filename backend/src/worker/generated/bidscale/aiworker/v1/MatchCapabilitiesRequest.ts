// Original file: ../proto/ai_worker.proto

import type { JobMetadata as _bidscale_aiworker_v1_JobMetadata, JobMetadata__Output as _bidscale_aiworker_v1_JobMetadata__Output } from '../../../bidscale/aiworker/v1/JobMetadata.ts';
import type { Requirement as _bidscale_aiworker_v1_Requirement, Requirement__Output as _bidscale_aiworker_v1_Requirement__Output } from '../../../bidscale/aiworker/v1/Requirement.ts';
import type { Capability as _bidscale_aiworker_v1_Capability, Capability__Output as _bidscale_aiworker_v1_Capability__Output } from '../../../bidscale/aiworker/v1/Capability.ts';

export interface MatchCapabilitiesRequest {
  'meta'?: (_bidscale_aiworker_v1_JobMetadata | null);
  'requirements'?: (_bidscale_aiworker_v1_Requirement)[];
  'capabilities'?: (_bidscale_aiworker_v1_Capability)[];
  'max_candidates'?: (number);
}

export interface MatchCapabilitiesRequest__Output {
  'meta': (_bidscale_aiworker_v1_JobMetadata__Output | null);
  'requirements': (_bidscale_aiworker_v1_Requirement__Output)[];
  'capabilities': (_bidscale_aiworker_v1_Capability__Output)[];
  'max_candidates': (number);
}
