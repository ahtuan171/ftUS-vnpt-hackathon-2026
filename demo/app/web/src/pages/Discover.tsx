import { useEffect, useRef, useState } from "react";
import { api, type DiscoveryProfile, type Level, type Notice } from "../api";
import { daysLeft } from "../decision";
import { tenderHref } from "../steps";
import { useWorkspace } from "../store";
import { OppHead } from "../Hub";
import { Sheet } from "../Panel";
import { TEXT } from "../text";
import { clock, Dialog, dmy, ErrorNote, Icon, plain, useLoad } from "../ui";

const T = TEXT.discover;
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
  const [others, setOthers] = useState(false); // tin ngoài ngành hàng, chỉ hiện khi bấm
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [country, setCountry] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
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

  if (!data) return <><OppHead tab="discover" />{error ? <ErrorNote message={error} /> : <p className="muted">{TEXT.loading}</p>}</>;

  const found = data.items.filter((n) => plain(`${n.title} ${n.buyer ?? ""} ${n.code ?? ""}`).includes(plain(query.trim()))
    && (!source || n.source === source) && (!country || n.country === country));
  const of = (l: Level) => found.filter((n) => n.level === l);
  const [high, medium, low] = [of("high"), of("medium"), of("low")];
  const countries = [...new Set(data.items.flatMap((n) => n.country ?? []))].sort((a, b) => a.localeCompare(b, "vi"));
  const last = data.last_sync;
  const searching = query.trim() !== ""; // đang tìm thì hiện cả tin ngoài ngành hàng, để không tưởng là không có

  const meta = (n: Notice) => `${[n.buyer ?? T.noBuyer, n.country].filter(Boolean).join(", ")}. ${TEXT.deadline} ${dmy(n.deadline)}, ${TEXT.daysLeft(daysLeft(n.deadline))}`;
  const follow = (n: Notice, style: string) => n.tracked_as ? <a className={`button ${style === "primary" ? "primary" : ""}`} href={tenderHref(n.tracked_as)}>{T.open(n.tracked_as)}</a>
    : <button className={style} disabled={busy} aria-label={`${T.track}: ${n.title}`} onClick={() => track(n)}>{T.track}</button>;
  const card = (n: Notice) => {
    // Nhóm "Cần cân nhắc" nêu điểm vướng trước, vì đó là điều người dùng phải nghĩ.
    const main = (n.level === "high" ? undefined : n.reasons.find((r) => !r.ok)) ?? n.reasons[0];
    return (
      <li key={keyOf(n)}>
        <div>
          <button className="plain" onClick={() => setOpenKey(keyOf(n))}>{n.title}</button> {n.changes.length > 0 ? <span className="tag">{T.changed(n.changes.map((c) => c.field).join(", "))}</span> : n.is_new && <span className="tag blue">{T.fresh}</span>}
          <p className="muted small">{meta(n)}</p>
          {main && <p className={`tone wrap ${main.ok ? "ok" : "warn"}`}><Icon name={main.ok ? "ok" : "warn"} size={16} />{main.text}</p>}
        </div>
        {follow(n, "outline")}
      </li>
    );
  };
  const opened = data.items.find((n) => keyOf(n) === openKey);

  return (
    <>
      <OppHead tab="discover">
        <a className="button" href="#/new">{T.manual}</a>
        <button disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" />{T.import}</button>
        <button className="outline" disabled={syncing} onClick={() => act(api.syncNotices, (r) => T.synced(r.added, r.changed))}><Icon name="reset" />{syncing ? T.syncing : T.sync}</button>
        <input ref={input} type="file" accept=".csv,text/csv" hidden aria-label={T.import}
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) act(() => api.importNotices(file), (r) => T.imported(r.added, r.changed, r.expired)); }} />
      </OppHead>
      <ErrorNote message={failure || error} />
      {last && !last.ok && <p className="notice"><Icon name="warn" />{T.failed(clock(last.at), last.error ?? "")}</p>}
      <section className="panel" aria-label={T.setup}>
        <div className="filters three with-action">
          <label>{T.search}<input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} /></label>
          <label>{T.source}<select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">{T.all}</option>{Object.entries(T.sources).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select></label>
          <label>{T.country}<select value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">{T.all}</option>{countries.map((c) => <option key={c}>{c}</option>)}</select></label>
          <button onClick={() => setEditing(true)}><Icon name="target" />{T.profile}</button>
        </div>
      </section>

      <section className="panel"><h2 className="panel-title">{T.level.high} ({high.length})</h2>
        {high.length ? <ul className="notice-list">{high.map(card)}</ul> : <p className="pad muted">{!data.last_success && syncing ? T.firstSync : T.emptyHigh}</p>}</section>
      {medium.length > 0 && <section className="panel"><h2 className="panel-title">{T.level.medium} ({medium.length})</h2><ul className="notice-list">{medium.map(card)}</ul></section>}
      {low.length > 0 && !searching && <p><button className="link small" aria-expanded={others} onClick={() => setOthers(!others)}>{others ? T.hideLow : T.showLow(low.length)}</button></p>}
      {(others || searching) && low.length > 0 && (
        <section className="panel"><h2 className="panel-title">{T.level.low} ({low.length})</h2><ul className="notice-list">{low.slice(0, limit).map(card)}</ul>
          {low.length > limit && <div className="more"><button onClick={() => setLimit(limit + PAGE)}>{T.more(Math.min(PAGE, low.length - limit))}</button></div>}</section>
      )}
      <p className="muted small">{T.noteShort}</p>
      <p className="muted small">{data.last_success ? T.updated(clock(data.last_success)) : T.never} {T.importNote} <a className="inline-link" href={api.templateUrl}>{T.template}</a><a className="inline-link" href={api.sampleUrl("goi-thau_gia-lap.csv")} download="goi-thau_gia-lap.csv">{T.sample}</a> {T.note}</p>
      {opened && (
        <Sheet title={opened.title} onClose={() => setOpenKey(null)} foot={<><p className="muted">{T.noteShort}</p>{follow(opened, "primary")}</>}>
          <p>{meta(opened)}</p>
          <p className="muted small">{[opened.code, opened.kind && T.kind[opened.kind], opened.budget && T.budget(opened.budget), T.sources[opened.source]].filter(Boolean).join(", ")}</p>
          <section className="panel pad stack tight"><h3>{T.whyShown}</h3><ul className="reasons">{opened.reasons.map((r) => <li key={r.text}><span className={`tone ${r.ok ? "ok" : "warn"}`}><Icon name={r.ok ? "ok" : "warn"} size={16} /></span>{r.text}</li>)}</ul></section>
          <section className="stack tight"><h3>{T.content}</h3><p>{opened.summary ? `${opened.summary}…` : T.noSummary}</p>
            {opened.url && <a className="text-link" href={opened.url} target="_blank" rel="noreferrer">{T.original}</a>}</section>
        </Sheet>)}
      {editing && <ProfileDialog profile={data.profile} onSaved={() => { notify(T.saved); reload(); }} onClose={() => setEditing(false)} />}
    </>
  );
}
