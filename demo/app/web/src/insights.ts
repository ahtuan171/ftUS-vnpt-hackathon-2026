/** Suy ra các phát hiện từ kết quả của luật. Không gọi AI và không vẽ gì: thẻ hiển thị nằm ở InsightCard.tsx. */
import type { Analysis, Evidence, MatchRow, NextItem, Remedy } from "./api";
import { daysLeft, viewOf, type Opportunity } from "./decision";
import { nextAction, nextStep, stepHref, tenderHref, waitingOf } from "./steps";
import type { SourceRef, Workspace } from "./store";
import { TEXT } from "./text";
import { dmy, hours } from "./ui";

export type InsightKind = "verified" | "review" | "missing" | "expired" | "gap" | "recommend";
export type Severity = "high" | "medium" | "low";
/** Nhóm để lọc và để nhìn: rủi ro, thiếu minh chứng, cần xác minh, cơ hội, đã xác minh. */
export type Group = "risk" | "missing" | "unverified" | "opportunity" | "verified";
export const GROUPS: Group[] = ["risk", "missing", "unverified", "opportunity", "verified"];
export const GROUP: Record<InsightKind, Group> = { expired: "risk", gap: "risk", missing: "missing", review: "unverified", recommend: "opportunity", verified: "verified" };
/** Chắc tới đâu: dữ kiện luật đã đối chiếu, chỗ còn thiếu, điều chưa ai xác nhận, hay chỉ là đề xuất. */
export type Certainty = "fact" | "missing" | "unverified" | "advice";
export interface Link { label: string; href: string }
export interface Source { ref: SourceRef; name: string; page: number | null }
export interface Insight {
  id: string; kind: InsightKind; severity: Severity; tenderIds: string[];
  certainty: Certainty; topic: string; // topic: loại yêu cầu hoặc loại tài liệu
  title: string; why: string; evidence: Source[]; next?: string; action?: Link;
  question?: string; // hỏi Copilot để giải thích thêm
}

const T = TEXT.insight;
const RANK: Severity[] = ["high", "medium", "low"];
export const SOON_DAYS = 90; // khớp với SOON_DAYS trong engine/copilot.py
export const bySeverity = (a: Insight, b: Insight) => RANK.indexOf(a.severity) - RANK.indexOf(b.severity);

type DocState = "ok" | "expired" | "early" | "none";
/** Hiệu lực xét theo hạn nộp của những gói đang dùng tài liệu, không chỉ theo hôm nay. */
export function documentState(e: Evidence, opportunities: Opportunity[]): DocState {
  if (!e.valid_until) return "none";
  if (daysLeft(e.valid_until) < 0) return "expired";
  return opportunities.some((o) => e.valid_until! < o.tender.deadline && o.rows.some((r) => r.evidence?.id === e.id)) ? "early" : "ok";
}
export const isInvalid = (e: Evidence, opportunities: Opportunity[]) => ["expired", "early"].includes(documentState(e, opportunities));

export const quoteOf = ({ requirement: r }: MatchRow): Source => ({ ref: { kind: "requirement", id: r.id }, name: r.document, page: r.page });
export const documentOf = (e: Evidence, all: Evidence[]): Source => ({ ref: { kind: "evidence", id: e.id }, name: e.source, page: e.page ?? all.find((x) => x.id === e.id)?.page ?? null });

const FEASIBLE: Remedy["feasibility"][] = ["FEASIBLE", "UNKNOWN", "NOT_FEASIBLE"];
/** Cách xử lý tốt nhất đang có, kịp hạn thì đứng trước. */
const bestRemedy = (o: Opportunity, id: string) => (o.remedies.find((x) => x.requirement_id === id)?.options ?? [])
  .filter((x) => x.status !== "REJECTED").sort((a, b) => FEASIBLE.indexOf(a.feasibility) - FEASIBLE.indexOf(b.feasibility))[0];

