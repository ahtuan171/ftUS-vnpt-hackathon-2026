// Original file: ../proto/ai_worker.proto

import type { WindowMinutes as _bidscale_aiworker_v1_WindowMinutes, WindowMinutes__Output as _bidscale_aiworker_v1_WindowMinutes__Output } from '../../../bidscale/aiworker/v1/WindowMinutes.ts';

export interface Assignment {
  'task_id'?: (string);
  'review_bid_case_id'?: (string);
  'employee_id'?: (string);
  'windows'?: (_bidscale_aiworker_v1_WindowMinutes)[];
}

export interface Assignment__Output {
  'task_id': (string);
  'review_bid_case_id': (string);
  'employee_id': (string);
  'windows': (_bidscale_aiworker_v1_WindowMinutes__Output)[];
}
