// Original file: ../proto/ai_worker.proto

import type { Requirement as _bidscale_aiworker_v1_Requirement, Requirement__Output as _bidscale_aiworker_v1_Requirement__Output } from '../../../bidscale/aiworker/v1/Requirement.ts';

export interface ClusterItem {
  'item_id'?: (string);
  'bid_case_id'?: (string);
  'requirement'?: (_bidscale_aiworker_v1_Requirement | null);
}

export interface ClusterItem__Output {
  'item_id': (string);
  'bid_case_id': (string);
  'requirement': (_bidscale_aiworker_v1_Requirement__Output | null);
}
