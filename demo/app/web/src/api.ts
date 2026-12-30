import { TEXT } from "./text";

export type Status = "MET" | "NOT_MET" | "UNVERIFIED";

export interface Tender {
  id: string; name: string; deadline: string; priority: number; is_synthetic: boolean;
  requirement_count: number; mandatory_count: number; offered_product_id: string; code?: string | null; description?: string | null; source_url?: string | null;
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
  product_id: string | null; version: number; page?: number | null; // trang chứa thời hạn hoặc giá trị trong file gốc
}
/** Vị trí đoạn trích trên trang gốc. Ô [trái, trên, rộng, cao] theo tỉ lệ trang; rỗng nghĩa là không tìm thấy. */
export interface Passage { file_id: string; name: string; page: number | null; total: number; text: string | null; boxes: [number, number, number, number][] }
export type EvidenceInput = Pick<Evidence, "name" | "type" | "attribute" | "value" | "unit" | "valid_until"> & { product_id?: string | null };
export interface MatchRow {
  requirement: Requirement; evidence: Evidence | null; status: Status; reason: string; review: "confirmed" | "rejected" | null;
}
export interface Assessment {
  tender_id: string; counts: Record<Status, number>; recommendation: string; rows: MatchRow[];
  qualification: Qualification; remedies: { requirement_id: string; mandatory: boolean; options: Remedy[] }[];
}
export type Qualification = "UNASSESSED" | "UNKNOWN" | "CONDITIONAL" | "QUALIFIED" | "INELIGIBLE";
export type RemedyStatus = "PROPOSED" | "ACCEPTED_FOR_ACTION" | "IN_PROGRESS" | "EVIDENCE_RECEIVED" | "VERIFIED" | "REJECTED" | "EXPIRED";
export interface Remedy {
  id: string; requirement_id: string; source_id: string; title: string; notes: string[];
  kind: "USE_EXISTING" | "RENEW" | "REQUEST_DOCUMENT" | "SWITCH_PRODUCT" | "MANUAL_REVIEW";
  feasibility: "FEASIBLE" | "NOT_FEASIBLE" | "UNKNOWN"; status: RemedyStatus; owner: string | null; reason: string | null;
  lead_time_days: number | null; estimated_cost_vnd: number | null; partner_confirmation: "PENDING" | "CONFIRMED" | "DECLINED" | null;
}
export interface RemedyView {
  qualification: Qualification; due: string; review_days: number;
  verified: { id: string; requirement_id: string; title: string; owner: string | null; evidence_version: number }[];
}
export type RemedyPatch = Partial<Pick<Remedy, "owner" | "reason" | "lead_time_days" | "estimated_cost_vnd" | "partner_confirmation">>
  & { status?: "PROPOSED" | "ACCEPTED_FOR_ACTION" | "IN_PROGRESS" | "REJECTED" };
