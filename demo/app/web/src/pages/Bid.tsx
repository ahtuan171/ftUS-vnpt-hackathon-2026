import { useEffect, useState } from "react";
import { api, type Bid as BidData, type BidStatus, type OutcomeKey, type Quote, type Stage } from "../api";
import { viewOf, type Opportunity } from "../decision";
import { useWorkspace } from "../store";
import { SpaceHead } from "../Hub";
import { TEXT } from "../text";
import { Tid, Badge, clock, dmy, ErrorNote, Icon, QualificationBadge, threshold, useLoad, ViewBadge, type Tone } from "../ui";
import { Table } from "./Portfolio";
import { tenderHref } from "../steps";

const T = TEXT.bid;
type Tab = keyof typeof T.tabs;
type Act = (action: () => Promise<unknown>, done?: string) => Promise<string | null>;
const TONE: Record<BidStatus, Tone> = { NONE: "wait", IN_PREPARATION: "warn", READY_FOR_REVIEW: "warn", READY_FOR_SUBMISSION: "ok", STALE: "bad", SUBMITTED: "ok" };
const STAGE: Record<Stage, Tone> = { MISSING: "bad", EVIDENCE: "warn", PREPARED: "warn", VERIFIED: "ok" };
const FINDING: Record<BidData["findings"][number]["status"], Tone> = { PASS: "ok", FAIL: "bad", NOT_CHECKED: "wait" };

function Section({ s, locked, act, id }: { s: BidData["sections"][number]; locked: boolean; act: Act; id: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <section className="panel pad stack tight">
      <div className="line"><h2>{s.title}</h2><span className="toolbar">{s.text.includes("[CẦN BỔ SUNG") && <Badge tone="warn">{T.gap}</Badge>}{s.edited && <span className="muted small">{T.edited}</span>}
        {!locked && text === null && <button onClick={() => setText(s.text)}>{T.edit}</button>}</span></div>
      {text === null ? <p className="prose">{s.text}</p> : (
        <><textarea rows={8} aria-label={s.title} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="toolbar"><button className="primary" disabled={!text.trim()} onClick={() => act(() => api.editSection(id, s.key, text)).then((e) => { if (!e) setText(null); })}>{T.save}</button><button onClick={() => setText(null)}>{TEXT.cancel}</button></div></>
      )}
    </section>
  );
}

/** Hiện 7.771.000.000 ngay khi gõ. Phần bên phải con trỏ không đổi nên đặt lại con trỏ theo khoảng cách tới cuối. */
function MoneyInput({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (n: number) => void }) {
  return <input inputMode="numeric" maxLength={20} aria-label={label} disabled={disabled} value={value.toLocaleString("vi-VN")} onChange={(e) => {
    const el = e.target;
    const fromEnd = el.value.length - (el.selectionStart ?? el.value.length);
    onChange(Number(el.value.replace(/\D/g, "")));
    requestAnimationFrame(() => { const at = Math.max(0, el.value.length - fromEnd); el.setSelectionRange(at, at); });
  }} />;
}

function QuoteTab({ id, bid, locked, act }: { id: string; bid: BidData; locked: boolean; act: Act }) {
  const [q, setQ] = useState<Quote | null>(bid.quote);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setQ(bid.quote), [bid.quote]);
  const fill = (broken: boolean) => api.sampleQuote(id, broken).then((x) => { setQ(x); setError(null); }, (e: Error) => setError(e.message));
  const number = (label: string, value: number, set: (n: number) => void) => <input type="number" min={0} aria-label={label} value={value} disabled={locked} onChange={(e) => set(Number(e.target.value))} />;
  const money = (label: string, value: number, set: (n: number) => void) => <MoneyInput label={label} value={value} disabled={locked} onChange={set} />;
  return (
    <section className="panel pad stack tight">
      <ErrorNote message={error} />
      <p className="muted">{T.quoteNote}</p>
      {!locked && <div className="toolbar"><button className="outline" onClick={() => fill(false)}>{T.sample}</button><button onClick={() => fill(true)}>{T.broken}</button></div>}
      {!q ? <p>{T.noQuote}</p> : (
        <>
          <Table head={[T.item, T.quantity, T.price, T.total]}>{q.items.map((i, n) => {
            const set = (patch: Partial<typeof i>) => setQ({ ...q, items: q.items.map((x, k) => (k === n ? { ...x, ...patch } : x)) });
            return <tr key={i.name}><td>{i.name}</td><td>{number(`${T.quantity} ${i.name}`, i.quantity, (v) => set({ quantity: v }))}</td><td>{money(`${T.price} ${i.name}`, i.unit_price, (v) => set({ unit_price: v }))}</td><td>{money(`${T.total} ${i.name}`, i.total, (v) => set({ total: v }))}</td></tr>;
          })}</Table>
          <div className="form">{([["tax_percent", T.tax], ["grand_total", T.grand], ["warranty_months", T.warranty], ["validity_days", T.validity]] as const).map(([k, label]) => <label key={k}>{label}{(k === "grand_total" ? money : number)(label, q[k], (v) => setQ({ ...q, [k]: v }))}</label>)}</div>
          {!locked && <button className="primary" onClick={() => act(() => api.saveQuote(id, q)).then((e) => { if (!e) document.querySelector("#final")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); })}>{T.save}</button>}
        </>
      )}
    </section>
  );
}

