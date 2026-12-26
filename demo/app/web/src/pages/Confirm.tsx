import { useContext, useEffect, useRef, useState } from "react";
import { api, type MatchRow } from "../api";
import { isExpired, viewOf, type Opportunity } from "../decision";
import { StepDone, StepHead } from "../StepBar";
import { waitingOf } from "../steps";
import { OpenAssistContext, useWorkspace } from "../store";
import { TEXT } from "../text";
import { dmy, ErrorNote, Icon, PdfDialog, threshold, useLoad, VIEW_TONE, ViewBadge } from "../ui";

const T = TEXT.analysis;
const C = TEXT.confirm;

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

/** Kết luận của luật và tài liệu được ghép. Ở bước này chỉ để tham khảo nên nằm trong phần mở rộng. */
function Verdict({ row, deadline }: { row: MatchRow; deadline: string }) {
  const { requirement: r, evidence: e } = row;
  const view = viewOf(row);
  const rule = e?.valid_until ? "expiry" : r.operator === "exists" ? "exists" : "compare";
  const pair = !e ? null
    : rule === "expiry" ? [[T.compare.until, dmy(e.valid_until!)], [T.compare.due, dmy(deadline)]]
      : rule === "compare" && e.value !== null ? [[T.compare.have, `${e.value} ${e.unit ?? ""}`], [T.compare.need, threshold(r)]]
        : null;
  return (
    <div className={`result ${VIEW_TONE[view]}`}>
      <div className="line"><ViewBadge view={view} />{view !== "MET" && <b>{row.reason}</b>}<span className="muted small">{T.who.rule}</span></div>
      {e ? <p>{T.chain.evidence}: <a className="text-link" href={`#/company/${e.id}`}>{e.name}</a>
        {e.valid_until && <span className={isExpired(row, deadline) ? "tone bad" : "muted"}> {T.validUntil(dmy(e.valid_until))}</span>}
        <span className="muted small block">{r.origin === "sample" && e.origin === "sample" ? T.matchedBy.sample : T.matchedBy.other}</span></p>
        : <p>{T.noEvidence}</p>}
      {pair && <dl className="pair">{pair.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      <p><b>{T.rule}:</b> {T.ruleText[rule]}</p>
    </div>
  );
}

function Check({ row, o, act, busy, onReviewed }: {
  row: MatchRow; o: Opportunity; act: (a: () => Promise<unknown>, done: string) => Promise<boolean>; busy: boolean; onReviewed: () => void;
}) {
  const r = row.requirement;
  const openAssist = useContext(OpenAssistContext);
  const [pdf, setPdf] = useState(false);
  const [draft, setDraft] = useState<{ text: string; value: number | null; mandatory: boolean } | null>(null);
  const review = async (d: "confirmed" | "rejected" | "none") => { if (await act(() => api.review(r.id, d), T.reviewDone) && d !== "none") onReviewed(); };
  const save = async () => { if (draft && await act(() => api.editRequirement(r.id, draft), T.editDone)) { setDraft(null); onReviewed(); } };
  return (
    <div className="check-pane">
      <div>
        <p className="line"><span className="muted small">{C.machine}</span><span className="who">{T.origin[r.origin]}</span></p>
        <h2>{r.text}</h2>
        <p className="muted">{r.mandatory ? T.mandatory : T.optional}. {T.compare.need}: <b>{threshold(r)}</b></p>
      </div>
      <div className="paper">
        <p className="source"><span>{r.document}</span><b>{T.page(r.page)}</b></p>
        <blockquote>{r.quote ?? T.noQuote}</blockquote>
      </div>
      {r.needs_review && r.quote_verified === false && <p className="tone warn wrap"><Icon name="warn" />{C.unverified}</p>}
      {draft ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="full">{T.editText}<textarea required minLength={3} rows={3} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></label>
          {r.operator !== "exists" && <label>{T.editValue} ({r.unit ?? TEXT.unknown})<input type="number" step="any" required value={draft.value ?? ""} onChange={(e) => setDraft({ ...draft, value: e.target.value === "" ? null : Number(e.target.value) })} /></label>}
          <label className="check full"><input type="checkbox" checked={draft.mandatory} onChange={(e) => setDraft({ ...draft, mandatory: e.target.checked })} />{T.editMandatory}</label>
          <div className="toolbar full"><button className="primary" disabled={busy}>{T.save}</button><button type="button" onClick={() => setDraft(null)}>{TEXT.cancel}</button></div>
        </form>
      ) : (
        <div className="line">
          <div className="toolbar">
            {row.review ? <button disabled={busy} onClick={() => review("none")}>{T.undo}</button> : (
              <><button className={r.needs_review ? "primary" : "outline"} disabled={busy} onClick={() => review("confirmed")}><Icon name="ok" />{T.confirm}</button>
                <button disabled={busy} onClick={() => review("rejected")}><Icon name="bad" />{T.reject}</button></>
            )}
            <button disabled={busy} onClick={() => setDraft({ text: r.text, value: r.value, mandatory: r.mandatory })}>{T.edit}</button>
          </div>
          <span className={row.review === "confirmed" ? "tone ok" : row.review === "rejected" ? "tone bad" : "muted"}>{row.review ? T.reviewed[row.review] : T.unreviewed}</span>
        </div>
      )}
      {r.file_id && r.page && r.quote && (
        <details><summary>{C.context}</summary><PageText fileId={r.file_id} page={r.page} quote={r.quote} />
          <button onClick={() => setPdf(true)}><Icon name="document" />{T.openPdf(r.page)}</button></details>
      )}
      <details><summary>{C.verdict}</summary><Verdict row={row} deadline={o.tender.deadline} />
        <button className="link" onClick={openAssist}>{T.askWhy}</button></details>
      {pdf && r.file_id && <PdfDialog fileId={r.file_id} name={r.document} page={r.page} onClose={() => setPdf(false)} />}
    </div>
  );
}

export default function Confirm({ o, requirementId }: { o: Opportunity; requirementId?: string }) {
  const { busy, run } = useWorkspace();
  const id = o.tender.id;
  const waiting = waitingOf(o);
  const [picked, setPicked] = useState(requirementId ?? waiting[0]?.requirement.id);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (requirementId) setPicked(requirementId); }, [requirementId]);
  const act = async (action: () => Promise<unknown>, done: string) => { const e = await run(action, done); setError(e); return e === null; };
  // Yêu cầu chờ xác nhận nằm trên cùng, giữ thứ tự theo trang trong HSMT.
  const rows = [...o.rows].sort((a, b) => Number(b.requirement.needs_review) - Number(a.requirement.needs_review));
  const selected = rows.find((r) => r.requirement.id === picked) ?? rows[0];
  const confirmable = waiting.filter((r) => r.requirement.quote_verified).length;
  const forward = () => { const left = waiting.filter((r) => r.requirement.id !== selected.requirement.id); if (left.length) setPicked(left[0].requirement.id); };

  if (o.rows.length === 0) return (
    <><StepHead step="confirm" /><section className="panel state small"><Icon name="document" size={32} /><p>{C.empty}</p><a className="button primary" href={`#/new/${id}`}>{TEXT.steps.button.upload}</a></section></>
  );
  return (
    <>
      <StepHead step="confirm">
        {confirmable > 0 && <button className="outline" disabled={busy} onClick={() => act(() => api.confirmExtracted(id), T.confirmedAll)}><Icon name="ok" />{T.confirmAll(confirmable)}</button>}
      </StepHead>
      <ErrorNote message={error} />
      {waiting.length > 0 ? <p className="notice"><Icon name="warn" />{T.waiting(waiting.length)}</p>
        : <StepDone text={o.rows.every((r) => r.requirement.origin === "sample") ? C.sample : C.done} />}
      <section className="panel checker">
        <ul className="reqs" aria-label={C.list}>
          {rows.map((r) => {
            const q = r.requirement;
            const tone = q.needs_review ? "warn" : r.review === "rejected" ? "bad" : "ok";
            return (
              <li key={q.id}><button aria-pressed={r === selected} onClick={() => { location.replace(`#/confirm/${id}/${q.id}`); setPicked(q.id); }}>
                <span className={`tone ${tone}`}><Icon name={q.needs_review ? "wait" : tone} /></span>
                <span>{q.text}<span className="muted small">{q.needs_review ? C.waiting : r.review ? T.reviewed[r.review] : T.origin[q.origin]}, {T.page(q.page).toLowerCase()}</span></span>
              </button></li>
            );
          })}
        </ul>
        <Check key={selected.requirement.id} row={selected} o={o} act={act} busy={busy} onReviewed={forward} />
      </section>
    </>
  );
}
