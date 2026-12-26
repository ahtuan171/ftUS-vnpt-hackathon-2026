import { useState, type ReactNode } from "react";
import { api, type Overview, type Plan } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, clock, dmy, ErrorNote, hours, Icon, PageHead, useLoad, type Tone } from "../ui";
import WorkBoard from "./Work";

const T = TEXT.portfolio;
type Tab = keyof typeof T.tabs;
const TYPE_TONE: Record<Overview["tasks"][number]["reuse_type"], Tone> = { FULL: "ok", PARTIAL: "warn", UNIQUE: "wait", UNVERIFIED: "bad" };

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

function PlanTab({ data }: { data: Overview }) {
  const { run, busy, hours: cap } = useWorkspace();
  const work = useLoad(api.work, [data]).data;
  const [who, setWho] = useState("NV1");
  const [error, setError] = useState<string | null>(null);
  const { shared, separate } = data.main;
  const approve = () => run(() => api.approvePlan(who, cap), T.approveDone).then((e) => { setError(e); if (!e) location.hash = "#/portfolio/work"; });
  return (
    <>
      <ErrorNote message={error} />
      {work?.stale && <p className="notice"><Icon name="warn" />{T.stale}</p>}
      <section className="panel pad stack tight">
        <div className="line"><h2>{T.main}</h2>{work && <span className="muted small">{T.approved(work.approver, clock(work.approved_at))}</span>}</div>
        <p className="muted">{T.mainNote}</p>
        {shared.selected.length === 0 ? <p>{T.none}</p> : (
          <>
            <div className="plans">
              {([[T.shared, shared], [T.separate, separate]] as const).map(([name, p]) => (
                <div key={name} className={`plan ${p === shared ? "on" : ""}`}><b>{name}</b><span className="answer">{T.count(p.selected.length)}</span>
                  <p>{TEXT.list(p.selected)}</p><p className="muted">{T.hours(hours(p.optimized_minutes), hours(p.baseline_minutes))}</p></div>
              ))}
            </div>
            <div className="toolbar"><RoleSelect value={who} onChange={setWho} /><button className="primary" disabled={busy} onClick={approve}><Icon name="verified" />{T.approve}</button>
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
      {shared.jobs.length > 0 && (
        <>
          <section className="panel pad"><h2>{T.schedule}</h2><p className="muted small">{T.scheduleNote(String(data.day_hours))}</p><Gantt plan={shared} /></section>
          <section className="panel pad"><h2>{T.checks}</h2><p className="muted small">{T.checkNote}</p><Checks plan={shared} /></section>
        </>
      )}
    </>
  );
}

const SharedTab = ({ data }: { data: Overview }) => (
  <section className="panel">
    <Table head={[T.cols.task, T.cols.type, T.cols.tender, T.cols.diff, T.cols.hours]}>
      {data.tasks.filter((t) => t.shared || t.reuse_type !== "UNIQUE" || t.requirement_ids.length > 0).concat(data.tasks.filter((t) => !t.shared && t.requirement_ids.length === 0)).map((t) => (
        <tr key={t.id}><td><b>{t.name}</b><span className="muted small block">{t.reuse_reason}</span></td><td><Badge tone={TYPE_TONE[t.reuse_type]}>{T.type[t.reuse_type]}</Badge></td><td>{TEXT.list(t.tender_ids)}</td>
          <td>{Object.entries(t.differences).map(([a, by]) => <span key={a} className="block">{TEXT.attribute[a] ?? a}: {Object.entries(by).map(([id, v]) => `${id} ${v}`).join(", ")}</span>)}</td><td className="num">{hours(t.minutes)}</td></tr>
      ))}
    </Table>
  </section>
);

export default function Portfolio({ tab }: { tab?: string }) {
  const { hours: cap, tasks, opportunities } = useWorkspace();
  const show = (tab && tab in T.tabs ? tab : "plan") as Tab;
  const { data, error } = useLoad(() => api.overview(cap), [JSON.stringify(cap), tasks, opportunities.length]);
  return (
    <>
      <PageHead title={T.title} sub={T.sub} />
      <div className="segments start" role="group" aria-label={T.title}>{(Object.keys(T.tabs) as Tab[]).map((k) => <a key={k} href={`#/portfolio/${k}`} aria-current={k === show ? "true" : undefined}>{T.tabs[k]}</a>)}</div>
      <ErrorNote message={error} />
      {show === "work" ? <WorkBoard /> : !data ? <p className="muted">{TEXT.loading}</p> : show === "plan" ? <PlanTab data={data} /> : <SharedTab data={data} />}
    </>
  );
}
