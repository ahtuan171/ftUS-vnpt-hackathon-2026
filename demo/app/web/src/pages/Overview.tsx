import { useState, type ReactNode } from "react";
import { daysLeft, isHighFit, viewOf, type Opportunity, type Recommendation, type Tally } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import {
  Badge, clock, Deadline, Dimensions, evidenceText, evidenceTone, hours, Icon, Kpi, PageHead, Reasons, RecBadge, resourceText, resourceTone,
  Score, worstTone, type Tone,
} from "../ui";

const T = TEXT.overview;
const GROUPS = ["legal", "certificate", "financial", "experience", "technical"];
const RECS: Recommendation[] = ["join", "consider", "skip"];
const DUE_SOON_DAYS = 7;

function OpportunityCard({ o }: { o: Opportunity }) {
  const { tender: t } = o;
  const evidence = o.blockers[0] ?? o.rows[0];
  return (
    <article className={`panel opp ${o.recommendation}`} aria-label={`${t.id}, ${t.name}`}>
      <div className="opp-top">
        <div>
          <h3><span className="id">{t.id}</span>{t.name}</h3>
          <p className="meta"><Deadline o={o} />{t.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}</p>
        </div>
        <RecBadge value={o.recommendation} />
      </div>
      <Dimensions o={o} />
      <div className="opp-foot">
        <div><h4>{TEXT.why.title}</h4><Reasons o={o} /></div>
        <div className="actions">
          <a className="button primary" href={`#/analysis/${t.id}`}>{T.analyse(t.id)}</a>
          {evidence && <a className="button" href={`#/analysis/${t.id}/${evidence.requirement.id}`}>{T.evidenceOf}</a>}
        </div>
      </div>
    </article>
  );
}

interface Attention { key: string; tender: string; tone: "bad" | "warn"; title: string; detail: string; href: string; link: string }

function attentionOf(o: Opportunity): Attention[] {
  const id = o.tender.id;
  const waiting = new Set(o.rows.filter((r) => r.requirement.needs_review).map((r) => r.requirement.id));
  const out: Attention[] = o.issues.filter((i) => !waiting.has(i.requirement_id)).map((i) => {
    const row = o.rows.find((r) => r.requirement.id === i.requirement_id);
    return {
      key: i.requirement_id, tender: id, tone: i.severity === "CRITICAL" ? "bad" : "warn",
      title: row ? TEXT.why.failed(row.requirement.text, row.reason) : i.description,
      detail: TEXT.analysis.fix(i.fix), href: `#/analysis/${id}/${i.requirement_id}`, link: TEXT.analysis.seeEvidence,
    };
  });
  if (waiting.size) out.push({
    key: `${id}-confirm`, tender: id, tone: "warn", title: T.confirmRows(waiting.size), detail: T.confirmFix, href: `#/analysis/${id}`, link: T.analyse(id),
  });
  if (o.shortage) out.push({
    key: `${id}-resource`, tender: id, tone: "bad", title: TEXT.why.shortage(o.shortage, hours),
    detail: TEXT.analysis.fix(T.resourceFix), href: "#/resources", link: T.openResource,
  });
  const left = daysLeft(o.tender.deadline);
  if (left >= 0 && left <= DUE_SOON_DAYS && o.pack.status !== "APPROVED") out.push({
    key: `${id}-due`, tender: id, tone: "warn", title: T.dueSoon(left), detail: T.dueFix, href: `#/analysis/${id}`, link: T.analyse(id),
  });
  return out;
}

