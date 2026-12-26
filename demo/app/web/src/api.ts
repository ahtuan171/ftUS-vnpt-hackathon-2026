export type Status = "MET" | "NOT_MET" | "UNVERIFIED";

export interface Tender {
  id: string; name: string; deadline: string; priority: number; is_synthetic: boolean;
  requirement_count: number; mandatory_count: number;
}
export interface Requirement {
  id: string; tender_id: string; text: string; type: string; attribute: string;
  operator: "gte" | "lte" | "eq" | "exists"; value: number | null; unit: string | null;
  mandatory: boolean; page: number | null; quote: string | null; document: string; needs_review: boolean;
}
export interface Evidence {
  id: string; name: string; value: number | null; unit: string | null;
  valid_until: string | null; source: string;
}
export interface MatchRow {
  requirement: Requirement; evidence: Evidence | null; status: Status; reason: string;
}
export interface Assessment {
  tender_id: string; counts: Record<Status, number>; recommendation: string; rows: MatchRow[];
}
export interface Staff { id: string; role: string; skills: string[]; hours: number }
export interface Task {
  id: string; name: string; tender_ids: string[]; skill: string;
  minutes: number; review_minutes: number; shared: boolean;
}
export interface TaskSummary { tasks: Task[]; baseline_minutes: number; shared_minutes: number }
export interface Portfolio {
  status: string; solve_ms: number; selected: string[];
  excluded: { tender_id: string; reason: string }[];
  assignments: { id: string; name: string; kind: "shared" | "review" | "own"; tender_ids: string[]; staff_id: string; minutes: number }[];
  staff_load: { staff_id: string; capacity_minutes: number; used_minutes: number }[];
  baseline_minutes: number; optimized_minutes: number;
}
export interface Compliance {
  rows: MatchRow[];
  issues: { requirement_id: string; severity: "CRITICAL" | "WARNING"; description: string; fix: string; renewable_evidence_id: string | null }[];
  critical_count: number;
  package: { status: "DRAFT" | "READY" | "APPROVED"; approver: string | null };
}

export interface GapTask {
  id: string; name: string; tender_ids: string[]; stream: string; route: "AI" | "HUMAN"; route_reason: string;
  missing_info: string[]; candidate_staff_ids: string[]; draft_error?: string;
  draft?: { text: string; unverified_numbers: number[]; unknown_evidence_ids: string[] };
}
export interface Triage { tasks: GapTask[] | null }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : `Lỗi máy chủ (${res.status})`);
  }
  return res.json();
}

const post = <T>(path: string, body: unknown = {}) =>
  request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const api = {
  tenders: () => request<Tender[]>("/tenders"),
  requirements: () => request<Requirement[]>("/requirements"),
  assessment: (id: string) => request<Assessment>(`/assessment?tender_id=${id}`),
  staff: () => request<Staff[]>("/staff"),
  tasks: () => request<TaskSummary>("/tasks"),
  optimize: (sharing: boolean, staff_hours: Record<string, number>) =>
    post<Portfolio>("/optimize", { sharing, staff_hours }),
  compliance: (id: string) => request<Compliance>(`/compliance?tender_id=${id}`),
  triage: (id: string) => request<Triage>(`/tenders/${id}/triage`),
  runTriage: (id: string) => post<Triage>(`/tenders/${id}/triage`),
  renew: (id: string, valid_until: string) => post(`/evidence/${id}/renew`, { valid_until }),
  ready: (id: string) => post(`/tenders/${id}/ready`),
  approve: (id: string, approver: string) => post(`/tenders/${id}/approve`, { approver }),
  reset: () => post("/reset"),
  exportUrl: (id: string) => `/api/export?tender_id=${id}`,
  upload: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<Requirement[]>(`/tenders/${id}/extract`, { method: "POST", body: form });
  },
};
