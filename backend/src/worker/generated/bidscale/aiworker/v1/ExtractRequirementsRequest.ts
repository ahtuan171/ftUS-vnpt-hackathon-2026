// Original file: ../proto/ai_worker.proto

import type { JobMetadata as _bidscale_aiworker_v1_JobMetadata, JobMetadata__Output as _bidscale_aiworker_v1_JobMetadata__Output } from '../../../bidscale/aiworker/v1/JobMetadata.ts';
import type { PageTexts as _bidscale_aiworker_v1_PageTexts, PageTexts__Output as _bidscale_aiworker_v1_PageTexts__Output } from '../../../bidscale/aiworker/v1/PageTexts.ts';

export interface ExtractRequirementsRequest {
  'meta'?: (_bidscale_aiworker_v1_JobMetadata | null);
  'pdf'?: (Buffer | Uint8Array | string);
  'page_texts'?: (_bidscale_aiworker_v1_PageTexts | null);
  'source'?: "pdf"|"page_texts";
}

export interface ExtractRequirementsRequest__Output {
  'meta': (_bidscale_aiworker_v1_JobMetadata__Output | null);
  'pdf'?: (Buffer);
  'page_texts'?: (_bidscale_aiworker_v1_PageTexts__Output | null);
  'source'?: "pdf"|"page_texts";
}
