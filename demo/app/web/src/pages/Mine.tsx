import { useState } from "react";
import { api, type WorkJob } from "../api";
import { viewOf, type Opportunity } from "../decision";
import { byDeadline, nextAction, nextStep, stepHref, stepNo, STEPS, stepStates } from "../steps";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { daysLeft } from "../decision";
import { FootBar, OppHead } from "../Hub";
import { dmy, hours, Icon, Kpi, plain, QualificationBadge, threshold, hue, Tid, useLoad, VIEW_TONE } from "../ui";

const T = TEXT.mine;
const TYPES = ["legal", "certificate", "financial", "experience", "technical"];

/** Đặt các gói cạnh nhau theo từng điều kiện, để thấy gói nào đòi hỏi cao hơn. */
function Comparison({ list }: { list: Opportunity[] }) {
  const { company } = useWorkspace();
  const all = list.flatMap((o) => o.rows);
  const types = [...new Set([...TYPES, ...all.map((r) => r.requirement.type)])];
  return (
    <details className="panel">
      <summary>{T.compare}</summary>
      <p className="pad muted">{T.compareNote}</p>
      <div className="scroll">
        <table className="matrix compare">
          <thead><tr><th>{TEXT.requirement}</th>{list.map((o) => <th key={o.tender.id}><b>{o.tender.id}</b> {o.tender.name}</th>)}<th>{T.company}</th></tr></thead>
          {types.map((type) => {
            const attributes = [...new Set(all.filter((r) => r.requirement.type === type).map((r) => r.requirement.attribute))];
            return attributes.length > 0 && (
              <tbody key={type}>
                <tr className="group"><th colSpan={list.length + 2} scope="rowgroup">{TEXT.type[type] ?? type}</th></tr>
                {attributes.map((attribute) => {
                  const own = company.evidence.find((e) => e.id === all.find((r) => r.requirement.attribute === attribute && r.evidence)?.evidence?.id);
                  return (
                    <tr key={attribute}>
                      <th scope="row">{TEXT.attribute[attribute] ?? attribute}</th>
                      {list.map((o) => {
                        const row = o.rows.find((r) => r.requirement.attribute === attribute);
                        if (!row) return <td key={o.tender.id} className="muted">{T.none}</td>;
                        const view = viewOf(row);
                        return (
                          <td key={o.tender.id}>
                            <a className={`tone ${VIEW_TONE[view]}`} href={`#/confirm/${o.tender.id}/${row.requirement.id}`} title={TEXT.view[view]}>
                              <Icon name={VIEW_TONE[view]} size={16} /><span className="sr">{TEXT.view[view]}, </span><span className="need">{threshold(row.requirement)}</span>
                            </a>
                            {!row.requirement.mandatory && <span className="muted small block">{TEXT.analysis.optional}</span>}
                          </td>
                        );
                      })}
                      <td>{!own ? <span className="muted">{TEXT.view.MISSING}</span>
                        : own.value !== null ? `${own.value} ${own.unit ?? ""}`
                          : own.valid_until ? TEXT.analysis.validUntil(dmy(own.valid_until)) : own.name}</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
    </details>
  );
}

function Row({ o, jobs }: { o: Opportunity; jobs: WorkJob[] }) {
  const { tender: t } = o;
  const action = nextAction(o, hours);
  const states = stepStates(o);
  const finished = nextStep(o) === null;
  return (
    <li><Tid big id={t.id} />
      <div><h3><a href={stepHref(action.step, t.id)}>{t.name}</a></h3>
        <p className="muted small">{TEXT.deadline} {dmy(t.deadline)}, {TEXT.daysLeft(daysLeft(t.deadline))}{t.is_synthetic && ` · ${TEXT.synthetic}`}{t.source_url && <> · <a className="text-link" href={t.source_url} target="_blank" rel="noreferrer">{T.source}</a></>}</p>
        <p className="small">{finished ? TEXT.todo.finished : <><b>{TEXT.todo.step(stepNo(action.step), TEXT.steps.name[action.step])}.</b> {action.text}</>}</p>
        <div className={`step-pips c${hue(t.id)}`} aria-hidden="true">{STEPS.map((s) => <i key={s} className={states[s]} />)}</div>
        {jobs.length > 0 && <p className="small"><a className="text-link" href={`#/portfolio/work/${t.id}`}>{T.work(jobs.filter((j) => j.status === "VERIFIED").length, jobs.length, jobs.filter((j) => j.kind === "shared").length)}</a></p>}</div>
      <QualificationBadge value={o.qualification} />
      <a className={finished ? "button" : "button primary"} href={stepHref(action.step, t.id)}>{finished ? T.view : action.button}</a>
    </li>
  );
}

export default function Mine() {
  const { opportunities } = useWorkspace();
  const work = useLoad(api.work, [opportunities]).data;
  const [query, setQuery] = useState("");
  const rows = opportunities.filter((o) => plain(`${o.tender.id} ${o.tender.name} ${o.tender.code ?? ""}`).includes(plain(query.trim()))).sort(byDeadline);
  const read = opportunities.filter((o) => o.rows.length > 0).sort((a, b) => a.tender.id.localeCompare(b.tender.id));
  const qualified = opportunities.filter((o) => o.qualification === "QUALIFIED").length;
  return (
    <>
      <OppHead tab="mine" />
      <dl className="kpis three">
        <Kpi label={T.kpi.all} value={opportunities.length} note={T.kpi.allNote} />
        <Kpi label={T.kpi.ok} value={qualified} note={T.kpi.okNote} />
        <Kpi label={T.kpi.rest} value={opportunities.length - qualified} note={T.kpi.restNote} />
      </dl>
      <section className="panel pad">
        <div className="line"><h2>{T.title}</h2><div className="toolbar">
          {opportunities.length > 5 && <input type="search" className="narrow" placeholder={T.search} aria-label={T.search} value={query} onChange={(e) => setQuery(e.target.value)} />}
          <a className="button" href="#/new"><Icon name="upload" />{T.add}</a></div></div>
        {rows.length === 0 ? <p className="muted">{T.empty}</p> : <ul className="rows">{rows.map((o) => <Row key={o.tender.id} o={o} jobs={work?.jobs.filter((j) => j.tender_ids.includes(o.tender.id)) ?? []} />)}</ul>}
      </section>
      {read.length > 1 && <Comparison list={read} />}
      <FootBar title={T.foot(qualified)} note={T.footNote}><a className="button primary" href="#/portfolio/plan">{T.toPlan}<Icon name="arrow" /></a></FootBar>
    </>
  );
}
