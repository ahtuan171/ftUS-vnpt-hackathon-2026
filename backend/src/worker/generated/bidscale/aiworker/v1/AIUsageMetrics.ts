// Original file: ../proto/ai_worker.proto


export interface AIUsageMetrics {
  'provider'?: (string);
  'model_version'?: (string);
  'prompt_version'?: (string);
  'input_tokens'?: (number);
  'output_tokens'?: (number);
  'latency_ms'?: (number);
  'estimated_cost_usd'?: (number | string);
}

export interface AIUsageMetrics__Output {
  'provider': (string);
  'model_version': (string);
  'prompt_version': (string);
  'input_tokens': (number);
  'output_tokens': (number);
  'latency_ms': (number);
  'estimated_cost_usd': (number);
}
