import { useEffect, useState, type ReactNode } from "react";
import { api, type Delivery, type Objective, type Overview, type Plan } from "../api";
import { APPROVER, useWorkspace } from "../store";
import { FootBar, OppHead, SpaceHead } from "../Hub";
import { Sheet } from "../Panel";
import { tenderHref } from "../steps";
import { TEXT } from "../text";
import { Badge, clock, dmy, ErrorNote, hours, Icon, Kpi, QualificationBadge, Tid, useLoad } from "../ui";
import Shared from "./Shared";
import WorkBoard from "./Work";

const T = TEXT.portfolio;

export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="scroll"><table><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);

/** Mỗi hàng một người, mỗi ô một việc, đặt theo ngày. */
function Gantt({ plan }: { plan: Plan }) {
  const { staff } = useWorkspace();
  const end = Math.max(1, ...plan.jobs.map((j) => j.end));
  return (
    <div className="scroll"><div className="gantt">
      {staff.map((s) => (
        <div key={s.id} className="gantt-row"><span><b>{s.id}</b> <span className="muted small">{s.role}</span></span>
          <div className="gantt-line">{plan.jobs.filter((j) => j.staff_id === s.id).map((j) => (
            <i key={j.id} className={j.kind} style={{ left: `${(j.start / end) * 100}%`, width: `${((j.end - j.start) / end) * 100}%` }}
              title={`${j.name}, ${TEXT.list(j.tender_ids)}: ${dmy(j.start_date)} đến ${dmy(j.end_date)}, ${hours(j.minutes)} ${TEXT.hour}`}>{j.end - j.start > end / 14 ? (j.kind === "shared" ? j.name : `${j.tender_ids[0]} ${j.name}`) : ""}</i>
          ))}</div></div>
      ))}
      <div className="gantt-row muted small"><span /><div className="line"><span>{plan.jobs[0] && dmy(plan.jobs[0].start_date)}</span><span>{plan.jobs.length > 0 && dmy(plan.jobs.map((j) => j.end_date).sort().at(-1)!)}</span></div></div>
    </div></div>
  );
}

const Checks = ({ plan }: { plan: Plan }) => (
  <ul className="reasons">{plan.checks.map((c) => <li key={c.name}><span className={`tone ${c.ok ? "ok" : "bad"}`}><Icon name={c.ok ? "ok" : "bad"} /></span>{c.name}{c.problems.length > 0 && `: ${c.problems.join(", ")}`}</li>)}</ul>
);

type Act = (action: () => Promise<unknown>) => void;

function SupplyRow({ d, act }: { d: Delivery; act: Act }) {
  const { busy } = useWorkspace();
  const [stock, setStock] = useState(String(d.stock ?? ""));
  const [weekly, setWeekly] = useState(String(d.weekly ?? ""));
  const valid = /^\d{1,7}$/.test(stock) && /^\d{1,7}$/.test(weekly);
  const changed = Number(stock) !== d.stock || Number(weekly) !== d.weekly;
  const input = (label: string, value: string, set: (v: string) => void) => <input inputMode="numeric" size={5} aria-label={`${label}, ${d.name}`} value={value} onChange={(e) => set(e.target.value)} />;
  return (
    <tr><td>{d.name}</td><td>{Object.entries(d.demand).map(([t, n]) => `${t}: ${n.toLocaleString("vi-VN")}`).join(", ") || "–"}</td>
      <td>{d.id ? input(T.deliveryCols.stock, stock, setStock) : "–"}</td><td>{d.id ? input(T.deliveryCols.weekly, weekly, setWeekly) : "–"}</td>
      <td><Badge tone={d.ok ? "ok" : d.ok === false ? "bad" : "warn"}>{T.deliveryState[d.ok ? "ok" : d.ok === false ? "bad" : "unknown"]}</Badge>{!d.ok && <span className="muted small block">{d.detail}</span>}
        {d.id && changed && <button className="small" disabled={busy || !valid} onClick={() => act(() => api.setSupply(d.id!, Number(stock), Number(weekly)))}>{T.saveSupply}</button>}</td></tr>
  );
}

function ProfitInput({ id, value, act }: { id: string; value: number | null; act: Act }) {
  const [text, setText] = useState(value === null ? "" : String(value / 1e6));
  const save = () => { if (/^\d{1,8}$/.test(text) && Number(text) * 1e6 !== value) act(() => api.setProfit(id, Number(text) * 1e6)); };
  return <input inputMode="numeric" size={6} aria-label={T.profit(id)} placeholder={T.noProfit} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />;
}

