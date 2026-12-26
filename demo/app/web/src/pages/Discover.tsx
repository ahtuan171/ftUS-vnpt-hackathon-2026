import { Fragment, useEffect, useRef, useState } from "react";
import { api, type DiscoveryProfile, type Level, type Notice } from "../api";
import { daysLeft } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, clock, Dialog, dmy, ErrorNote, Icon, PageHead, plain, useLoad, type Tone } from "../ui";

const T = TEXT.discover;
const LEVELS: Level[] = ["high", "medium", "low"];
const TONE: Record<Level, Tone> = { high: "ok", medium: "warn", low: "wait" };
const PAGE = 30;
const keyOf = (n: Notice) => `${n.source}:${n.source_id}`;

function ProfileDialog({ profile, onSaved, onClose }: { profile: DiscoveryProfile; onSaved: () => void; onClose: () => void }) {
  const [draft, setDraft] = useState({ products: profile.products.join(", "), related: profile.related.join(", "), markets: profile.markets.join(", ") });
  const [error, setError] = useState<string | null>(null);
  const words = (s: string) => [...new Set(s.split(/[,\n]/).map((w) => w.trim()).filter((w) => w.length > 1))];
  const body = { products: words(draft.products), related: words(draft.related), markets: words(draft.markets) };
  const save = () => api.saveProfile(body).then(() => { onSaved(); onClose(); }, (e: Error) => setError(e.message));
  return (
    <Dialog title={T.profile} onClose={onClose}>
      <p className="muted">{T.profileNote}</p>
      <div className="form">
        {(["products", "related", "markets"] as const).map((k) => (
          <label key={k} className="full">{T[k]}<textarea rows={k === "markets" ? 2 : 3} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} /></label>
        ))}
      </div>
      <ErrorNote message={error} />
      <div className="toolbar end"><button onClick={onClose}>{TEXT.cancel}</button>
        <button className="primary" disabled={!body.products.length || !body.markets.length} onClick={save}>{T.save}</button></div>
    </Dialog>
  );
}

