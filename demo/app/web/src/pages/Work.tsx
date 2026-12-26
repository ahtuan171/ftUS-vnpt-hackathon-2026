import { useState } from "react";
import { api, type JobStatus, type PlanJob, type Spent, type WorkJob } from "../api";
import { useWorkspace } from "../store";
import { FootBar } from "../Hub";
import { Sheet } from "../Panel";
import { TEXT } from "../text";
import { PageHead, Tid, Badge, dmy, ErrorNote, hours, Icon, useLoad, type Tone } from "../ui";

const T = TEXT.work;
const P = TEXT.portfolio;
export const JOB_TONE: Record<JobStatus, Tone> = { PLANNED: "wait", READY: "wait", NEEDS_REVIEW: "warn", VERIFIED: "ok", STALE: "bad", BLOCKED: "bad" };

type Act = (action: () => Promise<unknown>) => void;

/** Kết quả, đối chiếu và nút duyệt của một việc. */
function JobBody({ j, who, act }: { j: WorkJob; who: string; act: Act }) {
  const { busy } = useWorkspace();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [time, setTime] = useState({ execution: "", review: "", rework: "" });
  const [adapt, setAdapt] = useState(j.adapt?.text ?? "");
  const spent = Object.fromEntries(Object.entries(time).map(([k, v]) => [k, Math.max(0, Math.round(Number(v.replace(",", ".")) * 60)) || 0])) as unknown as Spent;
  const canUse = !!j.use && (j.use.status === "READY" || j.use.status === "STALE");
  const produces = j.mode === "STANDARD" || j.mode === "ASSISTED";
  return (
      <div className="stack tight">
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
  );
}

const about = (j: WorkJob) => `${P.mode[j.mode]} · ${j.staff_id} · ${dmy(j.start_date)} đến ${dmy(j.end_date)} · ${hours(j.minutes)} ${TEXT.hour}`;
interface Unit { job: WorkJob; reviews: WorkJob[] } // một việc và các lần kiểm tra riêng của nó

function Line({ u, onOpen }: { u: Unit; onOpen: () => void }) {
  const { job: j, reviews } = u;
  const checking = reviews.some((r) => r.status !== "VERIFIED");
  const label = j.status === "READY" || j.status === "STALE" ? T.open.start : j.status === "NEEDS_REVIEW" || (j.status === "VERIFIED" && checking) ? T.open.check : T.open.view;
  return (
    <li>{j.kind === "shared" ? <span className="tile-id shared"><Icon name="layers" /></span> : <Tid big id={j.tender_ids[0]} />}
      <div><button className="plain" onClick={onOpen}>{j.name}</button> {j.kind === "shared" && j.tender_ids.map((t) => <Tid key={t} id={t} />)}
        <p className="muted small">{about(j)}{reviews.length > 0 && ` · ${T.checked(reviews.filter((r) => r.status === "VERIFIED").length, reviews.length)}`}</p></div>
      <Badge tone={JOB_TONE[j.status]}>{P.status[j.status]}</Badge>
      <button className={label === T.open.view ? "" : "outline"} aria-label={`${label}: ${j.name}`} onClick={onOpen}>{label}</button></li>
  );
}

/** Làm trọn một việc trong một khung: tạo kết quả, duyệt, rồi kiểm tra cho từng gói. */
function JobPanel({ u, next, who, act, error, onNext, onClose }: { u: Unit; next?: Unit; who: string; act: Act; error: string | null; onNext: () => void; onClose: () => void }) {
  const { job: j, reviews } = u;
  return (
    <Sheet title={j.name} onClose={onClose} foot={next && <><p className="muted">{T.nextJob}: {next.job.name}</p><button onClick={onNext}>{T.nextJob}<Icon name="arrow" /></button></>}>
      <ErrorNote message={error} />
      <div><p className="meta">{j.tender_ids.map((t) => <Tid key={t} id={t} />)}<Badge tone={JOB_TONE[j.status]}>{P.status[j.status]}</Badge></p><p className="muted small">{about(j)}</p></div>
      <JobBody key={j.id} j={j} who={who} act={act} />
      {reviews.length > 0 && <><h3>{T.perTender}</h3>
        {reviews.map((r) => <section key={r.id} className="panel pad stack tight"><p className="line"><b>{T.reviewFor(r.tender_ids[0])}</b><Badge tone={JOB_TONE[r.status]}>{P.status[r.status]}</Badge></p><JobBody j={r} who={who} act={act} /></section>)}</>}
    </Sheet>
  );
}

