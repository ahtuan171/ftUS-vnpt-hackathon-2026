// Original file: ../proto/ai_worker.proto


export interface AvailabilityWindow {
  'window_id'?: (string);
  'start'?: (string);
  'end'?: (string);
  'available_minutes'?: (number);
}

export interface AvailabilityWindow__Output {
  'window_id': (string);
  'start': (string);
  'end': (string);
  'available_minutes': (number);
}