export default function Discover() {
  const { notify, reload: reloadWorkspace } = useWorkspace();
  const { data, error, reload } = useLoad(api.discovery, []);
  const [level, setLevel] = useState<Level | null>(null); // null: nhóm tốt nhất đang có tin
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [country, setCountry] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const syncing = busy || Boolean(data?.syncing);

  // Máy chủ đang tự cập nhật thì chờ rồi tải lại, để tin mới hiện ra mà không cần bấm.
  useEffect(() => {
    if (!data?.syncing) return;
    const timer = setTimeout(reload, 3000);
    return () => clearTimeout(timer);
  }, [data]);

  async function act<R>(action: () => Promise<R>, done: (result: R) => string) {
    setBusy(true);
    setFailure(null);
    try {
      notify(done(await action()));
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
      reload();
    }
  }
  const track = (n: Notice) => act(() => api.track(n), (t) => { reloadWorkspace(); return T.tracked(t.id); });

  if (!data) return <><PageHead title={T.title} sub={T.sub} />{error ? <ErrorNote message={error} /> : <p className="muted">{TEXT.loading}</p>}</>;

  const found = data.items.filter((n) => plain(`${n.title} ${n.buyer ?? ""} ${n.code ?? ""}`).includes(plain(query.trim()))
    && (!source || n.source === source) && (!country || n.country === country));
  const count = (l: Level) => found.filter((n) => n.level === l).length;
  const active = level ?? LEVELS.find(count) ?? "high";
  const rows = found.filter((n) => n.level === active);
  const countries = [...new Set(data.items.flatMap((n) => n.country ?? []))].sort((a, b) => a.localeCompare(b, "vi"));
  const last = data.last_sync;

  return (
    <>
      <PageHead title={T.title} sub={T.sub}>
        <button onClick={() => setEditing(true)}><Icon name="target" />{T.profile}</button>
        <button className="outline" disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" />{T.import}</button>
        <button className="primary" disabled={syncing} onClick={() => act(api.syncNotices, (r) => T.synced(r.added, r.changed))}><Icon name="reset" />{syncing ? T.syncing : T.sync}</button>
        <input ref={input} type="file" accept=".csv,text/csv" hidden aria-label={T.import}
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) act(() => api.importNotices(file), (r) => T.imported(r.added, r.changed, r.expired)); }} />
      </PageHead>
      <ErrorNote message={failure || error} />
      {last && !last.ok && <p className="notice"><Icon name="warn" />{T.failed(clock(last.at), last.error ?? "")}</p>}
      <p className="muted small">{data.last_success ? T.updated(clock(data.last_success)) : syncing ? T.firstSync : T.never} {T.importNote} <a className="inline-link" href={api.templateUrl}>{T.template}</a></p>

      <section className="panel">
        <div className="filters three">
          <label>{T.search}<input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} /></label>
          <label>{T.source}<select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{T.all}</option>{Object.entries(T.sources).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
          <label>{T.country}<select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">{T.all}</option>{countries.map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        <div className="table-note">
          <div className="segments" role="group" aria-label={T.levels}>
            {LEVELS.map((l) => <button key={l} aria-pressed={l === active} onClick={() => { setLevel(l); setLimit(PAGE); }}>{T.level[l]} ({count(l)})</button>)}
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="state small"><Icon name="search" size={32} /><p>{active === "high" ? T.emptyHigh : T.empty}</p></div>
        ) : (
          <div className="scroll">
            <table className="opps notices">
              <thead><tr><th>{T.cols.name}</th><th>{T.cols.buyer}</th><th>{T.cols.due}</th><th>{T.cols.why}</th><th><span className="sr">{T.track}</span></th></tr></thead>
              <tbody>
                {rows.slice(0, limit).map((n) => {
                  const key = keyOf(n);
                  const shown = open === key;
                  return (
                    <Fragment key={key}>
                      <tr>
                        <td className="name">
                          <b>{n.title}</b>
                          <span className="muted small">{[n.code, n.kind && T.kind[n.kind], n.budget && T.budget(n.budget), T.sources[n.source]].filter(Boolean).join(", ")}</span>
                          {n.changes.length > 0 ? <span className="tag">{T.changed(n.changes.map((c) => c.field).join(", "))}</span> : n.is_new && <span className="tag blue">{T.fresh}</span>}
                          <button className="link small" aria-expanded={shown} onClick={() => setOpen(shown ? null : key)}>{shown ? T.hide : T.show}</button>
                        </td>
                        <td><span>{n.buyer ?? TEXT.unknown}</span><span className="muted small">{n.country}</span></td>
                        <td><span>{dmy(n.deadline)}</span><span className="muted small">{TEXT.daysLeft(daysLeft(n.deadline))}</span></td>
                        <td><Badge tone={TONE[n.level]}>{T.level[n.level]}</Badge>
                          <ul className="reasons">{n.reasons.map((r) => <li key={r.text}><span className={`tone ${r.ok ? "ok" : "warn"}`}><Icon name={r.ok ? "ok" : "warn"} size={16} /></span>{r.text}</li>)}</ul></td>
                        <td>{n.tracked_as ? <a className="button" href={`#/new/${n.tracked_as}`}>{T.open(n.tracked_as)}</a>
                          : <button className="outline" disabled={busy} aria-label={`${T.track}: ${n.title}`} onClick={() => track(n)}>{T.track}</button>}</td>
                      </tr>
                      {shown && <tr className="quick"><td colSpan={5}><p>{n.summary ? `${n.summary}…` : T.noSummary}</p>
                        {n.url && <a className="inline-link" href={n.url} target="_blank" rel="noreferrer">{T.original}</a>}</td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {rows.length > limit && <div className="more"><button onClick={() => setLimit(limit + PAGE)}>{T.more(Math.min(PAGE, rows.length - limit))}</button></div>}
          </div>
        )}
      </section>
      <p className="muted small">{T.note}</p>
      {editing && <ProfileDialog profile={data.profile} onSaved={() => { notify(T.saved); reload(); }} onClose={() => setEditing(false)} />}
    </>
  );
}