/** Việc nên làm cho một yêu cầu, lấy từ phương án bù và luật, không tự nghĩ thêm. */
export function nextFor(o: Opportunity, row: MatchRow): string {
  if (row.requirement.needs_review) return T.nextConfirm;
  if (viewOf(row) === "MET") return T.nextNone;
  const best = bestRemedy(o, row.requirement.id);
  if (best?.feasibility === "NOT_FEASIBLE") return row.requirement.mandatory ? T.nextLate(best.title, best.lead_time_days) : T.nextLateOptional(best.title);
  if (best && best.kind !== "MANUAL_REVIEW") return T.nextRemedy(best.title, best.lead_time_days, best.feasibility);
  const fix = o.issues.find((i) => i.requirement_id === row.requirement.id)?.fix;
  return fix ? `${fix}.` : T.nextNone;
}

export function findRow(opportunities: Opportunity[], requirementId: string) {
  for (const o of opportunities) { const row = o.rows.find((x) => x.requirement.id === requirementId); if (row) return { o, row }; }
  return null;
}

function documentInsights(evidence: Evidence[], opportunities: Opportunity[]): Insight[] {
  return evidence.flatMap((e): Insight[] => {
    const uses = opportunities.flatMap((o) => o.rows.filter((r) => r.evidence?.id === e.id).map((r) => ({ o, r })));
    const doc = documentOf(e, evidence);
    const href = `#/company/${e.id}`;
    const topic = TEXT.company.group[e.type] ?? TEXT.company.other;
    if (isInvalid(e, opportunities)) {
      const hit = uses.filter(({ o }) => e.valid_until! < o.tender.deadline);
      const must = hit.some(({ r }) => r.requirement.mandatory);
      const ids = [...new Set(hit.map(({ o }) => o.tender.id))].sort();
      return [{
        id: `expired-${e.id}`, kind: "expired", certainty: "fact", topic, severity: must ? "high" : hit.length ? "medium" : "low", tenderIds: ids,
        title: T.expired(e.name, dmy(e.valid_until!)), why: hit.length ? T.expiredWhy(TEXT.list(ids), hit.length, must) : T.expiredUnused,
        evidence: [doc, ...hit.map(({ r }) => quoteOf(r))], next: hit[0] ? nextFor(hit[0].o, hit[0].r) : T.nextUpdate,
        action: ids.length ? { label: T.act.fix(ids[0]), href: tenderHref(ids[0]) } : { label: T.act.document, href },
        question: hit[0] && T.ask(hit[0].r.requirement.id),
      }];
    }
    if (e.valid_until && daysLeft(e.valid_until) <= SOON_DAYS)
      return [{ id: `soon-${e.id}`, kind: "review", certainty: "fact", topic, severity: "medium", tenderIds: [], next: T.nextRenew, title: T.soon(e.name, daysLeft(e.valid_until)), why: T.soonWhy(dmy(e.valid_until)), evidence: [doc], action: { label: T.act.document, href } }];
    return [];
  });
}

