// Original file: ../proto/ai_worker.proto

import type { SkillRequirement as _bidscale_aiworker_v1_SkillRequirement, SkillRequirement__Output as _bidscale_aiworker_v1_SkillRequirement__Output } from '../../../bidscale/aiworker/v1/SkillRequirement.ts';
import type { TaskUse as _bidscale_aiworker_v1_TaskUse, TaskUse__Output as _bidscale_aiworker_v1_TaskUse__Output } from '../../../bidscale/aiworker/v1/TaskUse.ts';

export interface Task {
  'task_id'?: (string);
  'work_minutes'?: (number);
  'skills'?: (_bidscale_aiworker_v1_SkillRequirement)[];
  'uses'?: (_bidscale_aiworker_v1_TaskUse)[];
}

export interface Task__Output {
  'task_id': (string);
  'work_minutes': (number);
  'skills': (_bidscale_aiworker_v1_SkillRequirement__Output)[];
  'uses': (_bidscale_aiworker_v1_TaskUse__Output)[];
}