export default function Overview() {
  const { opportunities: list, plan, planned, runs, activity, ai } = useWorkspace();
  const [filter, setFilter] = useState<Recommendation | null>(null);
  const count = (f: (o: Opportunity) => boolean) => list.filter(f).length;
  const byRec = (r: Recommendation) => count((o) => o.recommendation === r);
  const shown = list.filter((o) => !filter || o.recommendation === filter);
  const attention = list.flatMap(attentionOf).sort((a, b) => Number(a.tone === "warn") - Number(b.tone === "warn"));
  const risky = count((o) => o.blockers.length > 0 || o.feasible === false);
  const cell = (o: Opportunity, type: string): Tally => {
    const views = o.rows.filter((r) => r.requirement.type === type).map(viewOf);
    return { total: views.length, views, met: views.filter((v) => v === "MET").length };
  };
  const state = (key: string, tone: Tone, text: ReactNode) =>
    <td key={key}><span className={`tone ${tone}`}><Icon name={tone} size={16} />{text}</span></td>;

  return (
    <>
      <PageHead title={T.title} sub={T.sub}>
        <a className="button" href="#/copilot"><Icon name="spark" />{TEXT.nav.copilot}</a>
        <a className="button primary" href="#/new"><Icon name="upload" />{TEXT.nav.new}</a>
      </PageHead>
      <dl className="kpis">
        <Kpi label={T.kpi.total} value={list.length} note={T.kpiNote.total} icon="target" />
        <Kpi label={T.kpi.fit} value={count(isHighFit)} note={T.kpiNote.fit} icon="verified" />
        <Kpi label={T.kpi.pending} value={count((o) => o.pack.status !== "APPROVED")} note={T.kpiNote.pending} icon="wait" />
        <Kpi label={T.kpi.risk} value={risky} note={T.kpiNote.risk} icon="risk" tone={risky ? "bad" : undefined} />
      </dl>

      <div className="main-aside">
        <section>
          <div className="section-head">
            <div>
              <h2>{T.opportunities}</h2>
              <p className="muted">{T.headline(byRec("join"), byRec("consider"), byRec("skip"))}. {plan && T.team(plan.selected.length, planned.length, hours(plan.optimized_minutes))}</p>
            </div>
            <div className="segments" role="group" aria-label={T.filterLabel}>
              <button aria-pressed={!filter} onClick={() => setFilter(null)}>{TEXT.opportunities.all}</button>
              {RECS.map((r) => <button key={r} aria-pressed={filter === r} onClick={() => setFilter(r)}>{TEXT.recommendation[r]}</button>)}
            </div>
          </div>
          <div className="stack">
            {shown.map((o) => <OpportunityCard key={o.tender.id} o={o} />)}
            {shown.length === 0 && <p className="panel pad muted">{T.noneInFilter}</p>}
          </div>
          <p className="muted small caption">{T.note}</p>
        </section>

        <section className="panel attention">
          <h2 className="panel-title">{T.attention}</h2>
          {attention.length === 0 && <p className="pad">{T.attentionNone}</p>}
          <ul>
            {attention.map((a) => (
              <li key={a.key} className={a.tone}>
                <div className="line"><Badge tone={a.tone}>{T.severity[a.tone]}</Badge><span className="id">{a.tender}</span></div>
                <b>{a.title}</b>
                <p className="muted">{a.detail}</p>
                <a className="text-link" href={a.href}>{a.link}<Icon name="arrow" size={15} /></a>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="duo">
        <section className="panel">
          <h2 className="panel-title">{T.recent}</h2>
          {runs.length === 0 && <p className="pad muted">{T.recentNone}</p>}
          <ul className="feed">
            {runs.slice(0, 4).map((r) => {
              const o = list.find((x) => x.tender.id === r.tender_id);
              return (
                <li key={r.id}>
                  <div><b>{o ? TEXT.tenderTitle(r.tender_id, o.tender.name) : r.tender_id}</b>
                    <p className="muted small">{clock(r.started_at)}, {TEXT.run.status[r.status].toLowerCase()}{o && r.status !== "failed" && `, ${TEXT.dim.of(o.mandatory.met, o.mandatory.total)} ${TEXT.dim.mandatory.toLowerCase()}`}</p></div>
                  <a className="text-link" href={`#/run/${r.id}`}>{T.seeRun}</a>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="panel">
          <h2 className="panel-title">{T.activity}</h2>
          {activity.length === 0 && <p className="pad muted">{T.activityNone}</p>}
          <ul className="feed">
            {activity.slice(0, 5).map((a, i) => <li key={i}><div>{a.tender_id && <span className="id">{a.tender_id}</span>} {a.text}</div><span className="muted small nowrap">{clock(a.at)}</span></li>)}
          </ul>
        </section>
      </div>

      <section className="panel">
        <h2 className="panel-title">{T.compare}</h2>
        <div className="scroll">
          <table className="matrix">
            <thead><tr><th>{T.group}</th>{list.map((o) => <th key={o.tender.id}><b>{o.tender.id}</b> {o.tender.name}</th>)}</tr></thead>
            <tbody>
              {GROUPS.map((g) => (
                <tr key={g}>
                  <th scope="row">{TEXT.type[g]}</th>
                  {list.map((o) => {
                    const t = cell(o, g);
                    return t.total ? state(o.tender.id, worstTone(t), <Score tally={t} />) : <td key={o.tender.id} className="muted">{T.none}</td>;
                  })}
                </tr>
              ))}
              <tr><th scope="row">{TEXT.dim.evidence}</th>{list.map((o) => state(o.tender.id, evidenceTone(o), evidenceText(o)))}</tr>
              <tr><th scope="row">{TEXT.dim.resource}</th>{list.map((o) => state(o.tender.id, resourceTone(o), resourceText(o)))}</tr>
              <tr><th scope="row">{TEXT.opportunities.filter.rec}</th>{list.map((o) => <td key={o.tender.id}><RecBadge value={o.recommendation} /></td>)}</tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel how">
        <h2>{T.how}</h2>
        <ol>{T.steps.map(([who, what, detail]) => (
          <li key={what}><span className="who">{who}</span><b>{what}</b><span className="muted">{detail}</span></li>
        ))}</ol>
        <p className="muted">{T.aiState(ai)}</p>
      </section>
    </>
  );
}
