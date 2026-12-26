import { useRef, useState, type DragEvent } from "react";
import { api, type StoredFile } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { dmy, ErrorNote, Icon, PageHead } from "../ui";
import AddDocument from "./AddDocument";

const T = TEXT.create;
interface Upload { key: number; name: string; size: number; percent: number; stored?: StoredFile; error?: string }
const OPTIONAL = ["risk", "resource"] as const;
let nextKey = 0;

export default function NewAnalysis({ tenderId }: { tenderId?: string }) {
  const { tenders, company, files, ai } = useWorkspace();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"existing" | "fresh">("existing");
  const [picked, setPicked] = useState(tenders.find((t) => t.id === tenderId)?.id ?? tenders[0]?.id ?? "");
  const [draft, setDraft] = useState({ name: "", code: "", deadline: "", description: "" });
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [sampleOn, setSampleOn] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set()); // lưu phần bỏ chọn, để tài liệu mới thêm tự được chọn
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const tender = mode === "existing" ? tenders.find((t) => t.id === picked) : undefined;
  const deadline = tender?.deadline ?? draft.deadline;
  const sample = files.find((f) => f.sample && f.tender_id === tender?.id);
  const ready = uploads.filter((u) => u.stored);
  const useSample = Boolean(sample) && sampleOn && ready.length === 0;
  const docs = company.evidence.filter((e) => e.confirmed);
  const chosen = docs.filter((e) => !excluded.has(e.id));
  const uploading = uploads.some((u) => !u.stored && !u.error);
  const valid = [tender ? true : draft.name.trim().length >= 3 && draft.deadline !== "", !uploading && (useSample || ready.length > 0), true, true];
  const complete = valid.every(Boolean);

  const patch = (key: number, change: Partial<Upload>) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...change } : u)));
  const add = (list: FileList | null) => {
    for (const file of list ?? []) {
      const key = nextKey++;
      setUploads((u) => [...u, { key, name: file.name, size: file.size, percent: 0 }]);
      api.upload(file, (percent) => patch(key, { percent })).then((stored) => patch(key, { stored }), (e: Error) => patch(key, { error: e.message }));
    }
  };
  const remove = (u: Upload) => {
    setUploads((list) => list.filter((x) => x.key !== u.key));
    if (u.stored) api.removeFile(u.stored.id).catch(() => {});
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); };
  const toggle = (set: Set<string>, id: string) => { const next = new Set(set); if (!next.delete(id)) next.add(id); return next; };

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const target = tender ?? await api.addTender({
        name: draft.name.trim(), deadline: draft.deadline, code: draft.code.trim() || undefined, description: draft.description.trim() || undefined,
      });
      const run = await api.startRun({
        tender_id: target.id, file_ids: useSample ? [sample!.id] : ready.map((u) => u.stored!.id),
        evidence_ids: chosen.map((e) => e.id), skip: [...skip],
      });
      location.hash = `#/run/${run.id}`;
    } catch (e) {
      setError((e as Error).message);
      setStarting(false);
    }
  }

  const groups = Object.entries(TEXT.company.group).map(([key, name]) => ({ key, name, list: docs.filter((e) => e.type === key) })).filter((g) => g.list.length);

  return (
    <>
      <PageHead title={T.title} sub={T.sub} />
      <ol className="stepper" aria-label={T.stepsLabel}>
        {T.steps.map((name, i) => (
          <li key={name}>
            <button aria-current={i === step ? "step" : undefined} disabled={valid.slice(0, i).some((v) => !v)} onClick={() => setStep(i)}>
              <span className="step-no">{i < step && valid[i] ? <Icon name="ok" size={20} /> : i + 1}</span>{name}
            </button>
          </li>
        ))}
      </ol>

      <section className="panel wizard">
        {step === 0 && (
          <>
            <div className="segments" role="group" aria-label={T.steps[0]}>
              <button aria-pressed={mode === "existing"} onClick={() => setMode("existing")}>{T.existing}</button>
              <button aria-pressed={mode === "fresh"} onClick={() => setMode("fresh")}>{T.fresh}</button>
            </div>
            {mode === "existing" ? (
              <div className="choices">
                {tenders.map((t) => (
                  <label key={t.id} className="choice"><input type="radio" name="tender" checked={t.id === picked} onChange={() => { setPicked(t.id); setSampleOn(true); }} />
                    <span><b>{TEXT.tenderTitle(t.id, t.name)}</b><span className="muted">{TEXT.deadline} {dmy(t.deadline)}</span></span></label>
                ))}
              </div>
            ) : (
              <div className="form">
                <label className="full">{T.name}<input value={draft.name} maxLength={200} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
                <label>{T.deadline}<input type="date" value={draft.deadline} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} /></label>
                <label>{T.code}<input value={draft.code} maxLength={50} onChange={(e) => setDraft({ ...draft, code: e.target.value })} /></label>
                <label className="full">{T.description}<textarea rows={2} maxLength={1000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
                {!valid[0] && <p className="muted full">{T.needName}</p>}
              </div>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <div className={`dropzone ${dragging ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop}>
              <Icon name="upload" size={32} />
              <h3>{T.drop}</h3>
              <input ref={input} type="file" accept="application/pdf" multiple hidden aria-label={T.browse} onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              <button className="outline" onClick={() => input.current?.click()}>{T.browse}</button>
              <p className="muted small">{T.limits}</p>
            </div>
            {uploads.length > 0 && (
              <ul className="files" aria-live="polite">
                {uploads.map((u) => (
                  <li key={u.key}>
                    <Icon name="document" />
                    <div><b>{u.name}</b><p className="muted small">{TEXT.size(u.size)}{u.stored?.pages && `, ${TEXT.pages(u.stored.pages)}`}</p>
                      {!u.stored && !u.error && <progress max={100} value={u.percent} aria-label={u.name} />}</div>
                    <span className={`tone wrap ${u.error ? "bad" : u.stored ? "ok" : "wait"}`}><Icon name={u.error ? "bad" : u.stored ? "ok" : "wait"} />
                      {u.error ? `${T.fileState.failed}: ${u.error}` : u.stored ? T.fileState.ready : T.fileState.uploading(u.percent)}</span>
                    <button className="square" aria-label={T.remove(u.name)} disabled={!u.stored && !u.error} onClick={() => remove(u)}><Icon name="close" /></button>
                  </li>
                ))}
              </ul>
            )}
            {sample && ready.length === 0 && (
              <label className="choice"><input type="checkbox" checked={sampleOn} onChange={(e) => setSampleOn(e.target.checked)} />
                <span><b>{T.useSample(tender!.id)}</b><span className="muted">{T.sampleNote}</span></span></label>
            )}
            {tender && tender.requirement_count > 0 && ready.length > 0 && <p className="tone warn wrap"><Icon name="warn" />{T.replaceNote(tender.id)}</p>}
            {!sample && <p className="muted">{T.trySample} {files.filter((f) => f.sample).map((f) => <a key={f.id} className="inline-link" href={api.fileUrl(f.id)} download={f.name}>{f.name}</a>)}</p>}
            {!valid[1] && !uploading && <p className="muted">{T.needFile}</p>}
          </>
        )}

        {step === 2 && (
          <>
            <div className="line">
              <div><h2>{T.picked(chosen.length, docs.length)}</h2><p className="muted">{T.docs}</p></div>
              <div className="toolbar">
                <button onClick={() => setExcluded(chosen.length === docs.length ? new Set(docs.map((e) => e.id)) : new Set())}>{chosen.length === docs.length ? T.pickNone : T.pickAll}</button>
                <button className="outline" onClick={() => setAdding(true)}><Icon name="upload" />{TEXT.company.upload}</button>
              </div>
            </div>
            <div className="doc-groups">
              {groups.map((g) => (
                <fieldset key={g.key}><legend>{g.name}</legend>
                  {g.list.map((e) => {
                    const late = e.valid_until !== null && deadline !== "" && e.valid_until < deadline;
                    return (
                      <label key={e.id} className="choice"><input type="checkbox" checked={!excluded.has(e.id)} onChange={() => setExcluded(toggle(excluded, e.id))} />
                        <span><b>{e.name}</b>
                          <span className={late ? "tone bad" : "muted"}>{late ? T.expired(dmy(e.valid_until!)) : e.valid_until ? TEXT.analysis.validUntil(dmy(e.valid_until)) : TEXT.analysis.noExpiry}</span>
                          <span className="muted small">{TEXT.company.origin[e.origin]}</span></span></label>
                    );
                  })}
                </fieldset>
              ))}
            </div>
          </>
        )}

        {step === 3 && (
          <div className="duo">
            <div>
              <h2>{T.steps[3]}</h2>
              <dl className="facts">
                <div><dt>{T.review.tender}</dt><dd>{tender ? TEXT.tenderTitle(tender.id, tender.name) : draft.name}</dd></div>
                <div><dt>{T.deadline}</dt><dd>{deadline && dmy(deadline)}</dd></div>
                <div><dt>{T.review.files}</dt><dd>{useSample ? sample!.name : ready.map((u) => u.name).join(", ")}</dd></div>
                <div><dt>{T.review.docs}</dt><dd>{T.picked(chosen.length, docs.length)}</dd></div>
              </dl>
              <p className="notice info"><Icon name="spark" />{T.aiNote(ai)}</p>
            </div>
            <fieldset><legend>{T.scope}</legend>
              {(["extract", "match", "comply"] as const).map((k) => (
                <label key={k} className="check fixed"><input type="checkbox" checked disabled />{T.scopes[k]}<span className="muted small">{T.always}</span></label>
              ))}
              {OPTIONAL.map((k) => <label key={k} className="check"><input type="checkbox" checked={!skip.has(k)} onChange={() => setSkip(toggle(skip, k))} />{T.scopes[k]}</label>)}
            </fieldset>
          </div>
        )}
      </section>
      <ErrorNote message={error} />
      <div className="line">
        <button disabled={step === 0} onClick={() => setStep(step - 1)}>{T.back}</button>
        {step < 3 ? <button className="primary" disabled={!valid[step]} onClick={() => setStep(step + 1)}>{T.next}<Icon name="arrow" /></button>
          : <button className="primary" disabled={!complete || starting} onClick={start}><Icon name="spark" />{starting ? T.starting : T.start}</button>}
      </div>
      {adding && <AddDocument onClose={() => setAdding(false)} />}
    </>
  );
}
