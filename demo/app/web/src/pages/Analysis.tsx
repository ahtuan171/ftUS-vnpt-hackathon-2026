import { useEffect, useRef, useState } from "react";
import { api, type MatchRow } from "../api";
import { isExpired, riskOf, RISKS, viewOf, type Opportunity, type View } from "../decision";
import { APPROVER, RENEWED_UNTIL, useWorkspace } from "../store";
import { TEXT } from "../text";
import {
  Badge, clock, Confirm, Deadline, Dimensions, dmy, ErrorNote, hours, Icon, PdfDialog, plain, RecBadge, threshold, useLoad, VIEW_TONE, ViewBadge,
  type IconName,
} from "../ui";
import AddDocument from "./AddDocument";

const T = TEXT.analysis;
const VIEWS: View[] = ["MET", "NOT_MET", "MISSING", "REVIEW"];
const STEP: Record<string, IconName> = { source: "document", evidence: "vault", result: "verified" };

const Head = ({ part, who }: { part: "source" | "evidence" | "result"; who: string }) => (
  <div className="line part-head"><h3><Icon name={STEP[part]} />{T.chain[part]}</h3><span className="muted small">{who}</span></div>
);

/** Chữ của đúng trang trong file gốc, tô sáng câu đã trích. */
function PageText({ fileId, page, quote }: { fileId: string; page: number; quote: string }) {
  const { data, error } = useLoad(() => api.filePage(fileId, page), [fileId, page]);
  const mark = useRef<HTMLElement>(null);
  useEffect(() => { if (mark.current) mark.current.parentElement!.scrollTop = mark.current.offsetTop - 40; }, [data]);
  if (error) return <p className="muted small">{error}</p>;
  if (!data) return <p className="muted small">{TEXT.loading}</p>;
  const plainQuote = quote.normalize("NFC").split(/\s+/).join(" ");
  const at = data.text.indexOf(plainQuote);
  if (at < 0) return <p className="tone warn wrap">{T.reviewQuote}</p>;
  return (
    <div className="page-text" tabIndex={0} aria-label={T.pageText}>
      {data.text.slice(0, at)}<mark ref={mark}>{plainQuote}</mark>{data.text.slice(at + plainQuote.length)}
    </div>
  );
}

/** Cột giữa: câu gốc của HSMT, tách khỏi mọi diễn giải, kèm phần người dùng kiểm tra. */
function Source({ row, act, busy, tenderId }: { row: MatchRow; act: (a: () => Promise<unknown>, done: string) => void; busy: boolean; tenderId: string }) {
  const r = row.requirement;
  const [pdf, setPdf] = useState(false);
  const [draft, setDraft] = useState<{ text: string; value: number | null; mandatory: boolean } | null>(null);
  const review = (d: "confirmed" | "rejected" | "none") => act(() => api.review(r.id, d), T.reviewDone);
  return (
    <section className="ws-source">
      <Head part="source" who={T.origin[r.origin]} />
      <div className="paper">
        <p className="source"><span>{r.document}</span><b>{T.page(r.page)}</b></p>
        <blockquote>{r.quote ?? T.noQuote}</blockquote>
        {r.file_id && r.page && r.quote ? <PageText fileId={r.file_id} page={r.page} quote={r.quote} /> : <p className="muted small">{T.noFile}</p>}
        {r.file_id && <button onClick={() => setPdf(true)}><Icon name="document" />{T.openPdf(r.page)}</button>}
      </div>
      {draft ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => api.editRequirement(r.id, draft), T.editDone); setDraft(null); }}>
          <label className="full">{T.editText}<textarea required minLength={3} rows={3} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></label>
          {r.operator !== "exists" && <label>{T.editValue} ({r.unit ?? TEXT.unknown})<input type="number" step="any" required value={draft.value ?? ""} onChange={(e) => setDraft({ ...draft, value: e.target.value === "" ? null : Number(e.target.value) })} /></label>}
          <label className="check full"><input type="checkbox" checked={draft.mandatory} onChange={(e) => setDraft({ ...draft, mandatory: e.target.checked })} />{T.editMandatory}</label>
          <div className="toolbar full"><button className="primary" disabled={busy}>{T.save}</button><button type="button" onClick={() => setDraft(null)}>{TEXT.cancel}</button></div>
        </form>
      ) : (
        <>
          <dl className="facts">
            <div><dt>{T.level}</dt><dd>{r.mandatory ? T.mandatory : T.optional}</dd></div>
            <div><dt>{T.compare.need}</dt><dd>{threshold(r)}</dd></div>
          </dl>
          <div className="review">
            <p className="line"><b>{T.reviewTitle}</b><span className={row.review === "confirmed" ? "tone ok" : row.review === "rejected" ? "tone bad" : "muted"}>{row.review ? T.reviewed[row.review] : T.unreviewed}</span></p>
            <div className="toolbar">
              {row.review ? <button disabled={busy} onClick={() => review("none")}>{T.undo}</button> : (
                <><button className="outline" disabled={busy} onClick={() => review("confirmed")}><Icon name="ok" />{T.confirm}</button>
                  <button disabled={busy} onClick={() => review("rejected")}><Icon name="bad" />{T.reject}</button></>
              )}
              <button disabled={busy} onClick={() => setDraft({ text: r.text, value: r.value, mandatory: r.mandatory })}>{T.edit}</button>
              <a className="button" href={`#/copilot/${tenderId}/${r.id}`}><Icon name="spark" />{T.askWhy}</a>
            </div>
          </div>
        </>
      )}
      {pdf && r.file_id && <PdfDialog fileId={r.file_id} name={r.document} page={r.page} onClose={() => setPdf(false)} />}
    </section>
  );
}

