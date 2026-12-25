// Original file: ../proto/ai_worker.proto


export interface CapabilityAttribute {
  'attribute'?: (string);
  'value'?: (number | string);
  'unit'?: (string);
  '_value'?: "value";
}

export interface CapabilityAttribute__Output {
  'attribute': (string);
  'value'?: (number);
  'unit': (string);
  '_value'?: "value";
}
