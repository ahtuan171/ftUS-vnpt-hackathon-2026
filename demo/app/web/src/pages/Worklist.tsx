import { useState } from "react";
import { api, type OwnTask, type Worklist } from "../api";
import type { Opportunity } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { ErrorNote, hours, Icon, useLoad } from "../ui";

const T = TEXT.resources.worklist;

function Editor({ o, start }: { o: Opportunity; start: Worklist }) {
  const { busy, run } = useWorkspace();
  const [on, setOn] = useState(new Set(start.shared.filter((t) => t.on).map((t) => t.id)));
  const [own, setOwn] = useState<(OwnTask & { key: number })[]>(start.own.map((t, key) => ({ ...t, key })));
  const [nextKey, setNextKey] = useState(start.own.length);
  const [error, setError] = useState<string | null>(null);
  const toggle = (id: string) => { const next = new Set(on); if (!next.delete(id)) next.add(id); setOn(next); };
  const patch = (key: number, change: Partial<OwnTask>) => setOwn(own.map((t) => (t.key === key ? { ...t, ...change } : t)));
  const add = () => { setOwn([...own, { key: nextKey, name: "", skill: "bid", minutes: 120 }]); setNextKey(nextKey + 1); };
  const count = on.size + own.length;
  const minutes = [...start.shared.filter((t) => on.has(t.id)), ...own].reduce((n, t) => n + (t.minutes || 0), 0);
  const save = () => run(() => api.saveWorklist(o.tender.id, {
    shared: [...on], own: own.map(({ name, skill, minutes }) => ({ name: name.trim(), skill, minutes })),
  }), T.done).then(setError);

  return (
    <details className="panel" key={String(o.planned)} open={!o.planned}>
      <summary>{o.planned ? T.summary(count, hours(minutes)) : T.title}</summary>
      <form className="inset worklist" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="muted">{T.intro}</p>
        {o.rows.length === 0 && <p className="notice"><Icon name="warn" />{T.noRequirements}</p>}
        <fieldset><legend>{T.shared}</legend>
          {start.shared.map((t) => (
            <label key={t.id} className="choice"><input type="checkbox" checked={on.has(t.id)} onChange={() => toggle(t.id)} />
              <span><b>{t.name}</b><span className="muted small">{TEXT.skill[t.skill]}. {t.requirement_ids.length ? T.because(t.requirement_ids.length) : T.notNeeded}.{t.with.length > 0 && ` ${T.with(t.with)}`}</span></span>
              <span>{hours(t.minutes)} {TEXT.hour}</span></label>
          ))}
        </fieldset>
        <fieldset><legend>{T.own}</legend>
          {own.map((t) => (
            <div key={t.key} className="own-task">
              <input type="text" required minLength={2} maxLength={100} value={t.name} aria-label={T.name} placeholder={T.name} onChange={(e) => patch(t.key, { name: e.target.value })} />
              <select value={t.skill} aria-label={T.skill} onChange={(e) => patch(t.key, { skill: e.target.value })}>
                {Object.entries(TEXT.skill).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <input type="number" required min={0.25} max={200} step={0.25} value={t.minutes ? t.minutes / 60 : ""} aria-label={`${T.hours}: ${t.name}`} onChange={(e) => patch(t.key, { minutes: Math.round(Number(e.target.value) * 60) })} />
              <button type="button" className="square" aria-label={T.remove(t.name)} onClick={() => setOwn(own.filter((x) => x.key !== t.key))}><Icon name="close" /></button>
            </div>
          ))}
        </fieldset>
        <div className="toolbar"><button type="button" disabled={own.length >= 30} onClick={add}>{T.add}</button></div>
        <ErrorNote message={error} />
        <div className="line"><b>{T.total(count, hours(minutes))}</b>
          <button className="primary" disabled={busy || count === 0}>{o.planned ? T.update : T.save}</button></div>
      </form>
    </details>
  );
}

/** Gói tự thêm chưa có việc và giờ công: gợi ý từ HSMT, người dùng sửa rồi lưu để bộ tối ưu tính được. */
export default function WorklistPanel({ o }: { o: Opportunity }) {
  const { data, error } = useLoad(() => api.worklist(o.tender.id), [o.tender.id]);
  if (error) return <ErrorNote message={error} />;
  return data?.editable ? <Editor o={o} start={data} /> : null;
}