/** Cột phải: tài liệu công ty, luật áp dụng và kết luận. */
function Verdict({ row, deadline, onAdd }: { row: MatchRow; deadline: string; onAdd: () => void }) {
  const { requirement: r, evidence: e } = row;
  const [pdf, setPdf] = useState(false);
  const view = viewOf(row);
  const rule = e?.valid_until ? "expiry" : r.operator === "exists" ? "exists" : "compare";
  const pair = !e ? null
    : rule === "expiry" ? [[T.compare.until, dmy(e.valid_until!)], [T.compare.due, dmy(deadline)]]
      : rule === "compare" && e.value !== null ? [[T.compare.have, `${e.value} ${e.unit ?? ""}`], [T.compare.need, threshold(r)]]
        : null;
  return (
    <section className="ws-verdict">
      <Head part="evidence" who={e ? (r.origin === "sample" && e.origin === "sample" ? T.matchedBy.sample : T.matchedBy.other) : ""} />
      {e ? (
        <div className="doc">
          <b>{e.name}</b>
          <p>{e.value !== null && `${e.value} ${e.unit ?? ""}. `}<span className={isExpired(row, deadline) ? "tone bad" : "muted"}>{e.valid_until ? T.validUntil(dmy(e.valid_until)) : T.noExpiry}</span></p>
          <p className="line"><a className="text-link small" href={`#/company/${e.id}`}>{e.source}</a>{e.file_id && <button className="link small" onClick={() => setPdf(true)}>{T.openDoc}</button>}</p>
        </div>
      ) : <div className="doc"><p>{T.noEvidence}</p><button className="outline" onClick={onAdd}><Icon name="upload" />{T.addDoc}</button></div>}
      <Head part="result" who={T.who.rule} />
      <div className={`result ${VIEW_TONE[view]}`}>
        <div className="line"><ViewBadge view={view} />{view !== "MET" && <b>{row.reason}</b>}</div>
        {pair && <dl className="pair">{pair.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        <p><b>{T.rule}:</b> {T.ruleText[rule]}</p>
        {view === "MISSING" && <p>{T.missingNote}</p>}
      </div>
      {pdf && e?.file_id && <PdfDialog fileId={e.file_id} name={e.name} onClose={() => setPdf(false)} />}
    </section>
  );
}

export default function Analysis({ id, requirementId }: { id: string; requirementId?: string }) {
  const { opportunities, runs, busy, run } = useWorkspace();
  const o = opportunities.find((x) => x.tender.id === id) as Opportunity;
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [asTable, setAsTable] = useState(false);
  const [approving, setApproving] = useState(false);
  const [filter, setFilter] = useState<View | null>(null);
  const [query, setQuery] = useState("");
  const [mandatoryOnly, setMandatoryOnly] = useState(false);
  const [picked, setPicked] = useState(requirementId ?? o.blockers[0]?.requirement.id);
  const explorer = useRef<HTMLElement>(null);

  const show = (reqId: string) => {
    setFilter(null);
    setQuery("");
    setMandatoryOnly(false);
    setPicked(reqId);
    setAsTable(false);
    explorer.current?.scrollIntoView({ block: "start" });
  };
  useEffect(() => { if (requirementId) show(requirementId); }, [requirementId]);

  const act = (action: () => Promise<unknown>, done: string) => run(action, done).then(setError);
  // Dòng cần xem lại chưa chắc là không bắt buộc, nên bộ lọc vẫn giữ.
  const rows = o.rows.filter((r) => (!mandatoryOnly || r.requirement.mandatory || r.requirement.needs_review)
    && (!filter || viewOf(r) === filter) && plain(`${r.requirement.id} ${r.requirement.text}`).includes(plain(query.trim())));
  const types = [...new Set(rows.map((r) => r.requirement.type))];
  const ordered = types.flatMap((t) => rows.filter((r) => r.requirement.type === t));
  const index = Math.max(0, ordered.findIndex((r) => r.requirement.id === picked));
  const selected = ordered[index] as MatchRow | undefined;
  const blocked = o.blockers.length > 0 || o.criticalCount > 0 || o.rows.length === 0;
  const { status, approver } = o.pack;
  const lastRun = runs.find((r) => r.tender_id === id && r.status !== "running" && r.status !== "failed");
  const waiting = o.rows.filter((r) => r.requirement.needs_review);
  const confirmable = waiting.filter((r) => r.requirement.quote_verified).length;
  const strengths = [...new Set(o.rows.map((r) => r.requirement.type))]
    .map((type) => ({ type, rows: o.rows.filter((r) => r.requirement.type === type) }))
    .filter((g) => g.rows.every((r) => viewOf(r) === "MET"));
  const risks = o.rows.flatMap((row) => { const risk = riskOf(row); return risk ? [{ row, risk, issue: o.issues.find((i) => i.requirement_id === row.requirement.id) }] : []; })
    .sort((a, b) => RISKS.indexOf(a.risk) - RISKS.indexOf(b.risk));

  const metric = (view: View | null, label: string, n: number) => (
    <button key={label} className={view ? VIEW_TONE[view] : ""} aria-pressed={filter === view} onClick={() => setFilter(view)}>
      <span>{label}</span><b>{n}</b>
    </button>
  );

  return (
    <>
      <div className="line">
        <div className="segments" role="group" aria-label={TEXT.pickTender}>
          {[...opportunities].sort((a, b) => a.tender.id.localeCompare(b.tender.id)).map(({ tender: t }) => (
            <a key={t.id} href={`#/analysis/${t.id}`} aria-current={t.id === id ? "true" : undefined}>{TEXT.tender(t.id)}</a>
          ))}
        </div>
        <div className="toolbar">
          <a className="button" href={`#/copilot/${id}`}><Icon name="spark" />{T.ask}</a>
          <a className="button" href={`#/report/${id}`}><Icon name="download" />{T.report}</a>
          <a className="button primary" href={`#/new/${id}`}><Icon name="upload" />{T.again}</a>
        </div>
      </div>
      <ErrorNote message={error} />

      <section className="panel verdict-head">
        <div className="line">
          <div>
            <h1>{o.tender.name}</h1>
            <p className="meta"><span className="id">{id}</span><Deadline o={o} /><span className="muted">{lastRun ? T.last(clock(lastRun.started_at)) : T.never}</span>{o.tender.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}</p>
          </div>
          <RecBadge value={o.recommendation} />
        </div>
        <Dimensions o={o} />
      </section>

      {waiting.length > 0 && (
        <div className="notice line"><span><Icon name="warn" />{T.waiting(waiting.length)}</span>
          {confirmable > 0 && <button className="outline" disabled={busy} onClick={() => act(() => api.confirmExtracted(id), T.confirmedAll)}>{T.confirmAll(confirmable)}</button>}</div>
      )}

      {o.rows.length === 0 ? (
        <section className="panel state"><Icon name="document" size={36} /><h2>{T.emptyTitle(id)}</h2><p>{T.emptyBody}</p><a className="button outline" href={`#/new/${id}`}>{TEXT.nav.new}</a></section>
      ) : (
        <>
          <div className="main-aside">
            <section className="panel pad brief">
              <div className="line"><h2><Icon name="spark" size={20} />{T.summaryTitle}</h2><span className="muted small">{T.summaryBy}</span></div>
              <p className="lead">{T.overall(o.rows.filter((r) => viewOf(r) === "MET").length, o.rows.length, o.mandatory.met, o.mandatory.total)} {o.feasible === true ? TEXT.why.enough : !o.planned ? TEXT.why.unplanned : o.shortage && TEXT.why.shortage(o.shortage, hours)}</p>
              <div className="brief-cols">
                <div><h3>{T.strengths}</h3>
                  {strengths.length === 0 ? <p className="muted">{T.noStrength}</p>
                    : <ul className="reasons">{strengths.map((g) => <li key={g.type}><span className="tone ok"><Icon name="ok" /></span>{T.strength(TEXT.type[g.type] ?? g.type, g.rows.length)}</li>)}</ul>}</div>
                <div><h3>{T.advice}</h3>
                  {risks.length === 0 ? <p className="muted">{waiting.length > 0 ? T.confirmFirst : T.adviceNone}</p>
                    : <ol className="advice">{[...new Set(risks.map((r) => r.issue?.fix))].slice(0, 3).map((fix) => <li key={fix}>{fix}</li>)}</ol>}</div>
              </div>
            </section>
            <section className="panel pad decide">
              <h2>{T.decision}</h2>
              <p><b>{TEXT.package[status]}</b>{approver && ` ${T.approvedBy(approver)}`}</p>
              {status !== "APPROVED" && <p className="muted">{blocked ? T.blocked(o.blockers.length) : T.clear}</p>}
              <div className="toolbar">
                <button className="primary" disabled={busy || blocked || status === "APPROVED"} onClick={() => setApproving(true)}>{T.approve}</button>
                <button disabled={busy || blocked || status !== "DRAFT"} onClick={() => act(() => api.ready(id), T.readyDone)}>{T.ready}</button>
              </div>
            </section>
          </div>

          <section className="panel">
            <h2 className="panel-title">{T.risks}</h2>
            {waiting.length > 0 ? <p className="pad">{T.confirmFirst}</p> : risks.length === 0 && <p className="pad">{T.noRisks}</p>}
            <ul className="todo">
              {risks.map(({ row, risk, issue }) => {
                const r = row.requirement;
                return (
                  <li key={r.id} className={risk === "critical" || risk === "high" ? "critical" : ""}>
                    <Badge tone={risk === "critical" || risk === "high" ? "bad" : "warn"}>{T.risk[risk]}</Badge>
                    <div>
                      <b>{TEXT.why.failed(r.text, row.reason)}</b>
                      <p>{T.impact[risk]} {issue && `${T.fix(issue.fix)}.`}</p>
                      <p className="muted small">{T.from(T.page(r.page), r.document)}{row.evidence && `. ${row.evidence.source}`}</p>
                    </div>
                    <div className="actions">
                      {issue?.renewable_evidence_id && row.evidence?.origin === "sample" && (
                        <button className="outline" disabled={busy} title={TEXT.company.renewNote} onClick={() => act(() => api.renew(issue.renewable_evidence_id!, RENEWED_UNTIL), T.renewDone)}>
                          {TEXT.company.renew(dmy(RENEWED_UNTIL))}
                        </button>
                      )}
                      {viewOf(row) === "MISSING" && <button className="outline" onClick={() => setAdding(true)}><Icon name="upload" />{T.addDoc}</button>}
                      <button onClick={() => show(r.id)}>{T.seeEvidence}</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="panel explorer" ref={explorer}>
            <div className="line explorer-head">
              <div className="toolbar"><h2>{T.explorer}</h2>
                <div className="segments" role="group" aria-label={T.viewAs}>
                  <button aria-pressed={!asTable} onClick={() => setAsTable(false)}>{T.chainView}</button>
                  <button aria-pressed={asTable} onClick={() => setAsTable(true)}>{T.table}</button>
                </div></div>
              {selected && !asTable && (
                <div className="toolbar">
                  <span className="muted small">{T.position(index + 1, ordered.length)}</span>
                  <button className="square" aria-label={T.prev} disabled={index === 0} onClick={() => setPicked(ordered[index - 1].requirement.id)}><Icon name="back" /></button>
                  <button className="square" aria-label={T.next} disabled={index === ordered.length - 1} onClick={() => setPicked(ordered[index + 1].requirement.id)}><Icon name="next" /></button>
                </div>
              )}
            </div>
            <div className="metrics" role="group" aria-label={T.summary}>
              {metric(null, T.totalReq, o.rows.length)}
              {VIEWS.map((v) => metric(v, TEXT.view[v], o.rows.filter((r) => viewOf(r) === v).length))}
            </div>
            {asTable ? (
              <div className="scroll">
                <table className="matrix">
                  <thead><tr>{Object.values(T.cols).map((c) => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>
                    {ordered.map((row) => {
                      const r = row.requirement;
                      const risk = riskOf(row);
                      return (
                        <tr key={r.id} className="row" onClick={() => show(r.id)}>
                          <td><button className="plain">{r.text}</button><span className="muted small block">{T.page(r.page)}, {(r.mandatory ? T.mandatory : T.optional).toLowerCase()}</span></td>
                          <td>{TEXT.type[r.type] ?? r.type}</td>
                          <td><ViewBadge view={viewOf(row)} />{row.review && <span className="muted small block">{T.reviewed[row.review]}</span>}</td>
                          <td>{row.evidence?.name ?? "–"}</td>
                          <td>{risk ? T.risk[risk] : "–"}</td>
                          <td>{o.issues.find((i) => i.requirement_id === r.id)?.fix ?? "–"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <div className="workspace">
              <div className="reqs">
                <div className="reqs-tools">
                  <input type="search" placeholder={T.searchReq} aria-label={T.searchReq} value={query} onChange={(e) => setQuery(e.target.value)} />
                  <label className="check"><input type="checkbox" checked={mandatoryOnly} onChange={(e) => setMandatoryOnly(e.target.checked)} />{T.mandatoryOnly}</label>
                </div>
                {ordered.length === 0 && <p className="pad">{T.noRows}</p>}
                {types.map((type) => (
                  <div key={type}>
                    <h4>{TEXT.type[type] ?? type}</h4>
                    <ul>
                      {rows.filter((r) => r.requirement.type === type).map((r) => {
                        const view = viewOf(r);
                        return (
                          <li key={r.requirement.id}>
                            <button aria-pressed={r === selected} onClick={() => setPicked(r.requirement.id)}>
                              <span className={`tone ${VIEW_TONE[view]}`}><Icon name={VIEW_TONE[view]} /><span className="sr">{TEXT.view[view]}</span></span>
                              <span>{r.requirement.text}<span className="muted small">{T.page(r.requirement.page)}{!r.requirement.mandatory && `, ${T.optional.toLowerCase()}`}</span></span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
              {selected && <><Source key={selected.requirement.id} row={selected} act={act} busy={busy} tenderId={id} /><Verdict key={`v-${selected.requirement.id}`} row={selected} deadline={o.tender.deadline} onAdd={() => setAdding(true)} /></>}
            </div>}
          </section>
        </>
      )}
      {adding && <AddDocument onClose={() => setAdding(false)} />}
      {approving && <Confirm title={T.approveAsk(id)} body={T.approveBody(APPROVER)} action={T.approve}
        onConfirm={() => act(() => api.approve(id, APPROVER), T.approveDone)} onClose={() => setApproving(false)} />}
    </>
  );
}
