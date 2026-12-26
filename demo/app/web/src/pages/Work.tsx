import { useState } from "react";
import { api, type JobStatus, type PlanJob, type Spent, type WorkJob } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, dmy, ErrorNote, hours, Icon, useLoad, type Tone } from "../ui";
import { RoleSelect } from "./Portfolio";

const T = TEXT.work;
const P = TEXT.portfolio;
export const JOB_TONE: Record<JobStatus, Tone> = { PLANNED: "wait", READY: "warn", NEEDS_REVIEW: "warn", VERIFIED: "ok", STALE: "bad", BLOCKED: "bad" };

type Act = (action: () => Promise<unknown>) => void;

function Job({ j, who, act, note: extra }: { j: WorkJob; who: string; act: Act; note?: string }) {
  const { busy } = useWorkspace();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [time, setTime] = useState({ execution: "", review: "", rework: "" });
  const [adapt, setAdapt] = useState(j.adapt?.text ?? "");
  const spent = Object.fromEntries(Object.entries(time).map(([k, v]) => [k, Math.max(0, Math.round(Number(v.replace(",", ".")) * 60)) || 0])) as unknown as Spent;
  const canUse = !!j.use && (j.use.status === "READY" || j.use.status === "STALE");
  const produces = j.mode === "STANDARD" || j.mode === "ASSISTED";
  return (
    <details className="panel job">
      <summary><span className="line"><span><b>{j.kind === "review" ? T.reviewFor(j.tender_ids[0]) : j.name}</b> {j.kind !== "review" && j.tender_ids.map((t) => <span key={t} className="id">{t}</span>)}
        <span className="muted small block">{P.mode[j.mode]} · {j.staff_id} · {dmy(j.start_date)} đến {dmy(j.end_date)} · {hours(j.minutes)} {TEXT.hour}{extra && ` · ${extra}`}</span></span>
        <Badge tone={JOB_TONE[j.status]}>{P.status[j.status]}</Badge></span></summary>
      <div className="pad stack tight">
        <p className="muted">{j.mode_reason}.</p>
        {j.output && (
          <div className="doc stack tight">
            <p><b>{j.output.name}</b>, {T.version(j.output.version)} <span className="muted small">{j.output.id}</span></p>
            <ul className="stack tight">{j.output.lines.map((l) => (
              <li key={l.evidence_id}><b>{l.name}</b>{l.value && `: ${l.value}`}
                <span className="muted small block">{l.file_id ? <a className="text-link" href={api.fileUrl(l.file_id)} target="_blank" rel="noreferrer">{l.source}</a> : l.source}, {T.version(l.evidence_version)}</span>
                <span className="muted small block">{T.needs}: {Object.entries(l.needs).map(([t, n]) => `${t} ${n}`).join(", ")}</span></li>
            ))}</ul>
            {j.output.note && <p>{j.output.note}</p>}
          </div>
        )}
        {j.use && (
          <div className="stack tight"><b>{T.requirements}</b>
            <ul className="reasons">{j.use.checks.map((c) => <li key={c.requirement_id}><span className={`tone ${c.ok ? "ok" : c.mandatory ? "bad" : "warn"}`}><Icon name={c.ok ? "ok" : "bad"} /></span>{c.text}: {c.reason}</li>)}</ul></div>
        )}
        {j.adapt && (
          <div className="stack tight"><b>{T.adapt}</b><p className="muted small">{T.adaptNote}</p>
            <ul className="reasons">{j.adapt.lines.map((l) => <li key={l.requirement_id}><span className={`tone ${l.ok ? "ok" : "bad"}`}><Icon name={l.ok ? "ok" : "bad"} /></span><span>{l.text}: {T.adaptNeed(l.need, Object.entries(l.others).map(([t, n]) => `${t} ${n}`).join(", "))}</span></li>)}</ul>
            {canUse ? <textarea rows={3} aria-label={T.adapt} maxLength={2000} value={adapt || j.adapt.text} onChange={(e) => setAdapt(e.target.value)} /> : <blockquote className="doc plain-quote prose">{j.adapt.text}</blockquote>}</div>
        )}
        {j.kind === "review" && (!j.use || j.use.status === "WAITING") && <p className="muted">{T.waiting}</p>}
        {j.result && <blockquote className="doc plain-quote">{j.result.text}<span className="muted small block">{j.result.by}</span></blockquote>}
        {j.status === "NEEDS_REVIEW" && j.mode === "ASSISTED" && <label className="field">{T.noteLabel}<input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} /></label>}
        {j.mode === "EXPERT" && j.status === "READY" && <label className="field">{T.result}<textarea rows={3} placeholder={T.resultHint} value={text} onChange={(e) => setText(e.target.value)} /></label>}
        <div className="toolbar">
          {produces && (j.status === "READY" || j.status === "STALE") && <button className="primary" disabled={busy} onClick={() => act(() => api.execute(j.id))}>{j.status === "STALE" ? T.recreate : T.create}</button>}
          {j.mode === "EXPERT" && j.status === "READY" && <button className="primary" disabled={busy || text.trim().length < 5} onClick={() => act(() => api.submitResult(j.id, who, text))}>{T.submit}</button>}
          {j.status === "NEEDS_REVIEW" && <button className="primary" disabled={busy} onClick={() => act(() => api.verify(j.id, who, note))}>{T.approve}</button>}
          {canUse && <button className="primary" disabled={busy} onClick={() => act(() => api.verify(j.id, who, j.adapt ? adapt : ""))}>{T.useFor(j.tender_ids[0])}</button>}
          {j.actual ? <span className="muted">{T.actual}: {hours(j.actual.minutes)} {TEXT.hour}{j.actual.simulated && ` (${T.simulated})`}</span> : j.status === "VERIFIED" && (
            <>{(["execution", "review", "rework"] as const).filter((k) => k !== "execution" || j.kind !== "review").map((k) => (
              <label key={k} className="role">{T.time[k]}<input inputMode="decimal" size={4} value={time[k]} onChange={(e) => setTime({ ...time, [k]: e.target.value })} /></label>))}
              <button disabled={busy || spent.execution + spent.review + spent.rework === 0} onClick={() => act(() => api.logTime(j.id, spent))}>{T.log}</button></>
          )}
        </div>
      </div>
    </details>
  );
}

