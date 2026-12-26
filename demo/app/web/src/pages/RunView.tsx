import { useEffect, useState } from "react";
import { api, type Run, type StageStatus } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { TenderBar } from "../StepBar";
import { ErrorNote, Icon, type Tone } from "../ui";

const T = TEXT.run;
const TONE: Record<StageStatus, Tone> = { pending: "wait", done: "ok", attention: "warn", failed: "bad", skipped: "wait" };
const RUN_TONE: Record<Run["status"], Tone> = { running: "wait", done: "ok", attention: "warn", failed: "bad" };
const MIN_STAGE_MS = 500; // mỗi bước chạy trong vài mili giây; giữ trên màn hình đủ lâu để đọc kịp

export default function RunView({ id }: { id?: string }) {
  const { runs, opportunities, reload } = useWorkspace();
  const [run, setRun] = useState<Run | null>(runs.find((r) => r.id === id) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;
    let current = true;
    (async () => {
      try {
        let next = (await api.runs()).find((r) => r.id === id);
        if (!current) return;
        if (!next) return setError(T.missing);
        setRun(next);
        const resumed = next.status === "running";
        while (current && next.status === "running") {
          [next] = await Promise.all([api.step(id), new Promise((done) => setTimeout(done, MIN_STAGE_MS))]);
          if (current) setRun(next);
        }
        if (current && resumed) reload();
      } catch (e) {
        if (current) setError((e as Error).message);
      }
    })();
    return () => { current = false; };
  }, [id, attempt]);

  if (!run) return <ErrorNote message={error ?? T.missing} />;
  const active = run.status === "running" ? run.stages.find((s) => s.status === "pending")?.key : undefined;
  const finished = run.stages.filter((s) => s.status !== "pending").length;
  const retry = () => { setError(null); api.retry(run.id).then(() => setAttempt(attempt + 1), (e: Error) => setError(e.message)); };

  const o = opportunities.find((x) => x.tender.id === run.tender_id);
  const extract = run.stages.find((s) => s.key === "extract");
  // Lỗi và điểm cần chú ý luôn hiện; các bước chạy trơn tru nằm trong phần chi tiết.
  const notable = run.stages.filter((s) => s.status === "attention" || s.status === "failed");
  const sentence = (text: string) => `${text}.`.replace("..", ".");

  return (
    <>
      {o && <TenderBar o={o} viewing="upload" />}
      <div><h1>{T.title}</h1><p className="muted">{run.files.join(", ")}</p></div>
      <ErrorNote message={error} />
      <section className="panel">
        <div className="line run-head" aria-live="polite">
          <h2 className={`tone ${RUN_TONE[run.status]}`}>{run.status === "running" ? <span className="spinner" /> : <Icon name={RUN_TONE[run.status]} size={22} />}{active ? T.stages[active][0] : T.status[run.status]}</h2>
          <span className="muted">{T.progress(finished, run.stages.length)}</span>
        </div>
        <progress max={run.stages.length} value={finished} aria-label={T.status[run.status]} />
        {(extract?.by || notable.length > 0 || run.status !== "running") && (
          <div className="pad stack tight">
            {extract?.by && extract.detail && <p className="by"><span className="who">{T.by[extract.by]}</span>{sentence(extract.detail)}</p>}
            {notable.filter((s) => s !== extract || !s.by).map((s) => <p key={s.key} className={`tone wrap ${TONE[s.status]}`}><Icon name={TONE[s.status]} /><span>{T.stages[s.key][0]}: {s.detail && sentence(s.detail)}</span></p>)}
            {run.status === "failed" ? <div className="toolbar"><a className="button primary" href={`#/new/${run.tender_id}`}>{T.again}</a><button onClick={retry}>{T.retry}</button></div>
              : run.status !== "running" && <div className="toolbar"><a className="button primary" href={`#/confirm/${run.tender_id}`}>{T.result}<Icon name="arrow" /></a></div>}
          </div>
        )}
      </section>
      <details className="panel">
        <summary>{T.detail(run.stages.length)}</summary>
        <ol className="stages">
          {run.stages.map((s) => {
            const on = s.key === active;
            const [name, hint] = T.stages[s.key];
            return (
              <li key={s.key} className={on ? "active" : s.status}>
                <span className={`tone ${TONE[s.status]}`}>{on ? <span className="spinner" /> : <Icon name={TONE[s.status]} size={22} />}</span>
                <div><b>{name}</b><p className={s.detail ? "" : "muted"}>{s.detail ? sentence(s.detail) : hint}</p></div>
                <span className="stage-state">{s.by && <span className="who">{T.by[s.by]}</span>}<span className="muted small">{T.stage[on ? "active" : s.status]}</span></span>
              </li>
            );
          })}
        </ol>
      </details>
    </>
  );
}
