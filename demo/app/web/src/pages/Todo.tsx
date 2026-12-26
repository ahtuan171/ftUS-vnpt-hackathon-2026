import { nextAction, nextStep, stepHref, stepNo, byDeadline } from "../steps";
import type { Opportunity } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Deadline, hours, Icon, PageHead, Reasons, RecBadge } from "../ui";

const T = TEXT.todo;

function Item({ o }: { o: Opportunity }) {
  const { tender: t } = o;
  const action = nextAction(o, hours);
  const done = nextStep(o) === null;
  return (
    <li className="panel queue-item">
      <div>
        <p className="muted small"><span className="id">{t.id}</span> {t.name}</p>
        <h2>{action.text}</h2>
        <p className="meta"><span className="muted">{done ? T.finished : T.step(stepNo(action.step), TEXT.steps.name[action.step])}</span><Deadline o={o} />{t.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}</p>
        {o.rows.length > 0 && <details><summary>{TEXT.why.title}</summary><RecBadge value={o.recommendation} /><Reasons o={o} /></details>}
      </div>
      <a className={done ? "button" : "button primary"} href={done ? `#/report/${t.id}` : stepHref(action.step, t.id)}>{action.button}<Icon name="arrow" /></a>
    </li>
  );
}

export default function Todo() {
  const { opportunities } = useWorkspace();
  const open = opportunities.filter((o) => nextStep(o)).sort(byDeadline);
  const done = opportunities.filter((o) => !nextStep(o)).sort(byDeadline);
  return (
    <>
      <PageHead title={T.title} sub={T.sub}><a className="button outline" href="#/discover"><Icon name="search" />{T.find}</a></PageHead>
      {open.length === 0 ? <section className="panel state small"><Icon name="ok" size={32} /><p>{T.empty}</p></section>
        : <ul className="queue">{open.map((o) => <Item key={o.tender.id} o={o} />)}</ul>}
      {done.length > 0 && <><h2>{T.done(done.length)}</h2><ul className="queue">{done.map((o) => <Item key={o.tender.id} o={o} />)}</ul></>}
      <p className="muted small">{T.note}</p>
    </>
  );
}
