import { useRef, useState, type DragEvent } from "react";
import { api, type StoredFile } from "../api";
import type { Opportunity } from "../decision";
import { StepDone, StepHead } from "../StepBar";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { clock, dmy, ErrorNote, Icon } from "../ui";
import AddDocument from "./AddDocument";

const T = TEXT.create;
interface Upload { key: number; name: string; size: number; percent: number; stored?: StoredFile; error?: string }
const SAMPLE_CODES = ["GL-2026-001", "GL-2026-002"]; // gói trong goi-thau_gia-lap.csv có kèm HSMT
const OPTIONAL = ["risk", "resource"] as const;
let nextKey = 0;

/** Bước 2: chỉ cần chọn file rồi bấm chạy. Tài liệu công ty và phạm vi có sẵn lựa chọn mặc định trong phần tùy chọn. */
export default function UploadStep({ o }: { o: Opportunity }) {
  const { company, files, ai, runs } = useWorkspace();
  const { tender } = o;
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [sampleOn, setSampleOn] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set()); // lưu phần bỏ chọn, để tài liệu mới thêm tự được chọn
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const { deadline } = tender;
  const sample = files.find((f) => f.sample && f.tender_id === tender.id);
  // Gói lấy từ CSV giả lập thì chỉ gợi ý đúng HSMT của gói đó.
  const own = SAMPLE_CODES.find((c) => c === tender.code);
  const trySamples = own ? [`HSMT_${own}_gia-lap.pdf`] : ["T1", "T2", "T3", ...SAMPLE_CODES].map((c) => `HSMT_${c}_gia-lap.pdf`);
  const ready = uploads.filter((u) => u.stored);
  const useSample = Boolean(sample) && sampleOn && ready.length === 0;
  const docs = company.evidence.filter((e) => e.confirmed);
  const chosen = docs.filter((e) => !excluded.has(e.id));
  const uploading = uploads.some((u) => !u.stored && !u.error);
  const canStart = !uploading && (useSample || ready.length > 0);
  const last = runs.find((r) => r.tender_id === tender.id);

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
      const run = await api.startRun({
        tender_id: tender.id, file_ids: useSample ? [sample!.id] : ready.map((u) => u.stored!.id),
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
      <StepHead step="upload">{last && <a className="button" href={`#/run/${last.id}`}>{T.lastRun(clock(last.started_at))}</a>}</StepHead>
      {o.rows.length > 0 && <StepDone o={o} step="upload" text={last ? T.read(o.rows.length) : T.prepared(o.rows.length)} />}
      <section className="panel wizard">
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
                <span><b>{T.useSample(tender.id)}</b><span className="muted">{T.sampleNote}</span></span></label>
            )}
            {tender.requirement_count > 0 && ready.length > 0 && <p className="tone warn wrap"><Icon name="warn" />{T.replaceNote(tender.id)}</p>}
            {!sample && <p className="muted">{T.trySample} {trySamples.map((f) => <a key={f} className="inline-link" href={api.sampleUrl(f)} download={f}>{f}</a>)}</p>}
        <p className="muted small">{T.aiNote(ai)}</p>
        <div className="toolbar">
          <button className={o.rows.length > 0 && ready.length === 0 ? "outline" : "primary"} disabled={!canStart || starting} onClick={start}><Icon name="spark" />{starting ? T.starting : o.rows.length > 0 ? T.restart : T.start}</button>
          {!canStart && !uploading && <span className="muted">{T.needFile}</span>}
        </div>
      </section>
      <ErrorNote message={error} />
      <details className="panel">
        <summary>{T.options(chosen.length, docs.length)}</summary>
        <div className="pad stack">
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
            <fieldset><legend>{T.scope}</legend>
              {(["extract", "match", "comply"] as const).map((k) => (
                <label key={k} className="check fixed"><input type="checkbox" checked disabled />{T.scopes[k]}<span className="muted small">{T.always}</span></label>
              ))}
              {OPTIONAL.map((k) => <label key={k} className="check"><input type="checkbox" checked={!skip.has(k)} onChange={() => setSkip(toggle(skip, k))} />{T.scopes[k]}</label>)}
            </fieldset>
        </div>
      </details>
      {adding && <AddDocument onClose={() => setAdding(false)} />}
    </>
  );
}
