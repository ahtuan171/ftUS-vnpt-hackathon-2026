import { useState } from "react";
import { api, type Analysis, type StepHint, type TaskGroup } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, dmy, ErrorNote, hours, Icon, useLoad, type Tone } from "../ui";
import { RoleSelect } from "./Portfolio";

const T = TEXT.shared;
const KIND: Record<TaskGroup["reuse_type"], Tone> = { FULL: "ok", PARTIAL: "warn", UNIQUE: "wait", REVIEW: "warn", BLOCKED: "bad" };
const STATE: Record<TaskGroup["status"], Tone> = { READY: "warn", APPROVED: "ok", REJECTED: "wait", STALE: "bad" };
const FILTERS = ["all", "FULL", "PARTIAL", "problem", "todo"] as const;
type Filter = (typeof FILTERS)[number];

const quote = (tender: string, r: { id: string; page: number | null; text: string }) => (
  <a className="text-link" href={`#/confirm/${tender}/${r.id}`}>{TEXT.analysis.page(r.page)}</a>
);

/** Bên trái mỗi gói tự làm đủ việc; bên phải việc chung chỉ còn một. */
function BeforeAfter({ data }: { data: Analysis }) {
  const live = data.groups.filter((g) => g.status !== "REJECTED" && !g.problem);
  const ids = data.run.tender_ids;
  const single = (t: string) => data.single.filter((s) => s.tender_id === t && s.minutes !== null);
  const own = (t: string) => data.own.filter((s) => s.tender_id === t);
  const joined = (t: string) => data.groups.filter((g) => g.tender_ids.includes(t) && g.status !== "REJECTED");
  const alone = (t: string) => [...joined(t).filter((g) => g.problem).map((g) => g.name), ...single(t).map((s) => s.name), ...own(t).map((s) => s.name)];
  return (
    <div className="flow-pair">
      <div><h3>{T.before}</h3>{ids.map((t) => (
        <div key={t} className="flow-row"><span className="id">{t}</span><div className="tiles">
          {joined(t).map((g) => <span key={g.id} className="tile dup">{g.name}</span>)}
          {[...single(t), ...own(t)].map((s) => <span key={s.id} className="tile">{s.name}</span>)}</div></div>
      ))}</div>
      <div><h3>{T.after}</h3>
        {live.map((g) => <div key={g.id} className="flow-row"><span>{g.tender_ids.map((t) => <span key={t} className="id">{t}</span>)}</span><div className="tiles"><span className="tile once">{g.name}</span></div></div>)}
        {ids.map((t) => <div key={t} className="flow-row"><span className="id">{t}</span><div className="tiles">{alone(t).map((n) => <span key={n} className="tile">{n}</span>)}</div></div>)}
      </div>
    </div>
  );
}

type Act = (action: () => Promise<Analysis>, done: string) => void;

