import { useEffect, useState } from "react";
import { api, type Evidence } from "../api";
import { viewOf } from "../decision";
import { InsightSection } from "../InsightCard";
import { companyInsights, documentState, isInvalid } from "../insights";
import { waitingOf } from "../steps";
import { RENEWED_UNTIL, useWorkspace } from "../store";
import { TEXT } from "../text";
import { Tid, Badge, Dialog, dmy, ErrorNote, Icon, Kpi, PageHead, PdfDialog, plain, ViewBadge, type Tone } from "../ui";
import { Sheet } from "../Panel";
import AddDocument, { EvidenceForm } from "./AddDocument";

const T = TEXT.company;
type State = keyof typeof T.states;
const TONE: Record<State, Tone> = { ok: "ok", expired: "bad", early: "bad", none: "wait" };

export const CompanyTabs = ({ page }: { page: "company" | "products" | "staff" | "knowledge" }) => (
  <nav className="segments tabs" aria-label={TEXT.nav.company}>
    <a href="#/company" aria-current={page === "company" ? "page" : undefined}>{T.title}</a>
    <a href="#/products" aria-current={page === "products" ? "page" : undefined}>{T.productsTitle}</a>
    <a href="#/staff" aria-current={page === "staff" ? "page" : undefined}>{T.staffTitle}</a>
    <a href="#/knowledge" aria-current={page === "knowledge" ? "page" : undefined}>{TEXT.knowledge.title}</a>
  </nav>
);

