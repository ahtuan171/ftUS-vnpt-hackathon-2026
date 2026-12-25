// Original file: ../proto/ai_worker.proto

import type { JobMetadata as _bidscale_aiworker_v1_JobMetadata, JobMetadata__Output as _bidscale_aiworker_v1_JobMetadata__Output } from '../../../bidscale/aiworker/v1/JobMetadata.ts';
import type { BidCase as _bidscale_aiworker_v1_BidCase, BidCase__Output as _bidscale_aiworker_v1_BidCase__Output } from '../../../bidscale/aiworker/v1/BidCase.ts';
import type { Task as _bidscale_aiworker_v1_Task, Task__Output as _bidscale_aiworker_v1_Task__Output } from '../../../bidscale/aiworker/v1/Task.ts';
import type { Employee as _bidscale_aiworker_v1_Employee, Employee__Output as _bidscale_aiworker_v1_Employee__Output } from '../../../bidscale/aiworker/v1/Employee.ts';

export interface OptimizePortfolioRequest {
  'meta'?: (_bidscale_aiworker_v1_JobMetadata | null);
  'bid_cases'?: (_bidscale_aiworker_v1_BidCase)[];
  'tasks'?: (_bidscale_aiworker_v1_Task)[];
  'employees'?: (_bidscale_aiworker_v1_Employee)[];
  'time_limit_seconds'?: (number);
}

export interface OptimizePortfolioRequest__Output {
  'meta': (_bidscale_aiworker_v1_JobMetadata__Output | null);
  'bid_cases': (_bidscale_aiworker_v1_BidCase__Output)[];
  'tasks': (_bidscale_aiworker_v1_Task__Output)[];
  'employees': (_bidscale_aiworker_v1_Employee__Output)[];
  'time_limit_seconds': (number);
}
