import { useState } from "react";
import { api } from "../api";
import { riskOf, viewOf, type Opportunity } from "../decision";
import { StepHead } from "../StepBar";
import { nextStep, stepHref, stepNo, waitingOf } from "../steps";
import { APPROVER, useWorkspace } from "../store";
import { TEXT } from "../text";
import { Confirm, ErrorNote, Icon, Reasons, RecBadge, threshold, ViewBadge } from "../ui";

const T = TEXT.analysis;

/** Minh chứng cao hơn ngưỡng là điểm mạnh; yêu cầu chưa đạt là điểm cần giải trình. Không quy ra điểm số. */
function Strengths({ o }: { o: Opportunity }) {
  const S = TEXT.decide;
  const strong = o.rows.filter((r) => viewOf(r) === "MET" && r.requirement.operator === "gte" && r.evidence?.value != null && r.evidence.value > (r.requirement.value ?? Infinity));
  const weak = o.rows.filter((r) => viewOf(r) !== "MET");
  return (
    <details className="panel" open><summary>{S.strength}</summary>
      <div className="pad stack tight"><div className="plans">
        <div className="plan"><b>{S.strong}</b>{strong.length === 0 ? <p>{S.noStrong}</p> : <ul className="reasons">{strong.map((r) => <li key={r.requirement.id}><span className="tone ok"><Icon name="ok" /></span><span>{TEXT.attribute[r.requirement.attribute] ?? r.requirement.text}: {S.edge(`${r.evidence!.value} ${r.evidence!.unit}`, threshold(r.requirement))}</span></li>)}</ul>}</div>
        <div className="plan"><b>{S.weak}</b>{weak.length === 0 ? <p>{S.noWeak}</p> : <ul className="reasons">{weak.map((r) => <li key={r.requirement.id}><span className={`tone ${r.requirement.mandatory ? "bad" : "warn"}`}><Icon name="warn" /></span><span>{TEXT.attribute[r.requirement.attribute] ?? r.requirement.text}: {r.reason}</span></li>)}</ul>}</div>
      </div><p className="muted small">{S.strengthNote}</p></div></details>
  );
}

export default function Decide({ o }: { o: Opportunity }) {
  const { busy, run } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const id = o.tender.id;
  const { status, approver } = o.pack;
  const blocked = o.blockers.length > 0 || o.criticalCount > 0 || o.rows.length === 0;
  const next = nextStep(o);
  const waiting = waitingOf(o).length;
  const act = (action: () => Promise<unknown>, done: string) => run(action, done).then(setError);
  return (
    <>
      <StepHead step="decide" />
      <ErrorNote message={error} />
      <section className="panel pad decision">
        <div className="line"><h2>{TEXT.decide.recommend}</h2><RecBadge value={o.recommendation} /></div>
        {o.rows.length > 0 && <p className="lead">{T.overall(o.rows.filter((r) => viewOf(r) === "MET").length, o.rows.length, o.mandatory.met, o.mandatory.total)}</p>}
        <Reasons o={o} />
        {o.rows.length > 0 && <p className="muted small">{TEXT.decide.source([...new Set(o.rows.map((r) => T.origin[r.requirement.origin]))])}</p>}
        {waiting > 0 && <p className="notice"><Icon name="warn" />{T.waiting(waiting)}</p>}
        {status === "DRAFT" && o.pack.stale_reason && <p className="notice"><Icon name="warn" />{TEXT.decide.stale(o.pack.stale_reason)}</p>}
        <p><b>{TEXT.package[status]}</b>{approver && ` ${T.approvedBy(approver)}`}</p>
        {blocked && next && (
          <div className="notice line"><span><Icon name="warn" />{o.rows.length ? T.blocked(o.blockers.length) : TEXT.confirm.empty}</span>
            <a className="button outline" href={stepHref(next, id)}>{TEXT.steps.go(stepNo(next), TEXT.steps.name[next])}</a></div>
        )}
        <div className="toolbar">
          <button className="primary" disabled={busy || blocked || status === "APPROVED"} onClick={() => setApproving(true)}><Icon name="verified" />{T.approve}</button>
          {status === "APPROVED" && <a className="button outline" href={`#/bid/${id}`}><Icon name="document" />{TEXT.bid.open}</a>}
          <a className="button" href={`#/report/${id}`}><Icon name="download" />{TEXT.decide.report}</a>
        </div>
        <p className="muted small">{TEXT.decide.note}</p>
      </section>
      {o.rows.length > 0 && <Strengths o={o} />}
      {o.rows.length > 0 && (
        <details className="panel"><summary>{T.table} ({o.rows.length})</summary>
          <div className="scroll">
            <table className="matrix">
              <thead><tr>{Object.values(T.cols).map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>
                {o.rows.map((row) => {
                  const r = row.requirement;
                  const risk = riskOf(row);
                  return (
                    <tr key={r.id}>
                      <td><a className="text-link" href={`#/confirm/${id}/${r.id}`}>{r.text}</a><span className="muted small block">{T.page(r.page)}, {(r.mandatory ? T.mandatory : T.optional).toLowerCase()}</span></td>
                      <td>{TEXT.type[r.type] ?? r.type}</td>
                      <td><ViewBadge view={viewOf(row)} />{row.review && <span className="muted small block">{T.reviewed[row.review]}</span>}</td>
                      <td>{row.evidence?.name ?? "–"}</td>
                      <td>{risk ? T.risk[risk] : "–"}</td>
                      <td>{o.issues.find((i) => i.requirement_id === r.id)?.fix ?? "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {approving && <Confirm title={T.approveAsk(id)} body={T.approveBody(APPROVER)} action={T.approve}
        onConfirm={() => act(() => api.approve(id, APPROVER), T.approveDone)} onClose={() => setApproving(false)} />}
    </>
  );
}