/** Giờ mỗi người đã nhận trong phương án đang xem, kèm chỗ chỉnh giờ. */
function Capacity({ plan }: { plan: Plan }) {
  const { staff, hours: cap, setHours, restoreHours } = useWorkspace();
  const R = TEXT.resources;
  const edited = staff.some((s) => cap[s.id] !== s.hours);
  return (
    <section className="panel pad stack tight">
      <div className="line"><h2>{T.capacity}</h2><b>{staff.reduce((n, s) => n + cap[s.id], 0)} {TEXT.hour}</b></div>
      <ul className="bars">{staff.map((s) => {
        const used = plan.jobs.filter((j) => j.staff_id === s.id).reduce((n, j) => n + j.minutes, 0);
        return <li key={s.id}><p className="line"><span><b>{s.id}</b> {s.role}</span><b>{hours(used)} / {cap[s.id]} {TEXT.hour}</b></p><progress aria-label={R.hoursOf(s.id)} max={Math.max(1, cap[s.id] * 60)} value={used} /></li>;
      })}</ul>
      <details className="plain-details"><summary>{T.adjust}</summary>
        <div className="stack tight">{staff.map((s) => (
          <label key={s.id} className="slider"><span className="line"><span>{s.id} {s.role}</span><b>{cap[s.id]} {TEXT.hour}</b></span>
            <input type="range" min={0} max={40} value={cap[s.id]} aria-label={R.hoursOf(s.id)} aria-valuetext={`${cap[s.id]} ${TEXT.hour}`} onChange={(e) => setHours(s.id, Number(e.target.value))} /></label>))}
          {edited && <button onClick={restoreHours}>{R.restore}</button>}</div></details>
    </section>
  );
}

interface TabProps { data: Overview; objective: Objective; setObjective: (o: Objective) => void; reload: () => void }