/** Có minh chứng, đã làm và đã kiểm tra là ba mức khác nhau. */
function Checklist({ id, bid, locked, act }: { id: string; bid: BidData; locked: boolean; act: Act }) {
  const { who } = useWorkspace();
  return (
    <section className="panel">
      <div className="pad line"><p>{T.checklistNote(bid.checklist.filter((c) => c.done).length, bid.checklist.length)}</p></div>
      <Table head={[TEXT.requirement, T.trail, T.ready, TEXT.analysis.cols.action]}>{bid.checklist.map((c) => (
        <tr key={c.requirement_id}><td className="wide"><a className="text-link" href={`#/confirm/${id}/${c.requirement_id}`}>{c.text}</a><span className="muted small block">{TEXT.analysis.page(c.page)}, {(c.mandatory ? TEXT.analysis.mandatory : TEXT.analysis.optional).toLowerCase()}</span></td>
          <td>{c.document && <span className="block">{c.document}</span>}{c.work && <>{c.work.tender_ids.length > 1 ? <a className="text-link" href={`#/portfolio/work/${id}`}>{c.work.name}</a> : c.work.name}
            {c.work.tender_ids.length > 1 && <span className="muted small block">{T.sharedWith(c.work.tender_ids.join(", "))}</span>}
            {c.output && <span className="muted small block">{T.output(c.output.id, c.output.version)}{c.output.stale && `, ${T.stale}`}</span>}{c.checked_by && <span className="muted small block">{T.manualBy(c.checked_by)}</span>}</>}</td>
          <td>{c.stage ? <Badge tone={STAGE[c.stage]}>{T.stage[c.stage]}</Badge> : <Badge tone={c.done ? "ok" : "warn"}>{c.done ? T.done : T.notDone}</Badge>}</td>
          <td>{c.manual && !locked ? <button onClick={() => act(() => api.checkItem(id, c.requirement_id, who))}>{T.manual}</button> : c.action}<span className="muted small block">{c.owner && `${c.owner}, `}{T.before(dmy(c.due))}</span></td></tr>
      ))}</Table></section>
  );
}