function Group({ g, who, act, start }: { g: TaskGroup; who: string; act: Act; start: boolean }) {
  const { busy } = useWorkspace();
  const [core, setCore] = useState("");
  const [reason, setReason] = useState("");
  const version = { [g.id]: g.version };
  const minutes = Math.round(Number(core.replace(",", ".")) * 60);
  return (
    <details className="panel job" open={start}>
      <summary><span className="line"><span><b>{g.name}</b> {g.tender_ids.map((t) => <span key={t} className="id">{t}</span>)}
        <span className="muted small block">{g.separate_minutes !== null && g.shared_minutes !== null ? T.effort(hours(g.separate_minutes), hours(g.shared_minutes)) : T.noHours}</span></span>
        <span className="toolbar"><Badge tone={KIND[g.reuse_type]}>{T.type[g.reuse_type]}</Badge><Badge tone={STATE[g.status]}>{T.status[g.status]}</Badge></span></span></summary>
      <div className="pad stack tight">
        {g.problem && <p className="notice"><Icon name="warn" />{g.problem}.</p>}
        {g.status === "STALE" && !g.problem && <p className="notice"><Icon name="warn" />{T.stale}</p>}
        {g.reasons.map((r) => <p key={r}>{r}</p>)}
        {g.checks.map((c) => <p key={c} className="muted">{TEXT.resources.reuse.check}: {c}</p>)}
        <div className="scroll"><table>
          <thead><tr><th>{T.cols.tender}</th><th>{T.cols.need}</th><th>{T.cols.evidence}</th><th>{T.cols.gates}</th><th /></tr></thead>
          <tbody>{g.members.map((m) => (
            <tr key={m.tender_id}><td><span className="id">{m.tender_id}</span></td>
              <td>{m.rows.map((r) => <span key={r.requirement_id} className="block">{r.text} ({quote(m.tender_id, { id: r.requirement_id, page: r.page, text: r.text })})</span>)}</td>
              <td>{[...new Map(m.rows.filter((r) => r.evidence).map((r) => [r.evidence!.id, r.evidence!])).values()].map((e) => (
                <span key={e.id} className="block">{e.file_id ? <a className="text-link" href={api.fileUrl(e.file_id)} target="_blank" rel="noreferrer">{e.name}</a> : `${e.name}, ${T.noFile}`}, {TEXT.work.version(e.version)}</span>))}</td>
              <td><ul className="reasons">{m.gates.map((x) => <li key={x.name} title={x.detail}><span className={`tone ${x.ok ? "ok" : x.ok === false ? "bad" : "warn"}`}><Icon name={x.ok ? "ok" : x.ok === false ? "bad" : "warn"} size={16} /></span>
                <span>{x.name}{!x.ok && <span className="muted small block">{x.detail}</span>}</span></li>)}</ul></td>
              <td>{g.tender_ids.length > 1 && <button className="link small" disabled={busy} onClick={() => act(() => api.editGroup(g.id, { version: g.version, tender_ids: g.tender_ids.filter((t) => t !== m.tender_id) }), T.edited)}>{T.remove(m.tender_id)}</button>}</td></tr>
          ))}</tbody></table></div>
        {g.core_minutes !== null && <p>{T.formula(hours(g.core_minutes), hours(g.members.reduce((n, m) => n + m.review_minutes, 0)), hours(g.shared_minutes!))} <span className="muted small">{T.assumed}</span></p>}
        {g.proposed.some((t) => !g.tender_ids.includes(t)) && <button className="link" disabled={busy} onClick={() => act(() => api.editGroup(g.id, { version: g.version, tender_ids: g.proposed }), T.edited)}>{T.restore}</button>}
        {g.approver && g.at && <p className="muted small">{T.decided(T.status[g.status], g.approver, g.at.slice(11, 16) + " " + dmy(g.at.slice(0, 10)))}{g.note && `: ${g.note}`}</p>}
        <div className="toolbar">
          <button className="primary" disabled={busy || !!g.problem || g.status === "APPROVED"} onClick={() => act(() => api.decideGroups(who, version, true), T.approved(1))}><Icon name="verified" />{T.approve}</button>
          <input className="grow" aria-label={T.reason} placeholder={T.reason} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <button disabled={busy || !reason.trim() || g.status === "REJECTED"} onClick={() => act(() => api.decideGroups(who, version, false, reason), T.kept)}>{T.separate}</button>
        </div>
        <div className="toolbar"><label className="role">{T.core}<input inputMode="decimal" size={5} value={core} placeholder={g.core_minutes === null ? "" : hours(g.core_minutes)} onChange={(e) => setCore(e.target.value)} /></label>
          <button disabled={busy || !(minutes >= 15 && minutes <= 12000)} onClick={() => { act(() => api.editGroup(g.id, { version: g.version, core_minutes: minutes }), T.edited); setCore(""); }}>{T.saveHours}</button></div>
      </div>
    </details>
  );
}