type Scope = keyof typeof T.scopes;

export default function WorkBoard({ focus }: { focus?: string }) {
  const { run } = useWorkspace();
  const { data: work, error: failed, reload } = useLoad(api.work, []);
  const [who, setWho] = useState("NV1");
  const [tender, setTender] = useState(focus ?? "");
  const [scope, setScope] = useState<Scope>("all");
  const [mode, setMode] = useState<PlanJob["mode"] | "">("");
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const act = (action: () => Promise<unknown>) => { run(action, TEXT.done).then((e) => { setError(e); reload(); }); };
  if (failed) return <ErrorNote message={failed} />;
  if (!work) return <section className="panel state small"><p>{T.empty}</p><a className="button primary" href="#/portfolio/plan">{T.toPlan}</a></section>;
  const done = work.jobs.filter((j) => j.status === "VERIFIED").length;
  const shown = (j: WorkJob) => (!tender || j.tender_ids.includes(tender)) && (!open || (j.status !== "VERIFIED" && !(j.kind === "review" && j.status === "PLANNED")));
  // Ở "Cần làm", phần kiểm tra chỉ hiện khi việc chung đã duyệt. Việc kiểm tra riêng nằm dưới việc chung của nó; việc chung đã xong vẫn hiện nếu còn gói chưa kiểm tra.
  const kept = (j: WorkJob) => j.kind !== "review" && (scope === "all" || j.kind === scope) && (!mode || j.mode === mode);
  const groups = work.jobs.filter(kept).map((job) => {
    const all = work.jobs.filter((r) => r.kind === "review" && r.task_id === job.task_id);
    return { job, all, reviews: all.filter(shown) };
  }).filter((g) => shown(g.job) || g.reviews.length > 0);
  return (
    <>
      <ErrorNote message={error} />
      {work.stale && <p className="notice"><Icon name="warn" />{P.stale}</p>}
      <section className="panel pad stack tight">
        <div className="line"><h2>{T.progress(done, work.jobs.length)}</h2><RoleSelect value={who} onChange={setWho} /></div>
        <progress max={work.jobs.length} value={done} />
        <p className="muted small">{T.note}</p>
        <div className="toolbar">
          <div className="segments" role="group" aria-label={T.filter}><button aria-pressed={open} onClick={() => setOpen(true)}>{T.todo}</button><button aria-pressed={!open} onClick={() => setOpen(false)}>{T.all}</button></div>
          <label className="role">{T.tender}<select value={tender} onChange={(e) => setTender(e.target.value)}><option value="">{T.all}</option>{work.selected.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="role">{T.scope}<select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>{Object.entries(T.scopes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="role">{T.how}<select value={mode} onChange={(e) => setMode(e.target.value as PlanJob["mode"] | "")}><option value="">{T.all}</option>{(["STANDARD", "ASSISTED", "EXPERT"] as const).map((k) => <option key={k} value={k}>{P.mode[k]}</option>)}</select></label>
        </div>
      </section>
      {groups.length === 0 && <section className="panel state small"><p>{T.nothing}</p></section>}
      <div className="stack jobs">{groups.map(({ job, all, reviews }) => (
        <div key={job.id} className="job-group">
          <Job j={job} who={who} act={act} note={all.length ? T.checked(all.filter((r) => r.status === "VERIFIED").length, all.length) : undefined} />
          {reviews.length > 0 && <div className="reviews">{reviews.map((r) => <Job key={r.id} j={r} who={who} act={act} />)}</div>}
        </div>
      ))}</div>
      {done === work.jobs.length && <a className="button primary" href={`#/bid/${work.selected[0]}`}>{TEXT.bid.open}<Icon name="arrow" /></a>}
    </>
  );
}
