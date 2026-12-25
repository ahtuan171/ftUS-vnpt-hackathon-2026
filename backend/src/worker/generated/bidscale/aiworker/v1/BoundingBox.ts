// Original file: ../proto/ai_worker.proto


export interface BoundingBox {
  'x1'?: (number | string);
  'y1'?: (number | string);
  'x2'?: (number | string);
  'y2'?: (number | string);
}

export interface BoundingBox__Output {
  'x1': (number);
  'y1': (number);
  'x2': (number);
  'y2': (number);
}