/** Việc sinh từ yêu cầu chưa có định mức: phải có người ước tính, không coi là 0 giờ. */
function NewWork({ s, act }: { s: Analysis["single"][number]; act: Act }) {
  const { busy, run } = useWorkspace();
  const [text, setText] = useState("");
  const [hint, setHint] = useState<StepHint | null>(null);
  const minutes = Math.round(Number(text.replace(",", ".")) * 60);
  return (
    <li><div><b>{s.name}</b> <span className="id">{s.tender_id}</span> {!s.mandatory && <span className="tag">{TEXT.analysis.optional}</span>}
      <span className="muted small block">{s.requirements.map((r) => <span key={r.id}>{r.text} ({quote(s.tender_id, r)}) </span>)}</span>
      {hint ? <div className="doc stack tight"><b>{T.hintSteps}</b><ol>{hint.steps.map((x) => <li key={x}>{x}</li>)}</ol><p><b>{T.hintOutput}:</b> {hint.output}</p><p className="muted small">{T.hintNote}</p></div>
        : <button className="link small" disabled={busy} onClick={() => run(async () => setHint(await api.stepHint(s.work_id)))}><Icon name="spark" size={16} />{T.hint}</button>}</div>
      <span className="toolbar"><input inputMode="decimal" size={5} aria-label={T.hoursFor(s.name)} placeholder={s.minutes === null ? TEXT.hour : hours(s.minutes)} value={text} onChange={(e) => setText(e.target.value)} />
        <button disabled={busy || !(minutes >= 15 && minutes <= 12000)} onClick={() => { act(() => api.setEffort(s.work_id, minutes), T.edited); setText(""); }}>{T.saveHours}</button></span></li>
  );
}

/** Người dùng có thể thử gộp; luật từ chối thì lý do hiện ngay tại cặp đó. */
function Near({ n, done }: { n: Analysis["near"][number]; done: (a: Analysis) => void }) {
  const { busy, run } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  return (
    <li><div><p>{n.a.tender_id}: {n.a.text}</p><p>{n.b.tender_id}: {n.b.text}</p>{error ? <ErrorNote message={error} /> : <p className="muted small">{n.reason}</p>}</div>
      <span className="toolbar"><span className="muted small nowrap">{T.score(Math.round(n.score * 100))}</span><button disabled={busy} onClick={() => run(async () => done(await api.mergeWorks(n.a.id, n.b.id)), T.merged).then(setError)}>{T.merge}</button></span></li>
  );
}