function requirementInsights(o: Opportunity, evidence: Evidence[], opportunities: Opportunity[]): Insight[] {
  const id = o.tender.id;
  const invalid = new Set(evidence.filter((e) => isInvalid(e, opportunities)).map((e) => e.id));
  const out = o.rows.flatMap((row): Insight[] => {
    const { requirement: r } = row;
    const topic = TEXT.type[r.type] ?? r.type;
    const view = viewOf(row);
    if (view === "MISSING") return [{
      id: `missing-${r.id}`, kind: "missing", certainty: "missing", topic, next: nextFor(o, row), severity: r.mandatory ? "high" : "low", tenderIds: [id], title: T.missing(TEXT.attribute[r.attribute] ?? r.text),
      why: T.missingWhy(r.text, r.mandatory), evidence: [quoteOf(row)], action: { label: T.act.fix(id), href: tenderHref(id) }, question: T.ask(r.id),
    }];
    if (view !== "NOT_MET" || (row.evidence && invalid.has(row.evidence.id))) return [];
    const option = o.remedies.find((x) => x.requirement_id === r.id)?.options.find((x) => x.status !== "REJECTED" && (x.kind === "SWITCH_PRODUCT" || x.kind === "USE_EXISTING"));
    return [{
      id: `gap-${r.id}`, kind: option ? "recommend" : "gap", certainty: option ? "advice" : "fact", topic, next: nextFor(o, row), severity: r.mandatory ? "high" : "low", tenderIds: [id],
      title: option ? T.option(option.title) : T.gap(TEXT.attribute[r.attribute] ?? r.text), why: T.gapWhy(r.text, row.reason, r.mandatory),
      evidence: [quoteOf(row), ...(row.evidence ? [documentOf(row.evidence, evidence)] : [])],
      action: { label: T.act.compare(id), href: tenderHref(id) }, question: T.ask(r.id),
    }];
  });
  const waiting = waitingOf(o).length;
  if (waiting) out.push({ id: `review-${id}`, kind: "review", certainty: "unverified", topic: T.topic.hsmt, next: T.nextConfirm, severity: "high", tenderIds: [id], title: T.review(id, waiting), why: T.reviewWhy, evidence: waitingOf(o).slice(0, 1).map(quoteOf), action: { label: T.act.confirm, href: `#/confirm/${id}` } });
  return out;
}

/** Cả kho tài liệu, xét trên mọi gói đang theo dõi. */
export function companyInsights({ company, opportunities }: Workspace): Insight[] {
  const out = [...documentInsights(company.evidence, opportunities), ...opportunities.flatMap((o) => requirementInsights(o, company.evidence, opportunities))].sort(bySeverity);
  const met = opportunities.flatMap((o) => o.rows).filter((r) => viewOf(r) === "MET").length;
  if (met > 0) out.push({ id: "verified", kind: "verified", certainty: "fact", topic: T.topic.match, severity: "low", tenderIds: [], title: T.verified(met, opportunities.reduce((n, o) => n + o.rows.length, 0)), why: T.verifiedWhy, evidence: [], action: { label: T.act.matrix, href: "#/mine" } });
  return out;
}

export function tenderInsights(o: Opportunity, { company, opportunities }: Workspace): Insight[] {
  const id = o.tender.id;
  if (o.rows.length === 0) return [{ id: `empty-${id}`, kind: "recommend", certainty: "advice", topic: T.topic.hsmt, severity: "medium", tenderIds: [id], title: T.empty(id), why: T.emptyWhy, evidence: [], action: { label: T.act.upload, href: `#/new/${id}` } }];
  const used = company.evidence.filter((e) => o.rows.some((r) => r.evidence?.id === e.id));
  const out = [...documentInsights(used, [o]), ...requirementInsights(o, company.evidence, opportunities)];
  if (o.shortage) out.push({ id: `short-${id}`, kind: "gap", certainty: "fact", topic: T.topic.team, severity: "high", tenderIds: [id], title: T.shortage(id), why: `${o.shortage.reason}.`, evidence: [], action: { label: T.act.plan, href: "#/portfolio/plan" } });
  out.sort(bySeverity);
  if (o.mandatory.total > 0 && o.blockers.length === 0) out.unshift({ id: `ok-${id}`, kind: "verified", certainty: "fact", topic: T.topic.match, severity: "low", tenderIds: [id], title: T.eligible(id, o.mandatory.total), why: T.eligibleWhy, evidence: [],
    action: nextStep(o) ? { label: nextAction(o, hours).button, href: stepHref(nextStep(o)!, id) } : { label: T.act.plan, href: "#/portfolio/plan" } });
  return out;
}

