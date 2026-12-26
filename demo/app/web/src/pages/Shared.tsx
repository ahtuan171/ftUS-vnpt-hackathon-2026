import { useState } from "react";
import { api, type Analysis, type StepHint, type TaskGroup } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Num, PageHead, Tid, Badge, dmy, ErrorNote, hours, Icon, useLoad, type Tone } from "../ui";
import { Sheets } from "../Sheets";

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
        <div key={t} className="flow-row"><Tid id={t} /><div className="tiles">
          {joined(t).map((g) => <span key={g.id} className="tile dup">{g.name}</span>)}
          {[...single(t), ...own(t)].map((s) => <span key={s.id} className="tile">{s.name}</span>)}</div></div>
      ))}</div>
      <div><h3>{T.after}</h3>
        {live.map((g) => <div key={g.id} className="flow-row"><span>{g.tender_ids.map((t) => <Tid key={t} id={t} />)}</span><div className="tiles"><span className="tile once">{g.name}</span></div></div>)}
        {ids.map((t) => <div key={t} className="flow-row"><Tid id={t} /><div className="tiles">{alone(t).map((n) => <span key={n} className="tile">{n}</span>)}</div></div>)}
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
    <details className="job group-row" open={start}>
      <summary><span className="group-line"><span><b>{g.name}</b><span className={`small block tone ${KIND[g.reuse_type]}`}>{T.type[g.reuse_type]}</span><span className="ids">{g.tender_ids.map((t) => <Tid key={t} id={t} />)}</span></span>
        <span>{g.separate_minutes !== null && g.shared_minutes !== null ? <><span className="sr">{T.effort(hours(g.separate_minutes), hours(g.shared_minutes))}</span><span aria-hidden="true">{hours(g.separate_minutes)} → <b>{hours(g.shared_minutes)}</b> {TEXT.hour}</span></> : T.noHours}</span>
        <span className="toolbar">{!g.problem && (g.status === "READY" || g.status === "STALE") && <button className="small" disabled={busy} aria-label={`${T.quick}: ${g.name}`} onClick={(e) => { e.preventDefault(); act(() => api.decideGroups(who, version, true), T.approved(1)); }}>{T.quick}</button>}
          {(g.problem || g.status !== "READY") && <Badge tone={STATE[g.status]}>{g.problem ? T.type.BLOCKED : T.status[g.status]}</Badge>}</span></span></summary>
      <div className="pad stack tight">
        {g.problem && <p className="notice"><Icon name="warn" />{g.problem}.</p>}
        {g.status === "STALE" && !g.problem && <p className="notice"><Icon name="warn" />{T.stale}</p>}
        {g.reasons.map((r) => <p key={r}>{r}</p>)}
        {g.checks.map((c) => <p key={c} className="muted">{TEXT.resources.reuse.check}: {c}</p>)}
        <div className="scroll"><table>
          <thead><tr><th>{T.cols.tender}</th><th>{T.cols.need}</th><th>{T.cols.evidence}</th><th>{T.cols.gates}</th><th /></tr></thead>
          <tbody>{g.members.map((m) => (
            <tr key={m.tender_id}><td><Tid id={m.tender_id} /></td>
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
    <li><div><b>{s.name}</b> <Tid id={s.tender_id} /> {!s.mandatory && <span className="tag">{TEXT.analysis.optional}</span>}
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
  const { planned, opportunities, busy, run, who } = useWorkspace();
  const loaded = useLoad(() => api.analysis().then((view) => ({ view })), []);
  const [fresh, setFresh] = useState<Analysis | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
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
  const live = data?.groups.filter((g) => !g.problem && g.status !== "REJECTED") ?? [];
  const found = data?.groups.filter((g) => !g.problem).length;
  return (
    <>
      <ErrorNote message={error} />
      <PageHead title={found ? T.once(found) : T.title} sub={T.intro} />
      <div className="toolbar">{planned.map((t) => <label key={t.id} className="check chip" title={t.name}><input type="checkbox" checked={scope.has(t.id)} onChange={() => toggle(t.id)} /><Tid id={t.id} /><span>{t.name}</span></label>)}
        <button className={data ? "" : "primary"} disabled={busy || scope.size === 0} onClick={() => act(() => api.analyse([...scope]), T.analysed)}><Icon name="spark" />{data ? T.again : T.start}</button></div>
      {conditional.length > 0 && <p className="notice"><Icon name="warn" /><span>{T.conditional(TEXT.list(conditional))}</span></p>}
      {data?.run.stale && <p className="notice"><Icon name="warn" />{T.runStale}</p>}
      {data && (
        <>
          <div className="split">
            <section>
              <div className="line"><div><h2>{T.review}</h2><p className="muted">{T.reviewNote(data.groups.filter((g) => g.status === "APPROVED").length, data.groups.length)}</p></div>
                {ready.length > 0 && <button disabled={busy} onClick={() => act(() => api.decideGroups(who, Object.fromEntries(ready.map((g) => [g.id, g.version])), true), T.approved(ready.length))}><Icon name="verified" />{T.approveAll(ready.length)}</button>}</div>
              <div className="segments soft" role="group" aria-label={T.filter}>{FILTERS.map((f) => <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{T.filters[f]}</button>)}</div>
              {data.groups.length === 0 && <p>{T.none}</p>}
              <div className="group-line group-head" aria-hidden="true"><span>{T.head.name}</span><span>{T.head.hours}</span><span /></div>
              <div className="group-rows">{data.groups.filter(shown).map((g) => <Group key={g.id} g={g} who={who} act={act} start={g.id === focus} />)}</div>
            </section>
            <aside className="scene"><i /><i />
              <Sheets tenders={data.run.tender_ids} blocks={live.map((g) => ({ ids: g.tender_ids, on: g.status === "APPROVED" }))} label={T.picture(live.filter((g) => g.status === "APPROVED").length, live.length)} />
              <div className="glass meter" aria-live="polite"><p className="line"><span>{T.total.approved}</span><span className="small">{T.alone(hours(data.totals.separate))}</span></p>
                <p className="big"><Num>{hours(data.totals.approved)}</Num> {TEXT.hour}</p>
                <div className="gauge"><i style={{ width: `${data.totals.separate ? (data.totals.approved / data.totals.separate) * 100 : 0}%` }} /></div>
                <p className="small">{T.possible(hours(data.totals.possible))}</p></div>
            </aside>
          </div>
          <details className="panel"><summary>{T.compare}</summary><div className="pad stack tight"><BeforeAfter data={data} /><p className="muted small">{T.method[data.run.method]} {T.coverage(data.coverage.ready, data.coverage.total)} {T.totalNote(TEXT.list(data.run.tender_ids))}</p></div></details>
          {loose.length + fresher.length + data.near.length > 0 && <details id="advanced" className="panel"><summary>{T.advanced} ({loose.length + fresher.length + data.near.length})</summary>
          {loose.length > 0 && <section className="sub-section"><h2 className="panel-title">{T.manualTitle}</h2><p className="pad muted">{T.manualNote}</p><ul className="feed">{loose.map((l) => (
            <li key={l[0].work_id}><div><b>{l[0].name}</b> {l.map((s) => <Tid key={s.id} id={s.tender_id} />)}</div>
              <button disabled={busy} onClick={() => act(() => api.createGroup(l[0].work_id, l.map((s) => s.tender_id)), T.grouped)}>{T.group(l[0].name, TEXT.list(l.map((s) => s.tender_id)))}</button></li>))}</ul></section>}
          {fresher.length > 0 && <section className="sub-section"><h2 className="panel-title">{T.newTitle}</h2><p className="pad muted">{T.newNote}</p><ul className="feed">{fresher.map((s) => <NewWork key={s.id} s={s} act={act} />)}</ul></section>}
          {data.near.length > 0 && <section className="sub-section"><h2 className="panel-title">{T.nearTitle}</h2><p className="pad muted">{T.nearNote}</p>
            <ul className="feed">{data.near.map((n) => <Near key={n.a.id + n.b.id} n={n} done={setFresh} />)}</ul></section>}
          </details>}
        </>
      )}
    </>
  );
}
