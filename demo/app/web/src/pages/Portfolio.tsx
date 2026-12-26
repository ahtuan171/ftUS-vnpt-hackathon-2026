import { useEffect, useState, type ReactNode } from "react";
import { api, type Delivery, type Objective, type Overview, type Plan } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, clock, dmy, ErrorNote, hours, Icon, PageHead, useLoad } from "../ui";
import Shared from "./Shared";
import WorkBoard from "./Work";

const T = TEXT.portfolio;
type Tab = keyof typeof T.tabs;

/** Chọn vai vì bản demo chưa có đăng nhập. Server vẫn kiểm tra quyền của vai được chọn. */
export function RoleSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { staff } = useWorkspace();
  return <label className="role">{TEXT.as}<select value={value} onChange={(e) => onChange(e.target.value)}>{staff.map((s) => <option key={s.id} value={s.id}>{s.id}, {s.role}</option>)}</select></label>;
}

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
  return <label className="role">{id}<input inputMode="numeric" size={6} aria-label={T.profit(id)} placeholder={T.noProfit} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") save(); }} /></label>;
}

function PlanTab({ data, objective, setObjective, reload }: { data: Overview; objective: Objective; setObjective: (o: Objective) => void; reload: () => void }) {
  const { run, busy, hours: cap } = useWorkspace();
  const work = useLoad(api.work, [data]).data;
  const [who, setWho] = useState("NV1");
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const { shared, separate } = data.main;
  const act: Act = (action) => { run(action, TEXT.done).then((e) => { setError(e); reload(); }); };
  const approve = () => run(() => api.approvePlan(who, cap, objective, reason), T.approveDone).then((e) => { setError(e); if (!e) location.hash = "#/portfolio/work"; });
  return (
    <>
      <ErrorNote message={error} />
      {work?.stale && <p className="notice"><Icon name="warn" />{T.stale}</p>}
      <section className="panel pad stack tight">
        <div className="line"><h2>{T.main}</h2>{work && <span className="muted small">{T.approved(work.approver, clock(work.approved_at))}</span>}</div>
        <p className="muted">{T.mainNote} <a className="text-link" href="#/portfolio/shared">{T.groups(data.groups.approved, data.groups.total)}</a></p>
        <div className="toolbar"><label className="role">{T.objective}<select value={objective} onChange={(e) => setObjective(e.target.value as Objective)}>{Object.entries(T.objectives).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {objective === "profit" && Object.entries(data.profits).map(([id, v]) => <ProfitInput key={`${id}${v}`} id={id} value={v} act={act} />)}</div>
        {objective === "profit" && <p className="muted small">{T.profitNote}</p>}
        {work?.reason && <p className="muted small">{T.acceptedReason(work.reason)}</p>}
        {shared.selected.length === 0 ? <p>{T.none}</p> : (
          <>
            <div className="plans">
              {([[T.shared, shared], [T.separate, separate]] as const).map(([name, p]) => (
                <div key={name} className={`plan ${p === shared ? "on" : ""}`}><b>{name}</b><span className="answer">{T.count(p.selected.length)}</span>
                  <p>{TEXT.list(p.selected)}</p><p className="muted">{T.hours(hours(p.optimized_minutes), hours(p.baseline_minutes))}</p></div>
              ))}
            </div>
            {data.same_set.tender_ids.length > 1 && <p>{T.sameSet(TEXT.list(data.same_set.tender_ids), hours(data.same_set.separate_minutes), hours(data.same_set.shared_minutes))}</p>}
            {data.warnings.length > 0 && <div className="notice stack tight"><p><Icon name="warn" /> {T.warnings(data.warnings.length)}{data.missing_efforts.length > 0 && <> <a className="text-link" href="#/portfolio/shared">{T.enterHours}</a></>}</p><ul className="reasons">{data.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              <input aria-label={T.reason} placeholder={T.reason} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></div>}
            <div className="toolbar"><RoleSelect value={who} onChange={setWho} /><button className="primary" disabled={busy || (data.warnings.length > 0 && !reason.trim())} onClick={approve}><Icon name="verified" />{T.approve}</button>
              {work && <a className="button" href="#/portfolio/work">{T.go}<Icon name="arrow" /></a>}</div>
          </>
        )}
      </section>
      {data.outside.length > 0 && (
        <section className="panel"><h2 className="panel-title">{T.outside}</h2>
          <ul className="feed">{data.outside.map((o) => <li key={o.tender_id}><div><span className="id">{o.tender_id}</span> {o.reason}</div><a className="text-link" href={`#/fix/${o.tender_id}`}>{T.fix}</a></li>)}</ul>
          {data.conditional && <p className="note"><b>{T.conditional}:</b> {T.chosen(data.conditional.selected.length, TEXT.list(data.conditional.selected))}, {T.hours(hours(data.conditional.optimized_minutes), hours(data.conditional.baseline_minutes))}. {T.conditionalNote}</p>}
        </section>
      )}
      {data.delivery.length > 0 && <section className="panel"><h2 className="panel-title">{T.delivery}</h2><p className="pad muted small">{T.deliveryNote}</p>
        <Table head={Object.values(T.deliveryCols)}>{data.delivery.map((d) => <SupplyRow key={`${d.id ?? d.name}${d.stock}${d.weekly}`} d={d} act={act} />)}</Table></section>}
      {shared.jobs.length > 0 && (
        <>
          <section className="panel pad"><h2>{T.schedule}</h2><p className="muted small">{T.scheduleNote(String(data.day_hours))}</p><Gantt plan={shared} /></section>
          <section className="panel pad"><h2>{T.checks}</h2><p className="muted small">{T.checkNote}</p><Checks plan={shared} /></section>
        </>
      )}
    </>
  );
}

export default function Portfolio({ tab, focus }: { tab?: string; focus?: string }) {
  const { hours: cap, tasks, opportunities } = useWorkspace();
  const [objective, setObjective] = useState<Objective>("count");
  const { data, error, reload } = useLoad(() => api.overview(cap, objective), [JSON.stringify(cap), tasks, opportunities.length, objective]);
  const show = (tab && tab in T.tabs ? tab : null) as Tab | null;
  // Chưa duyệt nhóm nào thì việc cần làm trước là duyệt nhóm.
  useEffect(() => { if (!show && data) location.replace(`#/portfolio/${data.groups.approved ? "plan" : "shared"}`); }, [show, data]);
  return (
    <>
      <PageHead title={T.title} sub={T.sub} />
      <div className="segments start" role="group" aria-label={T.title}>{(Object.keys(T.tabs) as Tab[]).map((k) => <a key={k} href={`#/portfolio/${k}`} aria-current={k === show ? "true" : undefined}>{T.tabs[k]}</a>)}</div>
      <ErrorNote message={error} />
      {show === "work" ? <WorkBoard key={focus} focus={focus} /> : show === "shared" ? <Shared focus={focus} /> : !data || !show ? <p className="muted">{TEXT.loading}</p> : <PlanTab data={data} objective={objective} setObjective={setObjective} reload={reload} />}
    </>
  );
}
