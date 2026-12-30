import { useContext, useState, type ReactNode } from "react";
import type { Author } from "./api";
import { GROUP, type Brief, type Certainty, type Insight, type InsightKind, type Source } from "./insights";
import { OpenAssistContext, OpenSourceContext } from "./store";
import { TEXT } from "./text";
import { Icon, Tid, type IconName } from "./ui";

const T = TEXT.insight;
const ICON: Record<InsightKind, IconName> = { verified: "verified", review: "wait", missing: "search", expired: "risk", gap: "risk", recommend: "idea" };
const CERTAIN: Record<Certainty, IconName> = { fact: "ok", missing: "search", unverified: "wait", advice: "idea" };

/** Ai viết nội dung này: AI thật, câu soạn sẵn của bản demo, hay luật. Mọi nội dung của trợ lý đều phải có nhãn. */
export const Origin = ({ by, note }: { by: Author; note?: string }) => (
  <span className={`origin ${by}`} title={note || T.originNote[by]}><Icon name={by === "ai" ? "spark" : by === "preset" ? "document" : "verified"} size={14} />{T.origin[by]}</span>
);

/** Nguồn bấm được: mở đúng trang của tài liệu gốc và tô sáng đoạn trích. */
export function SourceButton({ s }: { s: Source }) {
  const open = useContext(OpenSourceContext);
  return <button className="source-link" data-source title={T.openSource(s.name, s.page)} onClick={() => open(s.ref)}><Icon name="document" size={15} /><span>{s.name}</span><b>{s.page ? T.page(s.page) : T.noPage}</b></button>;
}

/** Một phát hiện: nhóm, mức chắc chắn, vì sao, nguồn và việc nên làm. `compact` dùng trong khung Copilot. */
export function InsightCard({ i, compact }: { i: Insight; compact?: boolean }) {
  const ask = useContext(OpenAssistContext);
  const group = GROUP[i.kind];
  return (
    <li className={`insight ${group} ${compact ? "compact" : ""}`}>
      <div className="insight-top"><span className="group-icon"><Icon name={ICON[i.kind]} size={compact ? 16 : 18} /></span>
        <p><b>{T.group[group]}</b><span>{i.topic}</span></p>
        {i.tenderIds.length > 0 && <span className="ids">{i.tenderIds.map((t) => <Tid key={t} id={t} />)}</span>}</div>
      <h3>{i.title}</h3>
      <p className="certainty">{i.kind !== "verified" && <span className={`priority ${i.severity}`}>{T.severity[i.severity]}</span>}<span className={i.certainty}><Icon name={CERTAIN[i.certainty]} size={14} />{T.certainty[i.certainty]}</span></p>
      <p>{i.why}</p>
      {i.evidence.length > 0 && <div className="source-list" role="group" aria-label={T.evidence}>{i.evidence.slice(0, 3).map((e) => <SourceButton key={e.ref.id} s={e} />)}</div>}
      <div className="insight-foot">
        {i.next && <p className="next-step"><b>{T.nextLabel}:</b> {i.next}</p>}
        {i.action && <a className={compact ? "text-link" : "button small"} href={i.action.href}>{i.action.label}<Icon name="arrow" size={15} /></a>}
        {i.question && !compact && <button className="link small" onClick={() => ask(i.question)}><Icon name="spark" size={15} />{T.explain}</button>}
      </div>
    </li>
  );
}

/** Một dòng cho phát hiện đã có thẻ đầy đủ ở trang bên cạnh. */
export const InsightRows = ({ items }: { items: Insight[] }) => (
  <ul className="insight-rows">{items.map((i) => <li key={i.id} className={`insight-row ${GROUP[i.kind]}`}>
    <a href={i.action?.href}><span className="group-icon"><Icon name={ICON[i.kind]} size={16} /><span className="sr">{T.group[GROUP[i.kind]]}</span></span><span>{i.title}<small>{i.kind !== "verified" && `${T.severity[i.severity]} · `}{i.tenderIds.length ? i.tenderIds.join(", ") : i.topic}</small></span><Icon name="next" size={16} /></a></li>)}</ul>
);

export function InsightList({ items, limit = 3, compact }: { items: Insight[]; limit?: number; compact?: boolean }) {
  const [all, setAll] = useState(false);
  const rest = items.length - limit;
  return (
    <>
      <ul className={compact ? "insights compact" : "insights"}>{(all ? items : items.slice(0, limit)).map((i) => <InsightCard key={i.id} i={i} compact={compact} />)}</ul>
      {rest > 0 && <button className="link small" aria-expanded={all} onClick={() => setAll(!all)}>{all ? T.less : T.more(rest)}</button>}
    </>
  );
}

/** Khối phân tích đặt giữa trang làm việc. */
export function InsightSection({ title, summary, items, limit, prompt, label = T.explain }: { title: string; summary?: ReactNode; items: Insight[]; limit?: number; prompt?: string; label?: string }) {
  const ask = useContext(OpenAssistContext);
  return (
    <section className="ai-section" aria-label={title}>
      <header className="line"><div className="ai-title"><span className="ai-mark"><Icon name="spark" /></span><h2>{title}</h2><Origin by="rules" /></div>
        {prompt && <button className="ai-button" onClick={() => ask(prompt)}><Icon name="spark" />{label}</button>}</header>
      {typeof summary === "string" ? <p className="ai-summary">{summary}</p> : summary}
      {items.length ? <InsightList items={items} limit={limit} /> : <p className="tone ok wrap"><Icon name="ok" />{T.none}</p>}
    </section>
  );
}

/** Bốn ý cho người quản lý. Số liệu suy ra từ cùng dữ liệu với các thẻ bên dưới. */
export function BriefStrip({ b }: { b: Brief }) {
  const B = T.brief;
  const cells: { name: string; icon: IconName; group: string; value: string; note: string; href: string }[] = [
    { name: B.risk, icon: "risk", group: b.risk ? "risk" : "verified", value: b.risk?.title ?? B.noRisk, note: b.risk ? [T.severity[b.risk.severity], ...b.risk.tenderIds].join(" · ") : "", href: b.risk?.action?.href ?? "#/company" },
    { name: B.missing, icon: "search", group: b.missing.all ? "missing" : "verified", value: B.missingValue(b.missing.all), note: b.missing.all ? B.missingNote(b.missing.must) : "", href: "#/company" },
    { name: B.ready, icon: "verified", group: b.ready.length ? "verified" : "unverified", value: B.readyValue(b.ready.length, b.total), note: B.readyNote(b.ready), href: "#/mine" },
    { name: B.next, icon: "arrow", group: "opportunity", value: b.next?.text ?? B.noNext, note: b.next?.tenderId ?? "", href: b.next?.href ?? "#/portfolio/plan" },
  ];
  return <ul className="brief" aria-label={B.title}>{cells.map((c) => <li key={c.name} className={c.group}><a href={c.href}><span className="brief-name"><Icon name={c.icon} size={16} />{c.name}</span><b>{c.value}</b>{c.note && <small>{c.note}</small>}</a></li>)}</ul>;
}
