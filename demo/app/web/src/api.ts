import { TEXT } from "./text";

export type Status = "MET" | "NOT_MET" | "UNVERIFIED";

export interface Tender {
  id: string; name: string; deadline: string; priority: number; is_synthetic: boolean;
  requirement_count: number; mandatory_count: number; code?: string | null; description?: string | null; source_url?: string | null;
}
export interface Requirement {
  id: string; tender_id: string; text: string; type: string; attribute: string;
  operator: "gte" | "lte" | "eq" | "exists"; value: number | null; unit: string | null;
  mandatory: boolean; page: number | null; quote: string | null; document: string; needs_review: boolean;
  file_id: string | null; origin: "sample" | "ai" | "rules"; quote_verified?: boolean; edited?: boolean;
}
export interface Evidence {
  id: string; type: string; attribute: string | null; name: string; value: number | null; unit: string | null;
  valid_until: string | null; source: string; file_id: string | null; confirmed: boolean; origin: "sample" | "user";
}
export type EvidenceInput = Pick<Evidence, "name" | "type" | "attribute" | "value" | "unit" | "valid_until">;
export interface MatchRow {
  requirement: Requirement; evidence: Evidence | null; status: Status; reason: string; review: "confirmed" | "rejected" | null;
}
export interface Assessment {
  tender_id: string; counts: Record<Status, number>; recommendation: string; rows: MatchRow[];
}
export interface Company { name: string; evidence: Evidence[] }
export interface Staff { id: string; role: string; skills: string[]; hours: number }
export interface Task {
  id: string; name: string; tender_ids: string[]; skill: string;
  minutes: number; review_minutes: number; shared: boolean;
}
export interface TaskSummary { tasks: Task[]; baseline_minutes: number; shared_minutes: number }
export interface Portfolio {
  status: string; solve_ms: number; selected: string[];
  excluded: { tender_id: string; skill: string | null; need_minutes: number | null; have_minutes: number | null; reason: string }[];
  assignments: { id: string; name: string; kind: "shared" | "review" | "own"; tender_ids: string[]; staff_id: string; skill: string; minutes: number }[];
  staff_load: { staff_id: string; capacity_minutes: number; used_minutes: number }[];
  baseline_minutes: number; optimized_minutes: number;
}
export interface StoredFile { id: string; name: string; size: number; pages: number | null; tender_id: string | null; sample: boolean }
export type StageStatus = "pending" | "done" | "attention" | "failed" | "skipped";
export type StageKey = "ingest" | "text" | "classify" | "extract" | "match" | "comply" | "risk" | "resource";
export interface Run {
  id: string; tender_id: string; files: string[]; sample: boolean; status: "running" | "done" | "attention" | "failed";
  started_at: string; finished_at: string | null;
  stats: { files: number; pages: number | null; requirements: number | null; matched: number | null };
  stages: { key: StageKey; status: StageStatus; by: "code" | "ai" | "sample" | "rules" | "solver" | null; detail: string | null }[];
}
export interface AiStatus { connected: boolean; model: string | null; saved: number }
export interface ReuseGroup {
  id: string; name: string; tender_ids: string[]; requirement_ids: string[]; reasons: string[]; differences: string[];
  counted: boolean; separate_minutes?: number; shared_minutes?: number; // chỉ có khi việc nằm trong định mức giờ
}
export interface Reuse { by: "ai" | "rules"; note: string; groups: ReuseGroup[]; applied: string[] | null; tender_ids: string[] }
export interface GapTask {
  id: string; name: string; expected_output: string; stream: string; gap_ids: string[]; mandatory: boolean; missing_info: string[];
  route: "AI" | "HUMAN"; route_reason: string; staff_ids: string[];
  draft: { text: string; unverified_numbers: number[] } | null; draft_error: string | null;
}
export interface Triage { by: "ai" | "rules"; note: string; tasks: GapTask[] }
export interface Activity { kind: string; tender_id: string | null; text: string; at: string }
export interface Answer {
  lines: string[]; sources: { kind: "requirement" | "evidence"; id: string; label: string }[]; followups: string[]; understood: boolean;
}
export interface Compliance {
  rows: MatchRow[];
  issues: { requirement_id: string; severity: "CRITICAL" | "WARNING"; description: string; fix: string; renewable_evidence_id: string | null }[];
  critical_count: number;
  package: { status: "DRAFT" | "READY" | "APPROVED"; approver: string | null };
}

