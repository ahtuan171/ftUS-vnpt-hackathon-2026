// Original file: ../proto/ai_worker.proto

import type { CapabilityAttribute as _bidscale_aiworker_v1_CapabilityAttribute, CapabilityAttribute__Output as _bidscale_aiworker_v1_CapabilityAttribute__Output } from '../../../bidscale/aiworker/v1/CapabilityAttribute.ts';

export interface Capability {
  'capability_id'?: (string);
  'name'?: (string);
  'description'?: (string);
  'attributes'?: (_bidscale_aiworker_v1_CapabilityAttribute)[];
}

export interface Capability__Output {
  'capability_id': (string);
  'name': (string);
  'description': (string);
  'attributes': (_bidscale_aiworker_v1_CapabilityAttribute__Output)[];
}