export default function Company({ id }: { id?: string }) {
  const w = useWorkspace();
  const { company, opportunities, busy, run } = w;
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [validity, setValidity] = useState("");
  const [picked, setPicked] = useState<string | null>(id ?? null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Evidence | null>(null);
  const [viewing, setViewing] = useState<Evidence | null>(null);
  useEffect(() => { if (id) setPicked(id); }, [id]);

  const rows = opportunities.flatMap((o) => o.rows);
  const uses = (e: Evidence) => rows.filter((r) => r.evidence?.id === e.id);
  const stateOf = (e: Evidence): State => documentState(e, opportunities);
  const invalid = company.evidence.filter((e) => isInvalid(e, opportunities));
  const missing = rows.filter((r) => viewOf(r) === "MISSING").length;
  const have = rows.filter((r) => r.evidence).length;
  const met = rows.filter((r) => viewOf(r) === "MET").length;
  const waiting = opportunities.reduce((n, o) => n + waitingOf(o).length, 0) + company.evidence.filter((e) => !e.confirmed).length;
  const docs = company.evidence.filter((e) => plain(`${e.name} ${e.source}`).includes(plain(query.trim()))
    && (!type || e.type === type) && (!validity || (validity === "action" ? invalid.includes(e) : stateOf(e) === validity)));
  const selected = company.evidence.find((e) => e.id === picked);
  // Mở từ liên kết #/company/E07 thì khi đóng phải bỏ mã khỏi đường dẫn, để bấm lại liên kết đó vẫn mở được.
  const shut = () => { setPicked(null); if (id) location.replace("#/company"); };
  const types = [...new Set(company.evidence.map((e) => e.type))];
  const typeName = (t: string) => T.group[t] ?? T.other;
  const related = selected ? uses(selected) : [];

  return (
    <>
      <PageHead title={TEXT.nav.company} sub={`${company.name}. ${T.sub}`}>
        <button className="primary" onClick={() => setAdding(true)}><Icon name="upload" />{T.upload}</button>
      </PageHead>
      <CompanyTabs page="company" />
      <ErrorNote message={error} />
      <dl className="kpis">
        <Kpi label={T.kpi.docs} value={company.evidence.length - invalid.length} unit={T.kpi.of(company.evidence.length)} icon="vault" note={T.kpi.docsNote} share={company.evidence.length ? 1 - invalid.length / company.evidence.length : 0} />
        <Kpi label={T.kpi.uses} value={have} unit={T.kpi.of(rows.length)} icon="document" note={T.kpi.usesNote} share={rows.length ? have / rows.length : 0} />
        <Kpi label={T.kpi.invalid} value={invalid.length} icon="risk" tone={invalid.length ? "bad" : undefined} note={T.kpi.invalidNote}
          pressed={validity === "action"} onClick={() => { setType(""); setQuery(""); setValidity(validity === "action" ? "" : "action"); }} />
        <Kpi label={T.kpi.waiting} value={waiting} icon="wait" tone={waiting ? "warn" : undefined} note={T.kpi.waitingNote} />
      </dl>
      <InsightSection title={T.analysis} items={companyInsights(w)} limit={4} prompt={T.analysisPrompt} label={TEXT.insight.deeper}
        summary={T.summary(company.evidence.length, have, rows.length, opportunities.length, met) + T.summaryRisk(invalid.length, missing)} />
      <section className="panel">
          <h2 className="panel-title">{T.library}</h2>
          <div className="filters three">
            <label>{T.search}<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label>{T.filterType}<select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">{T.all}</option>{types.map((t) => <option key={t} value={t}>{typeName(t)}</option>)}</select></label>
            <label>{T.filterState}<select value={validity} onChange={(e) => setValidity(e.target.value)}>
              <option value="">{T.all}</option><option value="action">{T.needsAction}</option>{(Object.keys(T.states) as State[]).map((s) => <option key={s} value={s}>{T.states[s]}</option>)}</select></label>
          </div>
          {docs.length === 0 ? <p className="pad">{T.noDocs}</p> : (
            <div className="scroll">
              <table className="docs">
                <thead><tr><th>{T.doc}</th><th>{T.until}</th><th>{T.state}</th><th className="num">{T.usedBy}</th></tr></thead>
                <tbody>
                  {docs.map((e) => {
                    const state = stateOf(e);
                    return (
                      <tr key={e.id} className={`row ${e === selected ? "selected" : ""}`} onClick={() => setPicked(e.id)}>
                        <td><button className="plain" aria-pressed={e === selected}>{e.name}</button><span className="muted small block">{typeName(e.type)}</span></td>
                        <td className="nowrap">{e.valid_until ? dmy(e.valid_until) : "–"}</td>
                        <td>{state === "none" ? <span className="muted">{T.states.none}</span> : <Badge tone={TONE[state]}>{T.states[state]}</Badge>}</td>
                        <td className="num">{T.uses(uses(e).length)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="note small">{T.missing}</p>
        </section>

          {selected && (
            <Sheet title={selected.name} onClose={shut}>
              <dl className="facts">
                <div><dt>{T.value}</dt><dd>{selected.value !== null ? `${selected.value} ${selected.unit ?? ""}` : "–"}</dd></div>
                <div><dt>{T.until}</dt><dd>{selected.valid_until ? dmy(selected.valid_until) : "–"}</dd></div>
                <div><dt>{T.file}</dt><dd>{selected.source}</dd></div>
                <div><dt>{T.version}</dt><dd>{selected.version}</dd></div>
                <div><dt>{T.originLabel}</dt><dd>{T.origin[selected.origin]}</dd></div>
              </dl>
              <div className="toolbar">
                <button onClick={() => setEditing(selected)}>{T.editDoc}</button>
                {selected.file_id ? <button onClick={() => setViewing(selected)}>{T.viewFile}</button> : <span className="muted small">{T.noFile}</span>}
              </div>
              {invalid.includes(selected) && selected.origin === "sample" && (
                <button className="outline" disabled={busy} title={T.renewNote} onClick={() => run(() => api.renew(selected.id, RENEWED_UNTIL), TEXT.analysis.renewDone).then(setError)}>
                  {T.renew(dmy(RENEWED_UNTIL))}
                </button>
              )}
              <h3>{T.related}</h3>
              {related.length === 0 && <p className="muted">{T.notUsed}</p>}
              <ul className="related">
                {related.map((r) => (
                  <li key={r.requirement.id}><a href={`#/confirm/${r.requirement.tender_id}/${r.requirement.id}`}><Tid id={r.requirement.tender_id} /><span>{r.requirement.text}</span></a><ViewBadge view={viewOf(r)} /></li>
                ))}
              </ul>
            </Sheet>
          )}
      <p className="muted small">{T.samples} {["giay-uy-quyen_gia-lap.pdf", "iso27001-moi_gia-lap.pdf"].map((f) => <a key={f} className="inline-link" href={api.sampleUrl(f)} download>{f}</a>)}</p>
      {adding && <AddDocument onClose={() => setAdding(false)} onAdded={(e) => setPicked(e.id)} />}
      {viewing?.file_id && <PdfDialog fileId={viewing.file_id} name={viewing.name} onClose={() => setViewing(null)} />}
      {editing && (
        <Dialog title={T.editTitle} onClose={() => setEditing(null)}>
          <EvidenceForm start={editing} action={T.save} busy={busy} onCancel={() => setEditing(null)}
            onSave={({ name, type: kind, attribute, value, unit, valid_until, product_id }) => run(() => api.editEvidence(editing.id, { name, type: kind, attribute, value, unit, valid_until, product_id }), T.editDone)
              .then((e) => { setError(e); setEditing(null); })} />
        </Dialog>
      )}
    </>
  );
}
