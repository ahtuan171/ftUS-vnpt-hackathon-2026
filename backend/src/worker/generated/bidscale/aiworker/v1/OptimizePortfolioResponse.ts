// Original file: ../proto/ai_worker.proto

import type { SolverStatus as _bidscale_aiworker_v1_SolverStatus, SolverStatus__Output as _bidscale_aiworker_v1_SolverStatus__Output } from '../../../bidscale/aiworker/v1/SolverStatus.ts';
import type { ExcludedBidCase as _bidscale_aiworker_v1_ExcludedBidCase, ExcludedBidCase__Output as _bidscale_aiworker_v1_ExcludedBidCase__Output } from '../../../bidscale/aiworker/v1/ExcludedBidCase.ts';
import type { Assignment as _bidscale_aiworker_v1_Assignment, Assignment__Output as _bidscale_aiworker_v1_Assignment__Output } from '../../../bidscale/aiworker/v1/Assignment.ts';

export interface OptimizePortfolioResponse {
  'status'?: (_bidscale_aiworker_v1_SolverStatus);
  'selected_bid_case_ids'?: (string)[];
  'excluded'?: (_bidscale_aiworker_v1_ExcludedBidCase)[];
  'assignments'?: (_bidscale_aiworker_v1_Assignment)[];
  'total_minutes'?: (number);
  'solve_ms'?: (number);
}

export interface OptimizePortfolioResponse__Output {
  'status': (_bidscale_aiworker_v1_SolverStatus__Output);
  'selected_bid_case_ids': (string)[];
  'excluded': (_bidscale_aiworker_v1_ExcludedBidCase__Output)[];
  'assignments': (_bidscale_aiworker_v1_Assignment__Output)[];
  'total_minutes': (number);
  'solve_ms': (number);
}
