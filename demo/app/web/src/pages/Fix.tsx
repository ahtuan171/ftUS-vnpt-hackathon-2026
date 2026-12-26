import { useState } from "react";
import { api, type MatchRow } from "../api";
import { riskOf, RISKS, viewOf, type Opportunity, type Risk } from "../decision";
import { StepDone, StepHead } from "../StepBar";
import { waitingOf } from "../steps";
import { RENEWED_UNTIL, useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, dmy, ErrorNote, Icon } from "../ui";
import AddDocument from "./AddDocument";
import GapTasks from "./GapTasks";

const T = TEXT.analysis;
const F = TEXT.fix;

export default function Fix({ o }: { o: Opportunity }) {
  const { busy, run } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = o.tender.id;
  const waiting = waitingOf(o).length;
  const risks = o.rows.flatMap((row) => { const risk = riskOf(row); return risk ? [{ row, risk }] : []; })
    .sort((a, b) => RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk));
  const must = risks.filter((r) => r.row.requirement.mandatory);
  const optional = risks.filter((r) => !r.row.requirement.mandatory);
  const met = o.rows.filter((r) => viewOf(r) === "MET");

  const item = ({ row, risk }: { row: MatchRow; risk: Risk }) => {
    const r = row.requirement;
    const issue = o.issues.find((i) => i.requirement_id === r.id);
    return (
      <li key={r.id} className={r.mandatory ? "critical" : ""}>
        <Badge tone={r.mandatory ? "bad" : "warn"}>{T.risk[risk]}</Badge>
        <div>
          <b>{TEXT.why.failed(r.text, row.reason)}</b>
          <p>{issue && `${T.fix(issue.fix)}.`} <span className="muted">{T.impact[risk]}</span></p>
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
      <StepHead step="fix" />
      <ErrorNote message={error} />
      {(waiting > 0 || o.rows.length === 0) && (
        <div className="notice line"><span><Icon name="warn" />{waiting ? F.confirmFirst(waiting) : TEXT.confirm.empty}</span>
          <a className="button outline" href={`#/${waiting ? "confirm" : "new"}/${id}`}>{TEXT.steps.button[waiting ? "confirm" : "upload"]}</a></div>
      )}
      {o.rows.length > 0 && waiting === 0 && must.length === 0 && <StepDone o={o} step="fix" text={F.done(o.mandatory.total)} />}
      {must.length > 0 && <section className="panel"><h2 className="panel-title">{F.must(must.length)}</h2><ul className="todo">{must.map(item)}</ul></section>}
      {optional.length > 0 && <details className="panel"><summary>{F.optional(optional.length)}</summary><ul className="todo">{optional.map(item)}</ul></details>}
      {risks.length > 0 && <GapTasks o={o} />}
      {met.length > 0 && (
        <details className="panel"><summary>{F.met(met.length)}</summary>
          <ul className="feed">{met.map((row) => <li key={row.requirement.id}><div>{row.requirement.text}<p className="muted small">{row.evidence?.name}</p></div><a className="text-link" href={`#/confirm/${id}/${row.requirement.id}`}>{T.seeEvidence}</a></li>)}</ul></details>
      )}
      {adding && <AddDocument onClose={() => setAdding(false)} />}
    </>
  );
}
