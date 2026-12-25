// Original file: ../proto/ai_worker.proto

import type { ConstraintOperator as _bidscale_aiworker_v1_ConstraintOperator, ConstraintOperator__Output as _bidscale_aiworker_v1_ConstraintOperator__Output } from '../../../bidscale/aiworker/v1/ConstraintOperator.ts';

export interface Constraint {
  'attribute'?: (string);
  'operator'?: (_bidscale_aiworker_v1_ConstraintOperator);
  'value'?: (number | string);
  'unit'?: (string);
  '_value'?: "value";
}

export interface Constraint__Output {
  'attribute': (string);
  'operator': (_bidscale_aiworker_v1_ConstraintOperator__Output);
  'value'?: (number);
  'unit': (string);
  '_value'?: "value";
}