export interface Catalog {
  products: { id: string; name: string; partner_id: string; evidence: Evidence[]; tender_ids: string[] }[];
  partners: { id: string; name: string; documents: string[]; lead_days: number }[];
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
export interface Reuse { by: Author; note: string; groups: ReuseGroup[]; applied: string[] | null }
export interface OwnTask { name: string; skill: string; minutes: number }
export interface Worklist {
  editable: boolean; saved: boolean; own: OwnTask[];
  shared: { id: string; name: string; skill: string; minutes: number; on: boolean; requirement_ids: string[]; with: string[] }[];
}
export interface Activity { kind: string; tender_id: string | null; text: string; at: string }
/** preset: câu trả lời viết sẵn cho kịch bản demo, giao diện ghi rõ là soạn sẵn; rules: luật hoặc mẫu. */
export type Author = "ai" | "preset" | "rules";
/** Bản đề xuất của trợ lý. `rules`: soạn theo mẫu, `note` nêu vì sao AI không được dùng. */
export interface EmailDraft { by: Author; note: string; subject: string; body: string }
export type RewriteStyle = "formal" | "short";
export interface Rewrite { by: Author; note: string; current: string; text: string | null }
export interface Answer {
  lines: string[]; sources: { kind: "requirement" | "evidence"; id: string; label: string }[]; followups: string[]; understood: boolean; by: Author; note: string;
}
export interface Compliance {
  rows: MatchRow[];
  issues: { requirement_id: string; severity: "CRITICAL" | "WARNING"; description: string; fix: string; renewable_evidence_id: string | null }[];
  critical_count: number;
  package: { status: "DRAFT" | "READY" | "APPROVED"; approver: string | null; stale_reason?: string };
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

export interface Check { name: string; ok: boolean; problems: string[] }
export type JobStatus = "PLANNED" | "READY" | "NEEDS_REVIEW" | "VERIFIED" | "STALE" | "BLOCKED";
export interface PlanJob {
  id: string; name: string; kind: "shared" | "review" | "own"; tender_ids: string[]; staff_id: string; skill: string; minutes: number;
  start: number; end: number; start_date: string; end_date: string; mode: "STANDARD" | "ASSISTED" | "EXPERT" | "REVIEW"; mode_reason: string;
}
export interface Plan { status: string; selected: string[]; excluded: Portfolio["excluded"]; baseline_minutes: number; optimized_minutes: number; jobs: PlanJob[]; checks: Check[] }
export interface PlannedTask extends Task { reuse_type: "FULL" | "PARTIAL" | "UNIQUE" | "UNVERIFIED"; reuse_reason: string; differences: Record<string, Record<string, string>>; requirement_ids: string[] }
export interface TaskRow { requirement_id: string; text: string; page: number | null; need: string; mandatory: boolean; status: string; evidence: { id: string; name: string; source: string; version: number; file_id: string | null } | null }
export interface TaskGroup {
  id: string; work_id: string; name: string; version: number; status: "READY" | "APPROVED" | "REJECTED" | "STALE"; reuse_type: "FULL" | "PARTIAL" | "UNIQUE" | "REVIEW" | "BLOCKED";
  tender_ids: string[]; proposed: string[]; core_minutes: number | null; separate_minutes: number | null; shared_minutes: number | null; saved_minutes: number | null; problem: string | null;
  approver: string | null; at: string | null; note: string; reasons: string[]; checks: string[];
  members: { tender_id: string; review_minutes: number; gates: { name: string; ok: boolean | null; detail: string }[]; rows: TaskRow[] }[];
}
interface Quoted { id: string; tender_id: string; text: string; page: number | null }
export interface Analysis {
  run: { tender_ids: string[]; at: string; method: "embedding" | "text"; stale: boolean }; coverage: { total: number; ready: number; missing: string[] }; groups: TaskGroup[]; unqualified: string[];
  single: { id: string; work_id: string; name: string; tender_id: string; minutes: number | null; source: "template" | "user" | "new"; mandatory: boolean; requirements: Omit<Quoted, "tender_id">[] }[];
  own: { id: string; name: string; tender_id: string; minutes: number }[]; near: { a: Quoted; b: Quoted; score: number; reason: string }[];
  totals: { separate: number; approved: number; possible: number };
}
export type Objective = "count" | "profit";
export interface Delivery { id: string | null; name: string; demand: Record<string, number>; stock: number | null; weekly: number | null; ok: boolean | null; detail: string }
export interface StepHint { by: Author; note: string; steps: string[]; output: string }
export interface NextItem { kind: "shared" | "bid"; title: string; tender_ids: string[]; detail: string }
export interface Lesson { tender_id: string; name: string; outcome: OutcomeKey; lesson: string; at: string }
export interface Spent { execution: number; review: number; rework: number }
export interface Actual extends Spent { jobs: number; estimate: number; minutes: number }
export interface Overview {
  same_set: { tender_ids: string[]; separate_minutes: number; shared_minutes: number }; groups: { approved: number; total: number }; missing_efforts: { work_id: string; name: string; tender_ids: string[] }[];
  objective: Objective; profits: Record<string, number | null>; delivery: Delivery[]; warnings: string[];
  main: { shared: Plan; separate: Plan }; potential: Plan; potential_delivery: Delivery[]; conditional: Plan | null; outside: { tender_id: string; reason: string }[]; tasks: PlannedTask[]; day_hours: number;
}
export interface OutputLine { evidence_id: string; evidence_version: number; name: string; source: string; file_id: string | null; value: string; valid_until: string | null; needs: Record<string, string> }
export interface Output { id: string; name: string; version: number; status: string; note: string; reviewer: string | null; created_at: string; lines: OutputLine[]; tender_ids: string[] }
export interface Use { status: "WAITING" | "READY" | "PASS" | "FAIL" | "STALE"; checks: { requirement_id: string; text: string; need: string; mandatory: boolean; ok: boolean; reason: string }[]; reviewer: string | null }
export interface WorkJob extends PlanJob {
  task_id: string;
  status: JobStatus; output: Output | null; use: Use | null; result: { text: string; by: string } | null; actual: (Partial<Spent> & { minutes: number; simulated: boolean }) | null;
  adapt: { lines: { requirement_id: string; text: string; need: string; others: Record<string, string>; ok: boolean; have: string | null }[]; text: string; saved: boolean } | null;
}
export interface Work { selected: string[]; approver: string; approved_at: string; stale: boolean; baseline_minutes: number; optimized_minutes: number; jobs: WorkJob[]; warnings?: string[]; reason?: string }
export interface QuoteItem { name: string; unit: string; quantity: number; unit_price: number; total: number }
export interface Quote { items: QuoteItem[]; tax_percent: number; grand_total: number; warranty_months: number; validity_days: number }
export type BidStatus = "NONE" | "IN_PREPARATION" | "READY_FOR_REVIEW" | "READY_FOR_SUBMISSION" | "STALE" | "SUBMITTED";
export type Stage = "MISSING" | "EVIDENCE" | "PREPARED" | "VERIFIED";
export type OutcomeKey = "WON" | "LOST" | "DISQUALIFIED" | "CANCELLED";
export interface Bid {
  status: BidStatus; revision: number; matrix: MatchRow[]; quote: Quote | null; outcome: OutcomeKey | null;
  checklist: { requirement_id: string; text: string; mandatory: boolean; document: string | null; action: string; owner: string | null; done: boolean; due: string; page: number | null;
    stage?: Stage; work?: { id: string; name: string; tender_ids: string[] }; output?: { id: string; version: number; stale: boolean } | null; checked_by?: string | null; manual?: boolean }[];
  lesson: string;
  sections: { key: string; title: string; text: string; edited: boolean }[];
  findings: { code: string; name: string; status: "PASS" | "FAIL" | "NOT_CHECKED"; detail: string; blocking: boolean; source: string | null }[];
  final: { approver: string; at: string; revision: number } | null; submission: { receipt: string; by: string; at: string; revision: number } | null;
}
export interface Suggestion { id: string; name: string; version: number; tender_ids: string[]; created_at: string; use: Use; rejected: string | null }
export interface Knowledge extends Output { used_by: string[]; reused: number }
export interface Metrics {
  tenders: number; with_requirements: number; qualified: string[]; recovered: string[]; selected: string[]; baseline_minutes: number; optimized_minutes: number;
  jobs: number; jobs_done: number; measured: Actual; simulated: Actual; bids: number; ready: string[]; submitted: string[];
  won: string[]; failed: number; not_checked: number; shared_uses: number; outputs: number; reused: number;
}
export type DemoStage = "qualified" | "planned" | "executed" | "drafted";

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
  catalog: () => request<Catalog>("/catalog"),
  remedies: (id: string) => request<RemedyView>(`/tenders/${id}/remedies`),
  updateRemedy: (id: string, body: RemedyPatch) => post(`/remedies/${id}`, body, "PATCH"),
  setProduct: (id: string, product_id: string) => post(`/tenders/${id}/product`, { product_id }),
  useEvidence: (id: string, evidence_id: string) => post(`/tenders/${id}/evidence`, { evidence_id }),
  overview: (staff_hours: Record<string, number>, objective: Objective) => post<Overview>("/portfolio/plan", { staff_hours, objective }),
  approvePlan: (staff_id: string, staff_hours: Record<string, number>, objective: Objective, reason: string) => post<Work>("/portfolio/approve", { staff_id, staff_hours, objective, reason }),
  setSupply: (id: string, stock: number, weekly: number) => post(`/supply/${id}`, { stock, weekly }, "PUT"),
  setProfit: (id: string, amount: number) => post(`/tenders/${id}/profit`, { amount }, "PUT"),
  createGroup: (work_id: string, tender_ids: string[]) => post<Analysis>("/reuse-groups", { work_id, tender_ids }),
  mergeWorks: (a: string, b: string) => post<Analysis>("/reuse-groups/merge", { requirement_ids: [a, b] }),
  stepHint: (work_id: string) => post<StepHint>(`/task-analysis/works/${work_id}/steps`),
  checkItem: (id: string, requirement_id: string, staff_id: string) => post(`/bids/${id}/checklist/${requirement_id}/verify`, { staff_id }),
  next: () => request<NextItem[]>("/next"),
  lessons: () => request<Lesson[]>("/lessons"),
  work: () => request<Work | null>("/work"),
  execute: (id: string) => post(`/work/${id}/execute`),
  verify: (id: string, staff_id: string, note = "") => post(`/work/${id}/verify`, { staff_id, note }),
  submitResult: (id: string, staff_id: string, text: string) => post(`/work/${id}/result`, { staff_id, text }),
  logTime: (id: string, spent: Spent) => post(`/work/${id}/time`, spent, "PUT"),
  bid: (id: string) => request<Bid>(`/bids/${id}`),
  generateBid: (id: string) => post(`/bids/${id}/generate`),
  editSection: (id: string, key: string, text: string) => post(`/bids/${id}/sections/${key}`, { text }, "PATCH"),
  sampleQuote: (id: string, broken: boolean) => request<Quote>(`/bids/${id}/sample-quote?broken=${broken}`),
  saveQuote: (id: string, quote: Quote) => post(`/bids/${id}/quote`, quote, "PUT"),
  approveBid: (id: string, staff_id: string) => post(`/bids/${id}/approve`, { staff_id }),
  recordSubmission: (id: string, staff_id: string, receipt: string) => post(`/bids/${id}/submission`, { staff_id, receipt }),
  setOutcome: (id: string, outcome: OutcomeKey, lesson: string) => post(`/bids/${id}/outcome`, { outcome, lesson }),
  bidFileUrl: (id: string, kind: "xlsx" | "docx") => `/api/bids/${id}/export.${kind}`,
  knowledge: () => request<Knowledge[]>("/knowledge"),
  revoke: (id: string, staff_id: string) => post(`/knowledge/${id}/revoke`, { staff_id }),
  suggestions: (id: string) => request<Suggestion[]>(`/tenders/${id}/suggestions`),
  reuseOutput: (id: string, output_id: string, accept: boolean, staff_id: string, reason = "") => post(`/tenders/${id}/reuse`, { output_id, accept, staff_id, reason }),
  metrics: () => request<Metrics>("/metrics"),
  prepareDemo: (stage: DemoStage) => post("/demo/prepare", { stage }),
  staff: () => request<Staff[]>("/staff"),
  tasks: () => request<TaskSummary>("/tasks"),
  optimize: (sharing: boolean, staff_hours: Record<string, number>) =>
    post<Portfolio>("/optimize", { sharing, staff_hours }),
  compliance: (id: string) => request<Compliance>(`/compliance?tender_id=${id}`),
  renew: (id: string, valid_until: string) => post(`/evidence/${id}/renew`, { valid_until }),
  ready: (id: string) => post(`/tenders/${id}/ready`),
  approve: (id: string, approver: string) => post(`/tenders/${id}/approve`, { approver }),
  reset: () => post("/reset"),
  exportUrl: (id: string) => `/api/export?tender_id=${id}`,
  files: () => request<StoredFile[]>("/files"),
  fileUrl: (id: string, page?: number | null) => `/api/files/${id}/content${page ? `#page=${page}` : ""}`,
  filePage: (id: string, page: number) => request<{ page: number; total: number; text: string }>(`/files/${id}/pages/${page}`),
  pageImage: (id: string, page: number) => `/api/files/${id}/pages/${page}/image`,
  passage: (kind: "requirement" | "evidence", id: string) => request<Passage>(`/${kind === "requirement" ? "requirements" : "evidence"}/${id}/passage`),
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
  worklist: (id: string) => request<Worklist>(`/tenders/${id}/worklist`),
  saveWorklist: (id: string, body: { shared: string[]; own: OwnTask[] }) => post<Worklist>(`/tenders/${id}/worklist`, body, "PUT"),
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
  draftEmail: (remedy_id: string) => post<EmailDraft>("/assist/email", { remedy_id }),
  rewriteSection: (tender_id: string, key: string, style: RewriteStyle) => post<Rewrite>("/assist/section", { tender_id, key, style }),
  findReuse: () => post<Reuse>("/reuse/find"),
  analysis: () => request<Analysis | null>("/task-analysis"),
  analyse: (tender_ids: string[]) => post<Analysis>("/task-analysis", { tender_ids }),
  editGroup: (id: string, body: { version: number; tender_ids?: string[]; core_minutes?: number }) => post<Analysis>(`/reuse-groups/${id}`, body, "PATCH"),
  decideGroups: (staff_id: string, versions: Record<string, number>, approve: boolean, reason = "") => post<Analysis>("/reuse-groups/decide", { staff_id, versions, approve, reason }),
  setEffort: (work_id: string, minutes: number) => post<Analysis>(`/task-analysis/works/${work_id}`, { minutes }, "PUT"),
  ask: (body: { tender_id: string; question: string; requirement_id?: string }) => post<Answer>("/copilot", body),
  askCompany: (question: string) => post<Answer>("/copilot/company", { question }),
};