/** Chọn tập gói trước khi dự thầu. Chưa duyệt nhóm thì số ở đây là mô phỏng và được ghi rõ. */
function PlanTab({ data, objective, setObjective, reload }: TabProps) {
  const { run, busy, opportunities, hours: cap } = useWorkspace();
  const work = useLoad(api.work, [data]).data;
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act: Act = (action) => { run(action, TEXT.done).then((e) => { setError(e); reload(); }); };
  const { shared, separate } = data.main;
  const simulated = !work && (data.groups.total === 0 || data.groups.approved < data.groups.total);
  const p = simulated ? data.potential : shared;
  const total = Object.values(cap).reduce((n, h) => n + h, 0);
  const worth = (ids: string[]) => { const known = ids.map((id) => data.profits[id]).filter((v) => v != null); return known.length > 0 && objective === "profit" ? `${T.money(known.reduce((n, v) => n + v, 0))} · ` : ""; };
  const alone = (id: string) => data.tasks.filter((t) => t.tender_ids.includes(id)).reduce((n, t) => n + t.minutes, 0);
  const commit = () => run(async () => {
    for (const id of p.selected) if (opportunities.find((o) => o.tender.id === id)?.pack.status !== "APPROVED") await api.approve(id, APPROVER);
    await api.analyse(p.selected);
  }, T.confirmed).then((e) => { setError(e); if (!e) location.hash = "#/portfolio/shared"; });
  const problems = p.checks.filter((c) => !c.ok);
  const delivery = simulated ? data.potential_delivery : data.delivery;
  const short = delivery.filter((d) => !d.ok);
  return (
    <>
      <ErrorNote message={error} />
      {work?.stale && <p className="notice"><Icon name="warn" />{T.stale}</p>}
      <section className="panel pad stack tight intro">
        <div className="line"><div><h2>{T.title}</h2><p className="muted">{T.sub}</p></div><span className="pill violet">{work ? T.committed : T.simulated}</span></div>
        <div className="toolbar"><label className="role">{T.objective}<select value={objective} onChange={(e) => setObjective(e.target.value as Objective)}>{Object.entries(T.objectives).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
        {objective === "profit" && <p className="muted small">{T.profitNote}</p>}
      </section>
      <section className="hero">
        <div><p className="eyebrow">{T.proposed}</p><h2>{p.selected.length ? `${worth(p.selected)}${T.packs(p.selected.length)}` : T.nothing}</h2>
          <p>{p.selected.length ? `${T.heroNote(p.selected.join(" · "), hours(p.optimized_minutes), String(total))}, ${simulated ? T.heroSim : T.heroReal}.` : T.none}</p></div>
        <span className="pill violet">{simulated ? T.uncommitted : work ? T.approved(work.approver, clock(work.approved_at)) : T.byApproved}</span>
      </section>
      <dl className="kpis three">
        <Kpi label={T.ifSeparate} value={T.packs(separate.selected.length)} note={worth(separate.selected) + T.hoursOnly(hours(separate.optimized_minutes))} />
        <Kpi label={T.ifShared} value={T.packs(p.selected.length)} note={worth(p.selected) + T.hoursOnly(hours(p.optimized_minutes))} />
        <Kpi label={T.saving} value={hours(p.baseline_minutes - p.optimized_minutes)} unit={TEXT.hour} note={T.savingNote} />
      </dl>
      <div className="duo">
        <Capacity plan={p} />
        <section className="panel pad stack tight"><h2>{T.before}</h2><p className="muted">{T.beforeNote}</p>
          {data.outside.length === 0 && short.length === 0 && problems.length === 0 && <p className="notice done"><Icon name="ok" />{T.allIn}</p>}
          {data.outside.map((o) => <p key={o.tender_id} className="notice line"><span><b>{o.tender_id}</b> {o.reason}</span><a className="text-link" href={`#/fix/${o.tender_id}`}>{T.fix}</a></p>)}
          {data.conditional && <p className="muted small">{T.conditional}: {T.chosen(data.conditional.selected.length, TEXT.list(data.conditional.selected))}. {T.conditionalNote}</p>}
          {short.map((d) => <p key={d.name} className="notice"><Icon name="warn" /><span><b>{d.name}</b> {d.detail}</span></p>)}
          {problems.map((c) => <p key={c.name} className="notice"><Icon name="warn" />{c.name}: {c.problems.join(", ")}</p>)}
        </section>
      </div>
      {Object.keys(data.profits).length > 0 && (
        <section className="panel"><h2 className="panel-title">{T.considered}</h2>
          <Table head={Object.values(T.consideredCols)}>{Object.entries(data.profits).map(([id, v]) => {
            const out = p.excluded.find((e) => e.tender_id === id);
            const on = p.selected.includes(id);
            return <tr key={`${id}${v}`}><td><a className="text-link" href={tenderHref(id)}>{id}</a><span className="block">{opportunities.find((o) => o.tender.id === id)?.tender.name}</span></td><td className="nowrap">{hours(alone(id))} {TEXT.hour}</td><td><ProfitInput id={id} value={v} act={act} /></td>
              <td><Badge tone={on ? "ok" : "warn"}>{on ? T.picked : T.notPicked}</Badge><span className="muted small block">{on ? T.fits : out && TEXT.why.shortage(out, hours)}</span></td></tr>;
          })}</Table></section>
      )}
      {delivery.length > 0 && <details className="panel"><summary>{T.delivery}</summary><p className="pad muted small">{T.deliveryNote}</p>
        <Table head={Object.values(T.deliveryCols)}>{delivery.map((d) => <SupplyRow key={`${d.id ?? d.name}${d.stock}${d.weekly}`} d={d} act={act} />)}</Table></details>}
      {p.jobs.length > 0 && <details className="panel"><summary>{T.method}</summary><div className="pad stack tight"><p className="muted small">{T.scheduleNote(String(data.day_hours))}</p><Gantt plan={p} /><h3>{T.checks}</h3><p className="muted small">{T.checkNote}</p><Checks plan={p} /></div></details>}
      <FootBar title={`${worth(p.selected)}${T.packs(p.selected.length)}`} note={work ? T.approved(work.approver, clock(work.approved_at)) : T.toSharedNote}>
        {work && !work.stale ? <><a className="button" href="#/portfolio/shared">{TEXT.space.steps.shared}</a><a className="button primary" href="#/portfolio/work">{T.go}<Icon name="arrow" /></a></>
          : <button className="primary" disabled={busy || p.selected.length === 0} onClick={() => setConfirming(true)}>{T.toShared}<Icon name="arrow" /></button>}</FootBar>
      {confirming && (
        <Sheet title={T.confirmTitle} onClose={() => setConfirming(false)} foot={<><p className="muted">{T.heroNote(p.selected.join(" · "), hours(p.optimized_minutes), String(total))}</p><button className="primary" disabled={busy} onClick={commit}>{T.confirmGo}<Icon name="arrow" /></button></>}>
          <ErrorNote message={error} />
          <p>{T.confirmNote}</p>
          <ul className="rows">{p.selected.map((id) => { const o = opportunities.find((x) => x.tender.id === id)!; return (
            <li key={id}><Tid big id={id} /><div><b>{o.tender.name}</b><p className="muted small">{TEXT.deadline} {dmy(o.tender.deadline)} · {hours(alone(id))} {TEXT.hour}{data.profits[id] != null && ` · ${T.money(data.profits[id]!)}`}</p></div><QualificationBadge value={o.qualification} /></li>); })}</ul>
        </Sheet>)}
    </>
  );
}

/** Ô nhập giờ nằm trong phần nâng cao của bước Gom việc. */
const openAdvanced = () => { const box = document.querySelector<HTMLDetailsElement>("#advanced"); if (box) { box.open = true; box.scrollIntoView({ block: "start" }); } };

/** Cuối bước Gom việc: chỉ tính nhóm đã duyệt, còn cảnh báo thì phải ghi lý do. */
function ApprovePlan({ data, objective, reload }: Omit<TabProps, "setObjective">) {
  const { run, busy, who, hours: cap } = useWorkspace();
  const work = useLoad(api.work, [data]).data;
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { shared } = data.main;
  const left = shared.excluded.map((e) => e.tender_id);
  const approve = () => run(() => api.approvePlan(who, cap, objective, reason), T.approveDone).then((e) => { setError(e); reload(); if (!e) location.hash = "#/portfolio/work"; });
  if (shared.selected.length === 0) return <FootBar title={T.nothing} note={T.none}><a className="button" href="#/mine">{TEXT.nav.opps}</a></FootBar>;
  return (
    <>
      <ErrorNote message={error} />
      {left.length > 0 && <p className="notice"><Icon name="warn" />{T.left(TEXT.list(left))}</p>}
      {data.warnings.length > 0 && <div className="notice stack tight"><p><Icon name="warn" /> {T.warnings(data.warnings.length)}{data.missing_efforts.length > 0 && <> <button className="link" onClick={openAdvanced}>{T.enterHours}</button></>}</p><ul className="reasons">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        <input aria-label={T.reason} placeholder={T.reason} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
      <FootBar title={T.approveTitle(shared.selected.length, hours(shared.optimized_minutes))}
        note={<>{T.approveNote(TEXT.list(shared.selected))}{work && ` ${T.approved(work.approver, clock(work.approved_at))}.`}{work?.reason && ` ${T.acceptedReason(work.reason)}`}</>}>
        <button className="primary" disabled={busy || (data.warnings.length > 0 && !reason.trim())} onClick={approve}><Icon name="verified" />{T.approve}</button>
        {work && <a className="button" href="#/portfolio/work">{T.go}<Icon name="arrow" /></a>}</FootBar>
    </>
  );
}

export type PortfolioTab = "plan" | "shared" | "work";

export default function Portfolio({ tab, focus }: { tab?: string; focus?: string }) {
  const { hours: cap, tasks, opportunities } = useWorkspace();
  const [objective, setObjective] = useState<Objective>("count");
  const { data, error, reload } = useLoad(() => api.overview(cap, objective), [JSON.stringify(cap), tasks, opportunities.length, objective]);
  const show = (["plan", "shared", "work"].includes(tab ?? "") ? tab : null) as PortfolioTab | null;
  // Mở Không gian dự thầu từ menu: đã có kế hoạch thì vào thẳng phần thực hiện.
  useEffect(() => { if (!show) api.work().then((w) => location.replace(`#/portfolio/${w && !w.stale ? "work" : "shared"}`), () => location.replace("#/portfolio/shared")); }, [show]);
  return (
    <>
      {show === "plan" ? <OppHead tab="plan" /> : <SpaceHead step={show ?? "shared"} />}
      <ErrorNote message={error} />
      {show === "work" ? <WorkBoard key={focus} focus={focus} />
        : show === "shared" ? <><Shared focus={focus} />{data && <ApprovePlan data={data} objective={objective} reload={reload} />}</>
          : !data || !show ? <p className="muted">{TEXT.loading}</p> : <PlanTab data={data} objective={objective} setObjective={setObjective} reload={reload} />}
    </>
  );
}
