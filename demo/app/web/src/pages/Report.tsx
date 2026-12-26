import type { ReactNode } from "react";
import { api } from "../api";
import { isExpired, riskOf, RISKS, viewOf, type Opportunity } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { clock, dmy, Icon, PageHead, reasonsOf, threshold } from "../ui";

const T = TEXT.report;
type Kind = keyof typeof T.kinds;
const KINDS = Object.keys(T.kinds) as Kind[];

const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => rows.length === 0 ? <p>{T.none}</p> : (
  <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, n) => <td key={n}>{c}</td>)}</tr>)}</tbody></table></div>
);

export default function Report({ id, kind }: { id: string; kind?: string }) {
  const { opportunities } = useWorkspace();
  const o = opportunities.find((x) => x.tender.id === id) as Opportunity;
  const show = (KINDS.includes(kind as Kind) ? kind : "full") as Kind;
  const risky = o.rows.flatMap((row) => { const risk = riskOf(row); return risk ? [{ row, risk }] : []; })
    .sort((a, b) => RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk));
  const fix = (reqId: string) => o.issues.find((i) => i.requirement_id === reqId)?.fix ?? "";
  const open = o.rows.filter((r) => r.requirement.needs_review).length;
  const source = (r: Opportunity["rows"][number]) => TEXT.analysis.from(TEXT.analysis.page(r.requirement.page), r.requirement.document);

  const parts: Record<Exclude<Kind, "full">, ReactNode> = {
    matrix: <Table head={[TEXT.requirement, TEXT.analysis.compare.need, TEXT.analysis.cols.evidence, TEXT.analysis.cols.result, TEXT.analysis.chain.source]}
      rows={o.rows.map((r) => [r.requirement.text, threshold(r.requirement), r.evidence?.name ?? T.notYet, TEXT.view[viewOf(r)], source(r)])} />,
    risk: <Table head={[T.level, TEXT.requirement, T.why, T.action]}
      rows={risky.map(({ row, risk }) => [<b>{TEXT.analysis.risk[risk]}</b>, row.requirement.text, `${row.reason}. ${TEXT.analysis.impact[risk]}`, fix(row.requirement.id)])} />,
    missing: <Table head={[TEXT.requirement, T.current, T.state]}
      rows={o.rows.filter((r) => viewOf(r) === "MISSING" || isExpired(r, o.tender.deadline)).map((r) => [r.requirement.text, r.evidence?.name ?? T.notYet, r.reason])} />,
    plan: <Table head={[T.order, T.action, TEXT.requirement, TEXT.deadline]}
      rows={risky.map(({ row }, i) => [i + 1, fix(row.requirement.id), row.requirement.text, T.before(dmy(o.tender.deadline))])} />,
  };

  return (
    <>
      <div className="no-print stack">
        <PageHead title={T.title} sub={T.sub}>
          <a className="button" href={`#/analysis/${id}`}><Icon name="back" />{TEXT.nav.analysis}</a>
          <a className="button" href={api.exportUrl(id)} title={T.excelNote}><Icon name="download" />{T.excel}</a>
          <button className="primary" onClick={() => print()}>{T.print}</button>
        </PageHead>
        <div className="segments" role="group" aria-label={T.title}>
          {KINDS.map((k) => <a key={k} href={`#/report/${id}/${k}`} aria-current={k === show ? "true" : undefined}>{T.kinds[k]}</a>)}
        </div>
        <p className="muted small">{T.excelNote}</p>
      </div>
      <article className="panel sheet">
        <p className="muted small">{TEXT.brand}. {TEXT.prototype}</p>
        <h1>{T.kinds[show]}: {o.tender.name}</h1>
        <p className="muted">{T.made(clock(new Date().toISOString()))}</p>
        <dl className="facts">
          <div><dt>{TEXT.opportunities.name}</dt><dd>{[id, o.tender.code].filter(Boolean).join(", ")}</dd></div>
          <div><dt>{TEXT.deadline}</dt><dd>{dmy(o.tender.deadline)}</dd></div>
          <div><dt>{TEXT.opportunities.filter.rec}</dt><dd>{TEXT.recommendation[o.recommendation]}</dd></div>
          <div><dt>{TEXT.analysis.decision}</dt><dd>{TEXT.package[o.pack.status]}{o.pack.approver && ` ${TEXT.analysis.approvedBy(o.pack.approver)}`}</dd></div>
        </dl>
        {open > 0 && <p className="notice"><Icon name="warn" />{T.unconfirmed(open)}</p>}
        {show === "full" ? (
          <>
            <h2>{TEXT.analysis.summaryTitle}</h2>
            <p>{TEXT.analysis.overall(o.rows.filter((r) => viewOf(r) === "MET").length, o.rows.length, o.mandatory.met, o.mandatory.total)}</p>
            <ul className="bullets">{reasonsOf(o).map((r) => <li key={r.text}>{r.text}</li>)}</ul>
            <h2>{T.kinds.risk}</h2>{parts.risk}
            <h2>{T.kinds.missing}</h2>{parts.missing}
            <h2>{T.kinds.matrix}</h2>{parts.matrix}
            <h2>{T.kinds.plan}</h2>{parts.plan}
          </>
        ) : parts[show]}
        <p className="muted small">{T.disclaimer}</p>
      </article>
    </>
  );
}
