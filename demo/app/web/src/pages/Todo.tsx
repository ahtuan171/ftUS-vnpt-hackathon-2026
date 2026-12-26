import { nextAction, nextStep, stepHref, stepNo, byDeadline } from "../steps";
import type { Opportunity } from "../decision";
import { api } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Deadline, hours, Icon, PageHead, useLoad, Reasons, RecBadge } from "../ui";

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
      <a className={done ? "button" : "button primary"} href={done ? `#/bid/${t.id}` : stepHref(action.step, t.id)}>{action.button}<Icon name="arrow" /></a>
    </li>
  );
}

/** Việc không thuộc riêng gói nào: việc chung nhiều gói đang chờ, và hồ sơ còn mục chặn. */
function Team() {
  const { opportunities } = useWorkspace();
  const list = [...(useLoad(api.next, [opportunities]).data ?? [])].sort((a, b) => b.tender_ids.length - a.tender_ids.length);
  if (list.length === 0) return null;
  return (
    <section className="panel"><h2 className="panel-title">{T.team}</h2><p className="pad muted small">{T.teamNote}</p>
      <ul className="feed">{list.map((n) => (
        <li key={n.title}><div><b>{n.title}</b> {n.tender_ids.map((t) => <span key={t} className="id">{t}</span>)}<p className="muted small">{n.detail}</p></div>
          <a className="button" href={n.kind === "bid" ? `#/bid/${n.tender_ids[0]}/check` : "#/portfolio/work"}>{n.kind === "bid" ? T.openBid : T.openWork}<Icon name="arrow" /></a></li>))}</ul></section>
  );
}

export default function Todo() {
  const { opportunities } = useWorkspace();
  const open = opportunities.filter((o) => nextStep(o)).sort(byDeadline);
  const done = opportunities.filter((o) => !nextStep(o)).sort(byDeadline);
  const waiting = useLoad(api.analysis, [opportunities]).data?.groups.filter((g) => !g.problem && (g.status === "READY" || g.status === "STALE")) ?? [];
  return (
    <>
      <PageHead title={T.title} sub={T.sub}><a className="button outline" href="#/discover"><Icon name="search" />{T.find}</a></PageHead>
      {open.length === 0 ? <section className="panel state small"><Icon name="ok" size={32} /><p>{T.empty}</p></section>
        : <ul className="queue">{open.map((o) => <Item key={o.tender.id} o={o} />)}</ul>}
      {waiting.length > 0 && (
        <ul className="queue"><li className="panel queue-item"><div><p className="muted small">{waiting.map((g) => g.name).join(", ")}</p><h2>{TEXT.shared.pending(waiting.length)}</h2><p className="muted">{TEXT.shared.pendingNote}</p></div>
          <a className="button primary" href="#/portfolio/shared">{TEXT.shared.open}<Icon name="arrow" /></a></li></ul>
      )}
      <Team />
      {done.length > 0 && <><h2>{T.done(done.length)}</h2><ul className="queue">{done.map((o) => <Item key={o.tender.id} o={o} />)}</ul></>}
      <p className="muted small">{T.note}</p>
    </>
  );
}
