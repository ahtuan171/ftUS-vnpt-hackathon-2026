import { useState } from "react";
import { api, type DemoStage } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Table } from "./Portfolio";
import { Confirm, ErrorNote, hours, Kpi, PageHead, useLoad } from "../ui";

const T = TEXT.impact;

export default function Impact() {
  const { run, busy, opportunities } = useWorkspace();
  const { data: m, error: failed } = useLoad(api.metrics, [opportunities]);
  const [stage, setStage] = useState<DemoStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const funnel = m && ([[T.tenders, m.tenders], [T.read, m.with_requirements], [T.qualified, m.qualified.length], [T.selected, m.selected.length], [T.ready, m.ready.length], [T.submitted, m.submitted.length]] as const);
  return (
    <>
      <PageHead title={T.title} sub={T.sub} />
      <ErrorNote message={error ?? failed} />
      {m && funnel && (
        <>
          <dl className="kpis">
            <Kpi label={T.recovered} value={m.recovered.length} note={TEXT.list(m.recovered)} />
            <Kpi label={T.saved} value={hours(m.baseline_minutes - m.optimized_minutes)} unit={TEXT.hour} note={T.savedNote(hours(m.baseline_minutes), hours(m.optimized_minutes))} />
            <Kpi label={T.uses} value={m.shared_uses} note={T.usesNote(m.outputs)} />
            <Kpi label={T.reused} value={m.reused} />
            <Kpi label={T.jobs} value={`${m.jobs_done}/${m.jobs}`} />
            <Kpi label={T.errors} value={m.failed} note={T.errorsNote(m.not_checked)} tone={m.failed ? "bad" : undefined} />
          </dl>
          <section className="panel pad"><h2>{T.funnel}</h2>
            <ul className="funnel">{funnel.map(([name, n]) => <li key={name}><span>{name}</span><div><i style={{ width: `${m.tenders ? (n / m.tenders) * 100 : 0}%` }} /></div><b>{n}</b></li>)}</ul></section>
          <section className="panel pad stack tight"><h2>{T.actual}</h2>{m.measured.jobs + m.simulated.jobs === 0 ? <p>{T.noTime}</p> : <><Table head={Object.values(T.actualCols)}>{([[T.measured, m.measured], [T.simulated, m.simulated]] as const).map(([name, a]) => (
              <tr key={name}><td>{name}</td><td>{a.jobs}</td>{[a.estimate, a.minutes, a.execution, a.review, a.rework].map((n, i) => <td key={i}>{a.jobs ? hours(n) : "–"}</td>)}</tr>))}</Table><p className="muted small">{T.actualNote}</p></>}<p className="muted small">{T.disclaimer}</p></section>
        </>
      )}
      <section className="panel pad stack tight"><h2>{T.demo}</h2><p className="muted">{T.demoNote}</p>
        <div className="toolbar">{(Object.keys(T.stage) as DemoStage[]).map((s, i) => <button key={s} disabled={busy} onClick={() => setStage(s)}>{i + 1}. {T.stage[s]}</button>)}</div></section>
      {stage && <Confirm title={T.ask} body={`${T.stage[stage]}. ${T.demoNote}`} action={T.run} onConfirm={() => run(() => api.prepareDemo(stage), T.ran).then(setError)} onClose={() => setStage(null)} />}
    </>
  );
}