function OutcomeForm({ id, bid, act }: { id: string; bid: BidData; act: Act }) {
  const [outcome, setOutcome] = useState<OutcomeKey | "">(bid.outcome ?? "");
  const [lesson, setLesson] = useState(bid.lesson);
  return (
    <form className="stack tight" onSubmit={(e) => { e.preventDefault(); if (outcome) act(() => api.setOutcome(id, outcome, lesson)); }}>
      <label className="role">{T.outcomeLabel}<select value={outcome} onChange={(e) => setOutcome(e.target.value as OutcomeKey | "")}><option value="">{TEXT.unknown}</option>{Object.entries(T.outcome).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label className="field">{T.lesson}<textarea rows={3} maxLength={2000} placeholder={T.lessonHint} value={lesson} onChange={(e) => setLesson(e.target.value)} /></label>
      <div className="toolbar"><button className="outline" disabled={!outcome}>{T.saveOutcome}</button></div>
    </form>
  );
}

function Lessons({ id }: { id: string }) {
  const list = (useLoad(api.lessons, [id]).data ?? []).filter((l) => l.tender_id !== id);
  return list.length > 0 && (
    <details className="panel"><summary>{T.lessons(list.length)}</summary><ul className="feed">{list.map((l) => <li key={l.tender_id}><div><Tid id={l.tender_id} /> {l.name}<p>{l.lesson}</p></div><span className="muted small">{T.outcome[l.outcome]}</span></li>)}</ul></details>
  );
}

/** Luôn nằm cuối trang: còn gì chặn, duyệt, tải file và ghi nhận đã nộp. */
function FinalCheck({ id, bid, act }: { id: string; bid: BidData; act: Act }) {
  const { who } = useWorkspace();
  const [receipt, setReceipt] = useState("");
  const bad = bid.findings.filter((f) => f.blocking && f.status !== "PASS");
  const finding = (f: BidData["findings"][number]) => (
    <li key={f.code}><div><b>{f.name}</b><p className={f.status === "PASS" ? "muted" : ""}>{f.detail}</p>{f.source && <p className="muted small">{f.source}</p>}</div>
          <span className="toolbar">{f.status !== "PASS" && <span className="muted small">{f.blocking ? T.blocking : T.warning}</span>}<Badge tone={f.status === "FAIL" && !f.blocking ? "warn" : FINDING[f.status]}>{T.finding[f.status]}</Badge></span></li>
  );
  return (
      <section className="panel" id="final"><div className="panel-title"><h2>{T.final}</h2></div>
        {bad.length > 0 && <ul className="feed">{bad.map(finding)}</ul>}
        <details className="sub"><summary>{T.findings(bid.findings.filter((f) => f.status === "PASS").length, bid.findings.length)}</summary><ul className="feed">{bid.findings.filter((f) => !bad.includes(f)).map(finding)}</ul></details>
      <div className="pad stack tight">
        {bid.submission ? <p className="tone ok wrap"><Icon name="ok" />{T.submitted(bid.submission.receipt, clock(bid.submission.at))}</p>
          : <p className={`notice ${bad.length ? "" : "done"}`}><Icon name={bad.length ? "warn" : "ok"} />{bad.length ? T.blocked(bad.length) : T.clear}</p>}
        {bid.final && <p>{T.approved(bid.final.approver, bid.final.revision, clock(bid.final.at))}</p>}
        {!bid.submission && bid.status !== "READY_FOR_SUBMISSION" && <div className="toolbar"><button className="primary" disabled={bad.length > 0} onClick={() => act(() => api.approveBid(id, who), T.approveDone)}><Icon name="verified" />{T.approve}</button></div>}
        <div className="toolbar"><a className="button" href={api.bidFileUrl(id, "docx")}><Icon name="download" />{T.docx}</a><a className="button" href={api.bidFileUrl(id, "xlsx")}><Icon name="download" />{T.xlsx}</a></div>
        {bid.status === "READY_FOR_SUBMISSION" && (
          <form className="toolbar" onSubmit={(e) => { e.preventDefault(); act(() => api.recordSubmission(id, who, receipt)); }}>
            <label className="field">{T.receipt}<input required minLength={2} maxLength={200} value={receipt} onChange={(e) => setReceipt(e.target.value)} /></label><button className="outline">{T.record}</button><p className="muted small">{T.recordNote}</p></form>
        )}
        {bid.submission && <OutcomeForm id={id} bid={bid} act={act} />}
      </div></section>
  );
}

/** Kết quả đã duyệt ở gói cũ, đã được luật kiểm tra lại với yêu cầu của gói này. */
function Suggestions({ id, act }: { id: string; act: Act }) {
  const { opportunities, who } = useWorkspace();
  const list = useLoad(() => api.suggestions(id), [id, opportunities]).data ?? [];
  if (list.length === 0) return null;
  return (
    <details className="panel" open><summary>{T.reuse(list.length)}</summary>
      <ul className="feed">{list.map((s) => {
        const usable = s.use.status === "READY" || s.use.status === "PASS";
        return (
          <li key={s.id}><div><b>{s.name}</b> <span className="muted small">{T.from(TEXT.list(s.tender_ids), s.version)}</span>
            <ul className="reasons">{s.use.checks.map((c) => <li key={c.requirement_id}><span className={`tone ${c.ok ? "ok" : "bad"}`}><Icon name={c.ok ? "ok" : "bad"} /></span>{c.text}: {c.reason}</li>)}</ul>{s.rejected && <p className="muted small">{s.rejected}</p>}</div>
            {s.use.status === "PASS" ? <Badge tone="ok">{T.accepted}</Badge> : !usable && s.use.status !== "STALE" ? <Badge tone="bad">{T.cannot}</Badge>
              : <span className="toolbar"><button className="outline" onClick={() => act(() => api.reuseOutput(id, s.id, true, who), T.reused)}>{T.accept}</button>
                {!s.rejected && <button onClick={() => act(() => api.reuseOutput(id, s.id, false, who, T.rejectReason))}>{T.reject}</button>}</span>}</li>
        );
      })}</ul></details>
  );
}

function BidView({ id, tab }: { id: string; tab: Tab }) {
  const { opportunities, run, busy } = useWorkspace();
  const o = opportunities.find((x) => x.tender.id === id)!;
  const { data: bid, error: failed, reload } = useLoad(() => api.bid(id), [id, o]);
  const [error, setError] = useState<string | null>(null);
  const act: Act = (action, done = TEXT.done) => run(action, done).then((e) => { setError(e); reload(); return e; });
  if (failed) return <ErrorNote message={failed} />;
  if (!bid) return <p className="muted">{TEXT.loading}</p>;
  const locked = bid.submission !== null;
  const stale = bid.findings.some((f) => f.code === "FRESH" && f.status !== "PASS");
  return (
    <>
      <section className="panel pad line"><div><h2><a className="quiet" href={tenderHref(id)}>{o.tender.name}</a></h2>
        <p className="meta"><Badge tone={TONE[bid.status]}>{T.status[bid.status]}</Badge>{bid.revision > 0 && <span>{T.revision(bid.revision)}</span>}<QualificationBadge value={o.qualification} /><span className="muted">{TEXT.deadline} {dmy(o.tender.deadline)}</span></p></div>
        {!locked && o.rows.length > 0 && <button className={bid.status === "NONE" || stale ? "primary" : ""} disabled={busy} onClick={() => act(() => api.generateBid(id), T.generated)}>{bid.status === "NONE" ? T.generate : T.again}</button>}</section>
      <ErrorNote message={error} />
      {o.rows.length === 0 ? <section className="panel state small"><p>{T.noRequirements}</p><a className="button primary" href={`#/new/${id}`}>{TEXT.steps.button.upload}</a></section> : (
        <>
          {!locked && <Suggestions id={id} act={act} />}
          {!locked && <Lessons id={id} />}
          {bid.status === "NONE" ? <section className="panel pad"><p>{T.none}</p></section> : (
            <>
              <div className="segments soft" role="group" aria-label={T.title}>{(Object.keys(T.tabs) as Tab[]).map((k) => <a key={k} href={`#/bid/${id}/${k}`} aria-current={k === tab ? "true" : undefined}>{T.tabs[k]}</a>)}</div>
              {tab === "checklist" && <><Checklist id={id} bid={bid} locked={locked} act={act} />
              <details className="panel"><summary>{T.matrix}</summary><Table head={[TEXT.analysis.chain.source, TEXT.requirement, TEXT.analysis.compare.have, TEXT.analysis.cols.evidence, TEXT.analysis.cols.result]}>{(bid.submission ? o.rows : bid.matrix).map((r) => (
                <tr key={r.requirement.id}><td className="nowrap">{TEXT.analysis.page(r.requirement.page)}</td><td>{r.requirement.text}<span className="muted small block">{threshold(r.requirement)}</span></td><td>{r.evidence?.value != null ? `${r.evidence.value} ${r.evidence.unit}` : "–"}</td>
                  <td>{r.evidence ? <>{r.evidence.name}<span className="muted small block">{r.evidence.source}, {TEXT.work.version(r.evidence.version)}</span></> : "–"}</td><td><ViewBadge view={viewOf(r)} /></td></tr>
              ))}</Table></details></>}
              {tab === "draft" && <><p className="muted">{T.draftNote}</p>{bid.sections.map((s) => <Section key={s.key} s={s} id={id} locked={locked} act={act} />)}</>}
              {tab === "quote" && <QuoteTab id={id} bid={bid} locked={locked} act={act} />}
              <FinalCheck id={id} bid={bid} act={act} />
            </>
          )}
        </>
      )}
    </>
  );
}

/** Gói đang xem ở trang này; không có mã thì lấy gói đầu tiên. */
export const bidTender = (list: Opportunity[], id?: string) => list.find((o) => o.tender.id === id)
  ?? [...list].sort((a, b) => a.tender.id.localeCompare(b.tender.id, undefined, { numeric: true }))[0];

/** Kéo khay ngang tới gói đang chọn, không cuộn cả trang. */
const showTab = (el: HTMLElement | null) => {
  const tray = el?.parentElement;
  if (el && tray) tray.scrollLeft = el.offsetLeft - tray.offsetLeft - (tray.clientWidth - el.offsetWidth) / 2;
};

export default function Bid({ id, tab }: { id?: string; tab?: string }) {
  const { opportunities } = useWorkspace();
  const list = [...opportunities].sort((a, b) => a.tender.id.localeCompare(b.tender.id, undefined, { numeric: true }));
  const chosen = bidTender(list, id);
  return (
    <>
      <SpaceHead step="bid" />
      <div className="page-head bid-pick"><div><h1>{T.title}</h1><p className="muted">{T.sub}</p></div></div>
      <nav className="segments tabs tender-tabs" aria-label={T.choose}>{list.map((o) => <a key={o.tender.id} href={`#/bid/${o.tender.id}`} title={o.tender.name} ref={o === chosen ? showTab : undefined} aria-current={o === chosen ? "page" : undefined}>{o.tender.id} · {TEXT.shortName[o.tender.name] ?? o.tender.name}</a>)}</nav>
      <BidView key={chosen.tender.id} id={chosen.tender.id} tab={(tab === "check" ? "quote" : tab && tab in T.tabs ? tab : "checklist") as Tab} />
    </>
  );
}
