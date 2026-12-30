import { api } from "../api";
import { byDeadline, nextAction, nextStep, stepHref, STEPS, stepStates, tenderHref } from "../steps";
import { daysLeft, viewOf } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { dmy, hours, hue, Icon, QualificationBadge, Tid, useLoad } from "../ui";
import { Sheets } from "../Sheets";
import { BriefStrip, InsightSection } from "../InsightCard";
import { companyInsights, executiveBrief } from "../insights";
import { DemoStages, ImpactDetails } from "./Impact";

const T = TEXT.todo;
interface Item { ids: string[]; title: string; note: string; button: string; href: string }

/** Tổng quan: một việc nên làm ngay, các việc còn lại, rồi tới số liệu. */
export default function Todo({ showImpact }: { showImpact: boolean }) {
  const w = useWorkspace();
  const { opportunities } = w;
  const analysis = useLoad(api.analysis, [opportunities]).data;
  const team = useLoad(api.next, [opportunities]).data ?? [];
  const work = useLoad(api.work, [opportunities]).data;
  const m = useLoad(api.metrics, [opportunities]).data;
  const waiting = analysis?.groups.filter((g) => !g.problem && (g.status === "READY" || g.status === "STALE")) ?? [];
  const qualified = opportunities.filter((o) => o.qualification === "QUALIFIED");

  const items: Item[] = opportunities.filter((o) => nextStep(o)).sort(byDeadline).map((o) => {
    const a = nextAction(o, hours);
    return { ids: [o.tender.id], title: a.text, note: `${o.tender.name} · ${TEXT.deadline.toLowerCase()} ${dmy(o.tender.deadline)}, ${TEXT.daysLeft(daysLeft(o.tender.deadline))}`, button: a.button, href: stepHref(a.step, o.tender.id) };
  });
  if (waiting.length > 0) items.push({ ids: [], title: TEXT.shared.pending(waiting.length), note: waiting.map((g) => g.name).join(", "), button: TEXT.shared.open, href: "#/portfolio/shared" });
  else if (!work && qualified.length > 0) items.push({ ids: [], title: T.choose, note: T.chooseNote, button: TEXT.space.optimize, href: "#/portfolio/plan" });
  items.push(...[...team].sort((a, b) => b.tender_ids.length - a.tender_ids.length).map((n) => ({
    ids: n.tender_ids, title: n.title, note: n.detail, button: n.kind === "bid" ? T.openBid : T.openWork, href: n.kind === "bid" ? `#/bid/${n.tender_ids[0]}/check` : "#/portfolio/work" })));
  const [first, ...rest] = items;
  const live = analysis?.groups.filter((g) => !g.problem && g.status !== "REJECTED") ?? [];
  const byId = [...opportunities].map((o) => o.tender.id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  // Chưa gom việc thì hình chỉ để minh họa, không có dấu đã duyệt.
  const picture = live.length > 0 && analysis
    ? { tenders: analysis.run.tender_ids, blocks: live.map((g) => ({ ids: g.tender_ids, on: g.status === "APPROVED" })), label: TEXT.shared.picture(live.filter((g) => g.status === "APPROVED").length, live.length) }
    : { tenders: byId.slice(0, 3), blocks: Array.from({ length: 5 }, () => ({ ids: byId, on: true })), plain: true };
  const H = TEXT.home;
  const all = opportunities.flatMap((o) => o.rows);
  const nearest = opportunities.map((o) => o.tender.deadline).filter((d) => daysLeft(d) >= 0).sort()[0];
  const metrics = [
    { name: H.tenders, value: `${opportunities.length}`, href: "#/mine" },
    { name: H.deadline, value: nearest ? TEXT.daysLeft(daysLeft(nearest)) : H.none, href: "#/mine" },
    { name: H.met, value: `${all.filter((r) => viewOf(r) === "MET").length}/${all.length}`, href: "#/company" },
    { name: H.capacity, value: `${Object.values(w.hours).reduce((n, h) => n + h, 0)} ${TEXT.hour}`, href: "#/staff" },
  ];
  const card = (i: Item) => (
    <li key={i.title + i.href}>{i.ids.length === 1 ? <Tid big id={i.ids[0]} /> : <span className="tile-id shared"><Icon name="layers" /></span>}
      <div><b>{i.title}</b><p className="muted small">{i.ids.length > 1 && `${i.ids.join(", ")} · `}{i.note}</p></div><a className="button" href={i.href}>{i.button}</a></li>
  );
  return (
    <>
      <section className="band home"><i /><i />
        <div className="glass next-card">
          <p>{T.next}</p><h1>{!first ? T.allDone : first.ids.length > 0 && first.ids.length < 4 && !first.ids.some((x) => first.title.includes(x)) ? T.about(first.ids.join(", "), first.title) : first.title}</h1><p>{first ? first.note : T.allDoneNote}</p>
          <div className="toolbar"><a className="button primary" href={first?.href ?? "#/discover"}>{first?.button ?? T.find}<Icon name="arrow" /></a><a className="button" href="#/portfolio/shared">{T.sharedWork}</a></div>
        </div>
        <div className="home-side"><Sheets {...picture} />
          <ul className="metrics" aria-label={H.metrics}>{metrics.map((x) => <li key={x.name}><a href={x.href}><span>{x.name}</span><b>{x.value}</b></a></li>)}</ul></div>
      </section>
      <InsightSection title={TEXT.insight.overview} items={companyInsights(w)} limit={2} summary={<BriefStrip b={executiveBrief(w)} />} prompt={TEXT.assist.local.risk} />
      {rest.length > 0 && <section><h2>{T.waiting(rest.length)}</h2>
        <ul className="cards">{rest.slice(0, 4).map(card)}</ul>
        {rest.length > 4 && <details className="plain-details"><summary>{T.others(rest.length - 4)}</summary><ul className="cards">{rest.slice(4).map(card)}</ul></details>}</section>}
      <section><div className="line"><h2>{TEXT.following}</h2><a className="button" href="#/discover"><Icon name="search" size={16} />{T.find}</a></div>
        <div className="scroll"><table className="clean">
          <thead><tr>{T.cols.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{[...opportunities].sort(byDeadline).map((o) => { const { tender: t } = o; const step = nextStep(o); const states = stepStates(o); return (
            <tr key={t.id}><th scope="row"><a href={tenderHref(t.id)}><Tid id={t.id} /><span>{t.name}</span></a></th>
              <td><div className={`step-pips c${hue(t.id)}`} aria-hidden="true">{STEPS.map((k) => <i key={k} className={states[k]} />)}</div><span className="muted small">{step ? TEXT.steps.name[step] : T.finished}</span></td>
              <td className="nowrap">{dmy(t.deadline)}<span className="muted small block">{TEXT.daysLeft(daysLeft(t.deadline))}</span></td>
              <td><QualificationBadge value={o.qualification} /></td></tr>); })}</tbody></table></div></section>
      <details className="panel" open={showImpact || undefined}><summary>{TEXT.impact.title}</summary><div className="pad stack tight"><ImpactDetails m={m} /></div></details>
      <DemoStages />
      <p className="muted small">{T.note}</p>
    </>
  );
}