export type Level = "high" | "medium" | "low";
export interface Notice {
  source: "world_bank" | "csv"; source_id: string; code: string | null; title: string; buyer: string | null; country: string | null;
  kind: "goods" | "works" | "consulting" | "services" | null; language: string | null; budget: string | null;
  published: string | null; deadline: string; url: string | null; summary: string | null; first_seen: string;
  changes: { field: string; old: string | null; new: string | null }[]; is_new: boolean; tracked_as: string | null;
  level: Level; reasons: { ok: boolean; text: string }[];
}
export interface DiscoveryProfile { products: string[]; related: string[]; markets: string[] }
export interface Discovery {
  items: Notice[]; profile: DiscoveryProfile; last_success: string | null; syncing: boolean;
  last_sync: { at: string; ok: boolean; error: string | null } | null;
}
export interface Imported { added: number; changed: number; total: number; expired: number }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.detail === "string" ? body.detail : TEXT.serverError(res.status));
  }
  return res.json();
}

const post = <T>(path: string, body: unknown = {}, method = "POST") =>
  request<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const api = {
  tenders: () => request<Tender[]>("/tenders"),
  company: () => request<Company>("/company"),
  assessment: (id: string) => request<Assessment>(`/assessment?tender_id=${id}`),
  staff: () => request<Staff[]>("/staff"),
  tasks: () => request<TaskSummary>("/tasks"),
  optimize: (sharing: boolean, staff_hours: Record<string, number>, pins: Record<string, string>) =>
    post<Portfolio>("/optimize", { sharing, staff_hours, pins }),
  compliance: (id: string) => request<Compliance>(`/compliance?tender_id=${id}`),
  renew: (id: string, valid_until: string) => post(`/evidence/${id}/renew`, { valid_until }),
  ready: (id: string) => post(`/tenders/${id}/ready`),
  approve: (id: string, approver: string) => post(`/tenders/${id}/approve`, { approver }),
  reset: () => post("/reset"),
  exportUrl: (id: string) => `/api/export?tender_id=${id}`,
  files: () => request<StoredFile[]>("/files"),
  fileUrl: (id: string, page?: number | null) => `/api/files/${id}/content${page ? `#page=${page}` : ""}`,
  filePage: (id: string, page: number) => request<{ page: number; total: number; text: string }>(`/files/${id}/pages/${page}`),
  removeFile: (id: string) => post(`/files/${id}`, {}, "DELETE"),
  /** fetch không báo tiến độ gửi, nên dùng XMLHttpRequest. */
  upload: (file: File, onProgress: (percent: number) => void) =>
    new Promise<StoredFile>((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/files");
      xhr.responseType = "json";
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = () => xhr.status < 300 ? resolve(xhr.response)
        : reject(new Error(typeof xhr.response?.detail === "string" ? xhr.response.detail : TEXT.serverError(xhr.status)));
      xhr.onerror = () => reject(new Error(TEXT.offline));
      xhr.send(form);
    }),
  addTender: (body: { name: string; code?: string; deadline: string; description?: string }) => post<Tender>("/tenders", body),
  discovery: () => request<Discovery>("/discovery"),
  syncNotices: () => post<{ added: number; changed: number; total: number }>("/discovery/sync"),
  saveProfile: (body: DiscoveryProfile) => post<DiscoveryProfile>("/discovery/profile", body, "PUT"),
  importNotices: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<Imported>("/discovery/import", { method: "POST", body });
  },
  track: (n: Notice) => post<Tender>(`/discovery/${n.source}/${encodeURIComponent(n.source_id)}/track`),
  sampleUrl: (name: string) => `/api/samples/${name}`,
  templateUrl: "/api/discovery/template",
  runs: () => request<Run[]>("/analyses"),
  activity: () => request<Activity[]>("/activity"),
  startRun: (body: { tender_id: string; file_ids: string[]; evidence_ids: string[]; skip: string[] }) => post<Run>("/analyses", body),
  step: (id: string) => post<Run>(`/analyses/${id}/step`),
  retry: (id: string) => post<Run>(`/analyses/${id}/retry`),
  review: (id: string, decision: "confirmed" | "rejected" | "none") => post(`/requirements/${id}/review`, { decision }),
  editRequirement: (id: string, body: { text: string; value: number | null; mandatory: boolean }) => post(`/requirements/${id}`, body, "PATCH"),
  confirmExtracted: (id: string) => post<{ confirmed: number }>(`/tenders/${id}/confirm-extracted`),
  readEvidence: (fileId: string) => post<EvidenceInput & { notes: string[] }>(`/evidence/read/${fileId}`),
  addEvidence: (body: EvidenceInput & { file_id: string }) => post<Evidence>("/evidence", body),
  editEvidence: (id: string, body: EvidenceInput) => post<Evidence>(`/evidence/${id}`, body, "PATCH"),
  ai: () => request<AiStatus>("/ai"),
  reuse: () => request<Reuse | null>("/reuse"),
  findReuse: () => post<Reuse>("/reuse/find"),
  applyReuse: (approved: string[]) => post<Reuse>("/reuse/apply", { approved }),
  triage: (id: string) => request<Triage | null>(`/tenders/${id}/triage`),
  runTriage: (id: string) => post<Triage>(`/tenders/${id}/triage`),
  ask: (body: { tender_id: string; question: string; requirement_id?: string }) => post<Answer>("/copilot", body),
};
