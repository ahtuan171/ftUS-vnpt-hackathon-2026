// Original file: ../proto/ai_worker.proto


export interface MatchCandidate {
  'requirement_id'?: (string);
  'capability_id'?: (string);
  'score'?: (number | string);
  'reason'?: (string);
}

export interface MatchCandidate__Output {
  'requirement_id': (string);
  'capability_id': (string);
  'score': (number);
  'reason': (string);
}
