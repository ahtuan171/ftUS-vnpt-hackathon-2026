import { useState } from "react";
import { api, type MatchRow, type Remedy } from "../api";
import { riskOf, RISKS, viewOf, type Opportunity, type Risk } from "../decision";
import { StepDone } from "../StepBar";
import { waitingOf } from "../steps";
import { RENEWED_UNTIL, useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, dmy, ErrorNote, Icon, useLoad } from "../ui";
import AddDocument from "./AddDocument";
import { RemedyList } from "./Remedies";

const T = TEXT.analysis;
const F = TEXT.fix;
const R = TEXT.remedy;

export default function Fix({ o }: { o: Opportunity }) {
  const { busy, run, catalog, files } = useWorkspace();
  const F2 = TEXT.panel.facts;
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = o.tender.id;
  const waiting = waitingOf(o).length;
  const plan = useLoad(() => api.remedies(id), [id, o]).data; // đối chiếu lại thì tải lại
  const act = (action: () => Promise<unknown>, done: string) => run(action, done).then((e) => { setError(e); return e; });
  const solve = (r: Remedy) =>
    r.kind === "SWITCH_PRODUCT" ? { text: R.switch, run: () => act(() => api.setProduct(id, r.source_id), R.switched) }
      : r.kind === "USE_EXISTING" ? { text: R.use, run: () => act(() => api.useEvidence(id, r.source_id), R.used) } : null;
  const risks = o.rows.flatMap((row) => { const risk = riskOf(row); return risk ? [{ row, risk }] : []; })
    .sort((a, b) => RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk));
  const must = risks.filter((r) => r.row.requirement.mandatory);
  const optional = risks.filter((r) => !r.row.requirement.mandatory);
  const met = o.rows.filter((r) => viewOf(r) === "MET");

  const item = ({ row, risk }: { row: MatchRow; risk: Risk }) => {
    const r = row.requirement;
    const options = o.remedies.find((i) => i.requirement_id === r.id)?.options ?? [];
    const issue = o.issues.find((i) => i.requirement_id === r.id);
    return (
      <li key={r.id} className={r.mandatory ? "critical" : ""}>
        <Badge tone={r.mandatory ? "bad" : "warn"}>{T.risk[risk]}</Badge>
        <div>
          <b>{TEXT.why.failed(r.text, row.reason)}</b>
          <p>{issue && `${T.fix(issue.fix)}.`} <span className="muted">{T.impact[risk]}</span></p>
          {options.length > 0 && <RemedyList options={options} act={act} solve={solve} due={plan?.due} deadline={o.tender.deadline} />}
        </div>
        <div className="actions">
          {issue?.renewable_evidence_id && row.evidence?.origin === "sample" && (
            <button className="primary" disabled={busy} title={TEXT.company.renewNote} onClick={() => run(() => api.renew(issue.renewable_evidence_id!, RENEWED_UNTIL), T.renewDone).then(setError)}>
              {TEXT.company.renew(dmy(RENEWED_UNTIL))}</button>
          )}
          {row.review !== "rejected" && <button className="outline" onClick={() => setAdding(true)}><Icon name="upload" />{T.addDoc}</button>}
          <a className="text-link" href={`#/confirm/${id}/${r.id}`}>{T.seeEvidence}</a>
        </div>
      </li>
    );
  };

  return (
    <>
      <ErrorNote message={error} />
      <dl className="facts-grid">
        {o.tender.code && <div><dt>{F2.code}</dt><dd>{o.tender.code}</dd></div>}
        <div><dt>{F2.hsmt}</dt><dd>{(o.rows[0]?.requirement.document || files.find((f) => f.tender_id === id)?.name) ?? F2.noHsmt}</dd></div>
        {o.rows.length > 0 && <>
          <div><dt>{F2.met}</dt><dd>{TEXT.panel.ofAll(met.length, o.rows.length)}</dd></div>
          <div><dt>{F2.mandatory}</dt><dd>{TEXT.panel.ofAll(o.mandatory.met, o.mandatory.total)}</dd></div>
          <div><dt>{R.product}</dt><dd>{catalog.products.find((p) => p.id === o.tender.offered_product_id)?.name ?? TEXT.unknown}</dd></div></>}
        <div><dt>{F2.state}</dt><dd>{TEXT.package[o.pack.status]}</dd></div>
        {o.tender.source_url && <div><dt>{F2.source}</dt><dd><a className="text-link" href={o.tender.source_url} target="_blank" rel="noreferrer">{TEXT.mine.source}</a></dd></div>}
      </dl>
      {(waiting > 0 || o.rows.length === 0) && (
        <p className="notice"><Icon name="warn" />{waiting ? F.confirmFirst(waiting) : TEXT.confirm.empty}</p>
      )}
      {o.rows.length > 0 && waiting === 0 && must.length === 0 && <StepDone text={F.done(o.mandatory.total)} />}
      {must.length > 0 && <section className="panel"><div className="panel-title"><h2>{F.must(must.length)}</h2>{plan && <p className="muted small">{R.due(dmy(plan.due), plan.review_days)} {R.note}</p>}</div><ul className="todo">{must.map(item)}</ul></section>}
      {optional.length > 0 && <details className="panel"><summary>{F.optional(optional.length)}</summary><ul className="todo">{optional.map(item)}</ul></details>}
      {met.length > 0 && (
        <details className="panel" open={must.length === 0}><summary>{F.met(met.length)}</summary>
          <ul className="feed">{met.map((row) => <li key={row.requirement.id}><div>{row.requirement.text}<p className="muted small">{row.evidence?.name}{row.evidence?.value != null && `: ${row.evidence.value} ${row.evidence.unit ?? ""}`}</p></div><a className="text-link" href={`#/confirm/${id}/${row.requirement.id}`}>{T.seeEvidence}</a></li>)}</ul></details>
      )}
      {plan && plan.verified.length > 0 && (
        <section className="panel"><h2 className="panel-title">{R.verified(plan.verified.length)}</h2>
          <ul className="feed">{plan.verified.map((v) => <li key={v.id}><div>{v.title}<p className="muted small">{[v.owner && R.owner(v.owner), R.version(v.evidence_version)].filter(Boolean).join(", ")}</p></div><Badge tone="ok">{R.status.VERIFIED}</Badge></li>)}</ul></section>
      )}
      {adding && <AddDocument onClose={() => setAdding(false)} />}
    </>
  );
}
