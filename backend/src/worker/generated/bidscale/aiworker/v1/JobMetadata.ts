// Original file: ../proto/ai_worker.proto


export interface JobMetadata {
  'request_id'?: (string);
  'tenant_id'?: (string);
  'idempotency_key'?: (string);
}

export interface JobMetadata__Output {
  'request_id': (string);
  'tenant_id': (string);
  'idempotency_key': (string);
}
