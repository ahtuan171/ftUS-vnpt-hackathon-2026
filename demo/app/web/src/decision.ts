/** Suy ra khuyến nghị từ kết quả của luật và bộ tối ưu. Mọi trang dùng chung file này để số liệu luôn khớp. */
import type { Assessment, Compliance, MatchRow, Portfolio, Qualification, Tender } from "./api";

export type View = "MET" | "NOT_MET" | "MISSING" | "REVIEW";
export type Recommendation = "join" | "consider" | "skip";
export type Eligibility = "eligible" | "blocked" | "pending";

/** Trích dẫn chưa kiểm chứng được thì không hiện là đạt. */
export function viewOf(row: MatchRow): View {
  if (row.requirement.needs_review) return "REVIEW";
  if (row.status !== "UNVERIFIED") return row.status;
  return row.evidence ? "REVIEW" : "MISSING";
}

export const isExpired = (row: MatchRow, deadline: string) =>
  row.evidence?.valid_until != null && row.evidence.valid_until < deadline;

export interface Tally { total: number; views: View[]; met: number }
const tally = (rows: MatchRow[]): Tally => {
  const views = rows.map(viewOf);
  return { total: rows.length, views, met: views.filter((v) => v === "MET").length };
};

export interface Opportunity {
  tender: Tender;
  rows: MatchRow[];
  issues: Compliance["issues"];
  criticalCount: number;
  pack: Compliance["package"];
  fit: Tally; // kinh nghiệm và kỹ thuật
  mandatory: Tally;
  evidence: { expired: number; missing: number; review: number };
  blockers: MatchRow[]; // điều kiện bắt buộc chưa đạt, thiếu minh chứng hoặc cần xem lại
  optionalOpen: number;
  eligibility: Eligibility;
  qualification: Qualification;
  remedies: Assessment["remedies"];
  feasible: boolean | null; // null: chưa tính xong hoặc gói chưa có giờ công
  planned: boolean;
  shortage: Portfolio["excluded"][number] | null;
  recommendation: Recommendation;
}

const RULE: Record<string, Recommendation> = { Bid: "join", "Conditional Bid": "consider", "No-bid": "skip" };
const ORDER: Recommendation[] = ["join", "consider", "skip"];

export function toOpportunity(tender: Tender, a: Assessment, c: Compliance, plan: Portfolio | null, planned: boolean): Opportunity {
  const mandatoryRows = a.rows.filter((r) => r.requirement.mandatory);
  const blockers = mandatoryRows.filter((r) => viewOf(r) !== "MET");
  const feasible = plan && planned ? plan.selected.includes(tender.id) : null;
  let recommendation = RULE[a.recommendation] ?? "consider";
  // Luật chỉ xét điều kiện HSMT. Thiếu giờ, thiếu dữ liệu hoặc trích dẫn chưa chắc thì cần người cân nhắc.
  if (recommendation === "join" && (!planned || feasible === false || blockers.length > 0 || a.rows.length === 0)) recommendation = "consider";
  return {
    tender, rows: a.rows, issues: c.issues, criticalCount: c.critical_count, pack: c.package,
    fit: tally(a.rows.filter((r) => r.requirement.type === "experience" || r.requirement.type === "technical")),
    mandatory: tally(mandatoryRows),
    evidence: {
      expired: a.rows.filter((r) => isExpired(r, tender.deadline)).length,
      missing: a.rows.filter((r) => viewOf(r) === "MISSING").length,
      review: a.rows.filter((r) => viewOf(r) === "REVIEW").length,
    },
    blockers,
    optionalOpen: a.rows.filter((r) => !r.requirement.mandatory && viewOf(r) !== "MET").length,
    eligibility: blockers.some((r) => viewOf(r) === "NOT_MET") ? "blocked"
      : blockers.length > 0 || a.rows.length === 0 ? "pending" : "eligible",
    qualification: a.qualification,
    remedies: a.remedies,
    feasible,
    planned,
    shortage: plan?.excluded.find((e) => e.tender_id === tender.id) ?? null,
    recommendation,
  };
}

export type Risk = "critical" | "high" | "medium" | "low";
/** Mức rủi ro là quy tắc cố định: có bắt buộc không, và đã chắc là chưa đạt hay chỉ thiếu căn cứ. */
export const riskOf = (row: MatchRow): Risk | null => {
  if (row.requirement.needs_review) return null; // chưa xác nhận thì chưa kết luận được rủi ro
  const view = viewOf(row);
  if (view === "MET") return null;
  if (row.requirement.mandatory) return view === "NOT_MET" ? "critical" : "high";
  return view === "NOT_MET" ? "medium" : "low";
};
export const RISKS: Risk[] = ["critical", "high", "medium", "low"];

export const byPriority = (a: Opportunity, b: Opportunity) =>
  ORDER.indexOf(a.recommendation) - ORDER.indexOf(b.recommendation) || b.tender.priority - a.tender.priority;

/** Mốc thời gian địa phương, để số ngày còn lại không lệch theo múi giờ. */
const day = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
export const daysLeft = (iso: string) => Math.round((day(iso) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