export default function Shared({ focus }: { focus?: string }) {
  const { planned, opportunities, busy, run } = useWorkspace();
  const loaded = useLoad(() => api.analysis().then((view) => ({ view })), []);
  const [fresh, setFresh] = useState<Analysis | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [who, setWho] = useState("NV1");
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);
  if (!loaded.data) return <><ErrorNote message={loaded.error} /><p className="muted">{TEXT.loading}</p></>;
  const data = fresh ?? loaded.data.view;
  const scope = picked ?? new Set(data?.run.tender_ids ?? planned.map((t) => t.id));
  const act: Act = (action, done) => { run(async () => setFresh(await action()), done).then(setError); };
  const toggle = (id: string) => { const next = new Set(scope); if (!next.delete(id)) next.add(id); setPicked(next); };
  const ready = data?.groups.filter((g) => !g.problem && (g.status === "READY" || g.status === "STALE")) ?? [];
  const shown = (g: TaskGroup) => filter === "all" || (filter === "problem" ? !!g.problem : filter === "todo" ? g.status !== "APPROVED" && g.status !== "REJECTED" : g.reuse_type === filter);
  const fresher = data?.single.filter((s) => s.source !== "template") ?? [];
  // Việc đang làm riêng ở từ hai gói trở lên thì cho gom tay.
  const loose = [...new Set(data?.single.map((s) => s.work_id))].map((id) => data!.single.filter((s) => s.work_id === id)).filter((l) => l.length > 1);
  const conditional = [...scope].filter((id) => opportunities.find((o) => o.tender.id === id)?.qualification !== "QUALIFIED").sort();
  return (
    <>
      <ErrorNote message={error} />
      <section className="panel pad stack tight">
        <h2>{T.title}</h2><p className="muted">{T.intro}</p>
        <div className="toolbar">{planned.map((t) => <label key={t.id} className="check"><input type="checkbox" checked={scope.has(t.id)} onChange={() => toggle(t.id)} />{t.id}</label>)}
          <button className={data ? "" : "primary"} disabled={busy || scope.size === 0} onClick={() => act(() => api.analyse([...scope]), T.analysed)}><Icon name="spark" />{data ? T.again : T.start}</button></div>
        {conditional.length > 0 && <p className="notice"><Icon name="warn" /><span>{T.conditional(TEXT.list(conditional))}</span></p>}
        {data?.run.stale && <p className="notice"><Icon name="warn" />{T.runStale}</p>}
        {data && <p className="muted small">{T.method[data.run.method]} {T.coverage(data.coverage.ready, data.coverage.total)}</p>}
      </section>
      {data && (
        <>
          <section className="panel pad stack tight">
            <div className="plans three">
              <div className="plan"><b>{T.total.separate}</b><span className="answer">{hours(data.totals.separate)} {TEXT.hour}</span></div>
              <div className="plan"><b>{T.total.possible}</b><span className="answer">{hours(data.totals.possible)} {TEXT.hour}</span></div>
              <div className="plan on"><b>{T.total.approved}</b><span className="answer">{hours(data.totals.approved)} {TEXT.hour}</span></div>
            </div>
            <p className="muted small">{T.totalNote(TEXT.list(data.run.tender_ids))}</p>
            <details><summary>{T.compare}</summary><BeforeAfter data={data} /></details>
          </section>
          <div className="line"><div className="segments start" role="group" aria-label={T.filter}>{FILTERS.map((f) => <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{T.filters[f]}</button>)}</div>
            <span className="toolbar"><RoleSelect value={who} onChange={setWho} />
              <button className="primary" disabled={busy || ready.length === 0} onClick={() => act(() => api.decideGroups(who, Object.fromEntries(ready.map((g) => [g.id, g.version])), true), T.approved(ready.length))}><Icon name="verified" />{T.approveAll(ready.length)}</button>
              <a className="button" href="#/portfolio/plan">{T.toPlan}<Icon name="arrow" /></a></span></div>
          {data.groups.length === 0 && <section className="panel state small"><p>{T.none}</p></section>}
          <div className="stack tight">{data.groups.filter(shown).map((g) => <Group key={g.id} g={g} who={who} act={act} start={g.id === focus} />)}</div>
          {loose.length > 0 && <section className="panel"><h2 className="panel-title">{T.manualTitle}</h2><p className="pad muted">{T.manualNote}</p><ul className="feed">{loose.map((l) => (
            <li key={l[0].work_id}><div><b>{l[0].name}</b> {l.map((s) => <span key={s.id} className="id">{s.tender_id}</span>)}</div>
              <button disabled={busy} onClick={() => act(() => api.createGroup(l[0].work_id, l.map((s) => s.tender_id)), T.grouped)}>{T.group(l[0].name, TEXT.list(l.map((s) => s.tender_id)))}</button></li>))}</ul></section>}
          {fresher.length > 0 && <section className="panel"><h2 className="panel-title">{T.newTitle}</h2><p className="pad muted">{T.newNote}</p><ul className="feed">{fresher.map((s) => <NewWork key={s.id} s={s} act={act} />)}</ul></section>}
          {data.near.length > 0 && <section className="panel"><h2 className="panel-title">{T.nearTitle}</h2><p className="pad muted">{T.nearNote}</p>
            <ul className="feed">{data.near.map((n) => <Near key={n.a.id + n.b.id} n={n} done={setFresh} />)}</ul></section>}
        </>
      )}
    </>
  );
}
