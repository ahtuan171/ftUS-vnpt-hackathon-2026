// Original file: ../proto/ai_worker.proto

import type { EmployeeSkill as _bidscale_aiworker_v1_EmployeeSkill, EmployeeSkill__Output as _bidscale_aiworker_v1_EmployeeSkill__Output } from '../../../bidscale/aiworker/v1/EmployeeSkill.ts';
import type { AvailabilityWindow as _bidscale_aiworker_v1_AvailabilityWindow, AvailabilityWindow__Output as _bidscale_aiworker_v1_AvailabilityWindow__Output } from '../../../bidscale/aiworker/v1/AvailabilityWindow.ts';

export interface Employee {
  'employee_id'?: (string);
  'skills'?: (_bidscale_aiworker_v1_EmployeeSkill)[];
  'windows'?: (_bidscale_aiworker_v1_AvailabilityWindow)[];
}

export interface Employee__Output {
  'employee_id': (string);
  'skills': (_bidscale_aiworker_v1_EmployeeSkill__Output)[];
  'windows': (_bidscale_aiworker_v1_AvailabilityWindow__Output)[];
}