/** Mỗi gói một thẻ: hợp tới đâu và đang vướng gì. */
export function matchInsights({ opportunities }: Workspace): Insight[] {
  return opportunities.filter((o) => o.rows.length > 0).map((o): Insight => {
    const id = o.tender.id;
    const met = o.rows.filter((r) => viewOf(r) === "MET").length;
    const waiting = waitingOf(o).length;
    const first = o.blockers[0];
    const next = nextStep(o);
    return {
      id: `match-${id}`, tenderIds: [id], topic: T.topic.match, certainty: waiting ? "unverified" : first && viewOf(first) === "MISSING" ? "missing" : "fact", next: first ? nextFor(o, first) : undefined,
      kind: waiting ? "review" : first ? (viewOf(first) === "MISSING" ? "missing" : first.evidence?.valid_until && first.evidence.valid_until < o.tender.deadline ? "expired" : "gap") : "verified",
      severity: o.blockers.length ? "high" : "low", title: T.match(id, met, o.rows.length),
      why: waiting ? T.reviewWhy : first ? T.matchBlocked(o.blockers.length, `${first.requirement.text}: ${first.reason}`) : T.matchOk(o.mandatory.total, o.optionalOpen),
      evidence: first ? [quoteOf(first)] : [],
      action: next ? { label: nextAction(o, hours).button, href: stepHref(next, id) } : { label: T.act.open(id), href: tenderHref(id) }, question: T.askJoin(id),
    };
  }).sort(bySeverity);
}

/** Không gian dự thầu: nhóm việc chờ duyệt và việc đang chờ người làm. */
export function workInsights(analysis: Analysis | null, next: NextItem[]): Insight[] {
  const waiting = analysis?.groups.filter((g) => !g.problem && (g.status === "READY" || g.status === "STALE")) ?? [];
  const out: Insight[] = waiting.length ? [{ id: "groups", kind: "review", certainty: "unverified", topic: T.topic.team, severity: "medium", tenderIds: analysis!.run.tender_ids, title: TEXT.shared.pending(waiting.length), why: waiting.map((g) => g.name).join(", "), evidence: [], action: { label: TEXT.shared.open, href: "#/portfolio/shared" } }] : [];
  return [...out, ...next.map((n): Insight => ({
    id: `next-${n.title}-${n.tender_ids.join()}`, kind: "recommend", certainty: "advice", topic: T.topic.team, severity: "medium", tenderIds: n.tender_ids, title: n.title, why: n.detail, evidence: [],
    action: n.kind === "bid" ? { label: TEXT.todo.openBid, href: `#/bid/${n.tender_ids[0]}/check` } : { label: TEXT.todo.openWork, href: "#/portfolio/work" } }))];
}

export interface Brief { risk: Insight | null; missing: { all: number; must: number }; ready: string[]; total: number; next: { text: string; href: string; tenderId: string } | null }
/** Tóm tắt điều hành: rủi ro nặng nhất, chỗ thiếu, gói sẵn sàng và việc nên làm trước. Việc còn kịp hạn đứng trước việc đã trễ. */
export function executiveBrief(w: Workspace): Brief {
  const { opportunities } = w;
  const all = companyInsights(w);
  const lacking = opportunities.flatMap((o) => o.rows).filter((r) => viewOf(r) === "MISSING");
  const todo = opportunities.flatMap((o) => o.blockers.map((row) => ({ o, row, rank: row.requirement.needs_review ? 0 : FEASIBLE.indexOf(bestRemedy(o, row.requirement.id)?.feasibility ?? "UNKNOWN") }))).sort((a, b) => a.rank - b.rank)[0];
  return {
    risk: all.find((i) => GROUP[i.kind] === "risk") ?? null,
    missing: { all: lacking.length, must: lacking.filter((r) => r.requirement.mandatory).length },
    ready: opportunities.filter((o) => o.qualification === "QUALIFIED").map((o) => o.tender.id).sort(), total: opportunities.length,
    next: todo ? { text: nextFor(todo.o, todo.row), href: todo.row.requirement.needs_review ? `#/confirm/${todo.o.tender.id}/${todo.row.requirement.id}` : tenderHref(todo.o.tender.id), tenderId: todo.o.tender.id } : null,
  };
}