export default function WorkBoard({ focus }: { focus?: string }) {
  const { run, who, staff } = useWorkspace();
  const { data: work, error: failed, reload } = useLoad(api.work, []);
  const [tender, setTender] = useState(focus ?? "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<PlanJob["mode"] | "">("");
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const act = (action: () => Promise<unknown>) => { run(action, TEXT.done).then((e) => { setError(e); reload(); }); };
  if (failed) return <ErrorNote message={failed} />;
  if (!work) return <section className="panel state small"><h1>{TEXT.space.steps.work}</h1><p>{T.empty}</p><a className="button primary" href="#/portfolio/shared">{T.toPlan}</a></section>;
  const done = work.jobs.filter((j) => j.status === "VERIFIED").length;
  const shown = (j: WorkJob) => (!tender || j.tender_ids.includes(tender)) && (!open || (j.status !== "VERIFIED" && !(j.kind === "review" && j.status === "PLANNED")));
  // Việc kiểm tra riêng đi cùng việc chung của nó: ở "Cần làm", việc chung đã xong vẫn hiện nếu còn gói chưa kiểm tra.
  const kept = (j: WorkJob) => j.kind !== "review" && (!mode || j.mode === mode);
  const unit = (job: WorkJob): Unit => ({ job, reviews: work.jobs.filter((r) => r.kind === "review" && r.task_id === job.task_id) });
  const groups = work.jobs.filter(kept).map(unit).filter((u) => shown(u.job) || u.reviews.some(shown));
  const opened = work.jobs.find((j) => j.id === openId);
  const next = groups.find((u) => u.job.id !== openId && [u.job, ...u.reviews].some((j) => j.status === "READY" || j.status === "STALE" || j.status === "NEEDS_REVIEW"));
  const ids = (t: string) => work.jobs.filter((j) => j.tender_ids.includes(t));
  const finished = work.selected.filter((t) => ids(t).every((j) => j.status === "VERIFIED"));
  const spent = work.jobs.reduce((n, j) => n + (j.actual?.minutes ?? 0), 0);
  const line = (u: Unit) => <Line key={u.job.id} u={u} onOpen={() => setOpenId(u.job.id)} />;
  const common = groups.filter((g) => g.job.kind === "shared");
  const own = work.selected.map((t) => ({ t, list: groups.filter((g) => g.job.kind === "own" && g.job.tender_ids[0] === t), all: work.jobs.filter((j) => j.kind === "own" && j.tender_ids[0] === t) })).filter((x) => x.list.length > 0);
  return (
    <>
      <ErrorNote message={error} />
      {work.stale && <p className="notice line"><span><Icon name="warn" />{P.stale}</span><a className="text-link" href="#/portfolio/shared">{T.toPlan}</a></p>}
      <div className="stack tight"><PageHead title={T.progress(done, work.jobs.length)} sub={<>{T.summary(TEXT.list(work.selected), hours(work.optimized_minutes), hours(spent))}. {T.note}</>} />
        <progress max={work.jobs.length} value={done} aria-label={T.progress(done, work.jobs.length)} />
        <p className="muted small">{TEXT.as} {who}, {staff.find((s) => s.id === who)?.role}</p></div>
      <section className="toolbar work-filter"><b>{T.filterTitle}</b>
        <div className="segments soft" role="group" aria-label={T.filter}><button aria-pressed={open} onClick={() => setOpen(true)}>{T.todo}</button><button aria-pressed={!open} onClick={() => setOpen(false)}>{T.all}</button></div>
        <label className="role">{T.tender}<select value={tender} onChange={(e) => setTender(e.target.value)}><option value="">{T.all}</option>{work.selected.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="role">{T.how}<select value={mode} onChange={(e) => setMode(e.target.value as PlanJob["mode"] | "")}><option value="">{T.all}</option>{(["STANDARD", "ASSISTED", "EXPERT"] as const).map((k) => <option key={k} value={k}>{P.mode[k]}</option>)}</select></label>
      </section>
      {groups.length === 0 && <section className="panel state small"><p>{T.nothing}</p></section>}
      {common.length > 0 && <section className="panel"><div className="pad"><h2>{T.sharedTitle}</h2><p className="muted">{T.sharedNote}</p></div><ul className="rows inrow">{common.map(line)}</ul></section>}
      {own.length > 0 && <section className="panel"><div className="pad"><h2>{T.ownTitle}</h2><p className="muted">{T.ownNote}</p></div>
        {own.map(({ t, list, all }) => <details key={t} className="sub" open={t === tender || own.length === 1 || undefined}><summary>{t} · {T.ownOf(all.filter((j) => j.status === "VERIFIED").length, all.length)}</summary><ul className="rows inrow">{list.map(line)}</ul></details>)}</section>}
      {opened && <JobPanel key={opened.id} u={unit(opened)} next={next} who={who} act={act} error={error} onNext={() => setOpenId(next!.job.id)} onClose={() => setOpenId(null)} />}
      <FootBar title={T.readyBids(finished.length, work.selected.length)} note={T.footNote}><a className="button primary" href={`#/bid/${tender || work.selected[0]}`}>{T.openBids}<Icon name="arrow" /></a></FootBar>
    </>
  );
}
