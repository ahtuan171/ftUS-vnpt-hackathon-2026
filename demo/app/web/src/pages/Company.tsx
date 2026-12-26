import { useEffect, useState } from "react";
import { api, type Evidence } from "../api";
import { daysLeft, viewOf } from "../decision";
import { RENEWED_UNTIL, useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, Dialog, dmy, ErrorNote, Icon, Kpi, PageHead, PdfDialog, plain, ViewBadge, type Tone } from "../ui";
import AddDocument, { EvidenceForm } from "./AddDocument";

const T = TEXT.company;
type State = keyof typeof T.states;
const TONE: Record<State, Tone> = { ok: "ok", expired: "bad", early: "bad", none: "wait" };

export const CompanyTabs = ({ page }: { page: "company" | "products" | "staff" | "knowledge" }) => (
  <div className="segments start" role="group" aria-label={TEXT.nav.company}>
    <a href="#/company" aria-current={page === "company" ? "true" : undefined}>{T.title}</a>
    <a href="#/products" aria-current={page === "products" ? "true" : undefined}>{T.productsTitle}</a>
    <a href="#/staff" aria-current={page === "staff" ? "true" : undefined}>{T.staffTitle}</a>
    <a href="#/knowledge" aria-current={page === "knowledge" ? "true" : undefined}>{TEXT.knowledge.title}</a>
  </div>
);

export default function Company({ id }: { id?: string }) {
  const { company, tenders, opportunities, busy, run } = useWorkspace();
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
  const deadlineOf = Object.fromEntries(tenders.map((t) => [t.id, t.deadline]));
  // Hiệu lực xét theo hạn nộp của những gói đang dùng tài liệu, không chỉ theo hôm nay.
  const stateOf = (e: Evidence): State =>
    !e.valid_until ? "none" : daysLeft(e.valid_until) < 0 ? "expired"
      : uses(e).some((r) => e.valid_until! < deadlineOf[r.requirement.tender_id]) ? "early" : "ok";
  const invalid = company.evidence.filter((e) => TONE[stateOf(e)] === "bad");
  const gaps = rows.filter((r) => viewOf(r) === "MISSING").sort((a, b) => Number(b.requirement.mandatory) - Number(a.requirement.mandatory));
  const docs = company.evidence.filter((e) => plain(`${e.name} ${e.source}`).includes(plain(query.trim()))
    && (!type || e.type === type) && (!validity || (validity === "action" ? invalid.includes(e) : stateOf(e) === validity)));
  // Mặc định mở tài liệu đang có vấn đề, vì đó là thứ cần xử lý.
  const selected = docs.find((e) => e.id === picked) ?? docs.find((e) => invalid.includes(e)) ?? docs[0];
  const types = [...new Set(company.evidence.map((e) => e.type))];
  const typeName = (t: string) => T.group[t] ?? T.other;
  const related = selected ? uses(selected) : [];

  return (
    <>
      <PageHead title={T.title} sub={`${company.name}. ${T.sub}`}>
        <button className="primary" onClick={() => setAdding(true)}><Icon name="upload" />{T.upload}</button>
      </PageHead>
      <CompanyTabs page="company" />
      <ErrorNote message={error} />
      <dl className="kpis">
        <Kpi label={T.kpi.docs} value={company.evidence.length} icon="vault" pressed={!validity && !type} onClick={() => { setValidity(""); setType(""); setQuery(""); }} />
        <Kpi label={T.kpi.uses} value={rows.filter((r) => r.evidence).length} unit={T.kpi.of(rows.length)} icon="document" />
        <Kpi label={T.kpi.invalid} value={invalid.length} icon="risk" tone={invalid.length ? "bad" : undefined}
          pressed={validity === "action"} onClick={() => { setType(""); setQuery(""); setValidity(validity === "action" ? "" : "action"); }} />
        <Kpi label={T.kpi.gaps} value={gaps.length} icon="warn" tone={gaps.length ? "warn" : undefined} />
      </dl>
      <div className="main-aside">
        <section className="panel">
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

        <div className="stack">
          {selected && (
            <section className="panel pad detail" aria-live="polite">
              <h2>{T.detail}</h2>
              <p><b>{selected.name}</b></p>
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
                  <li key={r.requirement.id}><a href={`#/confirm/${r.requirement.tender_id}/${r.requirement.id}`}><span className="id">{r.requirement.tender_id}</span><span>{r.requirement.text}</span></a><ViewBadge view={viewOf(r)} /></li>
                ))}
              </ul>
            </section>
          )}
          <section className="panel attention">
            <h2 className="panel-title">{T.gaps}</h2>
            {gaps.length === 0 && <p className="pad">{T.gapsNone}</p>}
            <ul>
              {gaps.map(({ requirement: r }) => (
                <li key={r.id} className="warn">
                  <div className="line"><span className="muted small">{r.mandatory ? TEXT.analysis.mandatory : TEXT.analysis.optional}, {TEXT.analysis.page(r.page).toLowerCase()}</span><span className="id">{r.tender_id}</span></div>
                  <b>{r.text}</b>
                  <a className="text-link" href={`#/confirm/${r.tender_id}/${r.id}`}>{TEXT.analysis.seeEvidence}<Icon name="arrow" size={15} /></a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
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
