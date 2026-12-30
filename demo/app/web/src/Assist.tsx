import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type EmailDraft, type Remedy, type Rewrite, type RewriteStyle } from "./api";
import type { Opportunity } from "./decision";
import { InsightList, InsightRows, Origin, SourceButton } from "./InsightCard";
import { companyInsights, documentOf, findRow, GROUP, GROUPS, matchInsights, nextFor, quoteOf, tenderInsights, workInsights, type Group, type Insight, type Source } from "./insights";
import { useWorkspace, type Message } from "./store";
import { byDeadline, nextAction, nextStep, tenderHref, type StepKey } from "./steps";
import { TEXT } from "./text";
import { ErrorNote, hours, Icon, Tid, useLoad, type IconName } from "./ui";
import { ReusePanel, reuseKey } from "./pages/Resources";

const T = TEXT.assist;
export type AssistStep = StepKey | "bid" | "general";
/** Copilot đang đứng ở đâu: quyết định phát hiện nào hiện trước và gợi ý câu hỏi nào. */
export type Scope = "home" | "opps" | "discover" | "company" | "work" | "tender" | "bid";
export interface AssistContext { scope: Scope; page: string; step: AssistStep; o?: Opportunity; requirementId?: string }

const codeOf = (id: string) => id.split("-").at(-1)!;

function useCopy() {
  const { notify } = useWorkspace();
  return (text: string) => navigator.clipboard?.writeText(text).then(() => notify(T.copied), () => notify(T.copyFailed)) ?? notify(T.copyFailed);
}

/** Gọi trợ lý và giữ bản đề xuất. Không đi qua `run` vì chưa có gì trong gói thay đổi. */
function useDraft<R>() {
  const [draft, setDraft] = useState<R | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0); // câu trả lời của lần bấm cũ hoặc mục cũ thì bỏ
  const clear = () => { turn.current++; setDraft(null); setError(null); setWorking(false); };
  const make = async (action: () => Promise<R>) => {
    clear();
    const mine = turn.current;
    setWorking(true);
    try {
      const result = await action();
      if (mine === turn.current) setDraft(result);
    } catch (e) {
      if (mine === turn.current) setError((e as Error).message);
    } finally {
      if (mine === turn.current) setWorking(false);
    }
  };
  return { draft, setDraft, working, error, make, clear };
}

const Working = () => <p className="muted by"><span className="spinner" />{T.working}</p>;

/** Bước 1: vì sao các tin đứng đầu đáng xem. */
function FindHelp() {
  const { data, error } = useLoad(api.discovery, []);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <p className="muted">{TEXT.loading}</p>;
  const high = data.items.filter((n) => n.level === "high");
  const top = (high.length ? high : data.items.filter((n) => n.level === "medium")).slice(0, 3); // không có tin khớp đủ thì nêu tin gần nhất và điểm vướng
  return (
    <>
      <p className="muted small">{T.findNote}</p>
      {high.length === 0 && <p>{top.length ? T.findNear : T.findNone}</p>}
      {top.length > 0 && (
        <ul className="picks">{top.map((n) => (
          <li key={`${n.source}:${n.source_id}`}><b>{n.title}</b>
            <ul className="reasons">{n.reasons.map((r) => <li key={r.text}><span className={`tone ${r.ok ? "ok" : "warn"}`}><Icon name={r.ok ? "ok" : "warn"} size={16} /></span>{r.text}</li>)}</ul></li>
        ))}</ul>
      )}
    </>
  );
}

/** Bước 4: soạn email cho cách bù cần nhờ bên ngoài. */
function FixHelp({ o }: { o: Opportunity }) {
  const copy = useCopy();
  const { draft, setDraft, working, error, make, clear } = useDraft<EmailDraft>();
  const options = o.remedies.flatMap((i) => i.options).filter((r: Remedy) => (r.kind === "RENEW" || r.kind === "REQUEST_DOCUMENT") && r.status !== "REJECTED");
  const [picked, setPicked] = useState("");
  const chosen = options.find((r) => r.id === picked) ?? options[0];
  if (!chosen) return <p className="muted">{T.emailNone}</p>;
  return (
    <div className="proposal">
      <label className="field">{T.emailFor}<select value={chosen.id} onChange={(e) => { setPicked(e.target.value); clear(); }}>{options.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
      <button className="primary" disabled={working} onClick={() => make(() => api.draftEmail(chosen.id))}><Icon name="spark" />{T.email}</button>
      <ErrorNote message={error} />
      {working && <Working />}
      {draft && (
        <>
          <p className="by"><Origin by={draft.by} />{draft.note && <span className="muted small">{draft.note}</span>}</p>
          <label className="field">{T.subject}<input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></label>
          <label className="field">{T.body}<textarea rows={11} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></label>
          <button className="outline" onClick={() => copy(`${draft.subject}\n\n${draft.body}`)}>{T.copyEmail}</button>
          <p className="muted small">{T.emailNote}</p>
        </>
      )}
    </div>
  );
}

/** Trang hồ sơ: viết lại một mục, so bản cũ với bản mới rồi mới thay. */
function BidHelp({ o }: { o: Opportunity }) {
  const { run, busy } = useWorkspace();
  const id = o.tender.id;
  const { data: bid, error: failed } = useLoad(() => api.bid(id), [id, o]);
  const { draft, setDraft, working, error, make, clear } = useDraft<Rewrite>();
  const [key, setKey] = useState("capacity");
  const [saveError, setSaveError] = useState<string | null>(null);
  if (failed) return <ErrorNote message={failed} />;
  if (!bid) return <p className="muted">{TEXT.loading}</p>;
  if (bid.status === "NONE") return <p className="muted">{T.noBid}</p>;
  if (bid.submission) return <p className="muted">{T.locked}</p>;
  const section = bid.sections.find((s) => s.key === key) ?? bid.sections[0];
  const stale = draft !== null && draft.current !== section.text;
  const use = (text: string) => run(() => api.editSection(id, section.key, text), T.used).then((e) => { setSaveError(e); if (!e) clear(); });
  return (
    <div className="proposal">
      <label className="field">{T.section}<select value={section.key} onChange={(e) => { setKey(e.target.value); setSaveError(null); clear(); }}>{bid.sections.map((s) => <option key={s.key} value={s.key}>{s.title}</option>)}</select></label>
      <div className="toolbar">{(Object.keys(T.style) as RewriteStyle[]).map((s) => (
        <button key={s} className="outline" disabled={working} onClick={() => make(() => api.rewriteSection(id, section.key, s))}><Icon name="spark" />{T.style[s]}</button>
      ))}</div>
      <ErrorNote message={saveError ?? error} />
      {working && <Working />}
      {draft && (stale ? <p className="notice">{T.changed}</p> : (
        <>
          <p className="by"><Origin by={draft.by} />{draft.note && <span className="muted small">{draft.note}</span>}</p>
          {draft.text === null ? <p>{T.noDraft}</p> : (
            <>
              <div><b className="small">{T.before}</b><p className="before prose">{draft.current}</p></div>
              <label className="field">{T.after}<textarea rows={9} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></label>
              <div className="toolbar"><button className="primary" disabled={busy || !draft.text.trim()} onClick={() => use(draft.text!)}>{T.use}</button><button onClick={clear}>{T.drop}</button></div>
            </>
          )}
        </>
      ))}
    </div>
  );
}

const mentioned = (text: string, ids: string[]) => ids.find((id) => new RegExp(`\\b${id}\\b`, "i").test(text));
const L = T.local;
const G = T.general;
const EMBEDDED: Scope[] = ["home", "company", "opps", "discover"]; // trang đã có thẻ phát hiện hoặc có công cụ riêng, khung này chỉ liệt kê ngắn
const PROMPTS: Partial<Record<Scope, string[]>> = { home: [L.risk, G.next, G.fit], opps: [L.match, L.risk, G.fit], discover: [L.match, G.fit], company: T.company, work: [G.next, G.why, L.risk] };

/** Phát hiện cho đúng trang đang mở. Trang việc cần thêm dữ liệu riêng nên tải khi mở. */
function useInsights({ scope, o }: AssistContext): Insight[] {
  const w = useWorkspace();
  const work = scope === "work";
  const loaded = useLoad(async () => (work ? { analysis: await api.analysis(), next: await api.next() } : null), [work, w.opportunities]).data;
  if (o) return tenderInsights(o, w);
  if (work) return loaded ? workInsights(loaded.analysis, loaded.next) : [];
  if (scope === "opps" || scope === "discover") return matchInsights(w);
  return companyInsights(w);
}

const ABILITY: Record<string, IconName> = {
  [L.risk]: "risk", [L.match]: "target", [G.next]: "flow", [G.fit]: "people", [G.why]: "layers",
  [T.company[0]]: "company", [T.company[1]]: "wait", [T.company[2]]: "search", [T.company[3]]: "sort",
};
/** Yêu cầu được nhắc trong câu hỏi, ví dụ "Vì sao R03" hoặc "T2-R03". */
const askedRow = (question: string, o?: Opportunity) => {
  const code = /\b([RX])\s*0?(\d{1,2})\b/i.exec(question);
  return code && o?.rows.find((r) => new RegExp(`-${code[1]}0?${Number(code[2])}$`, "i").test(r.requirement.id))?.requirement.id;
};

const BULLET = /^(?:-|\d+\.)\s+/;
/** Câu trả lời gồm ý chính, các ý con thành danh sách và nguồn mở được. */
function Lines({ text }: { text: string }) {
  const blocks: (string | string[])[] = [];
  for (const line of text.split("\n").filter((x) => x.trim())) {
    const last = blocks.at(-1);
    if (!BULLET.test(line)) blocks.push(line);
    else if (Array.isArray(last)) last.push(line);
    else blocks.push([line]);
  }
  const lead = blocks.length > 1;
  return <>{blocks.map((b, i) => Array.isArray(b)
    ? (/^\d/.test(b[0]) ? <ol key={i}>{b.map((x) => <li key={x}>{x.replace(BULLET, "")}</li>)}</ol> : <ul key={i}>{b.map((x) => <li key={x}>{x.replace(BULLET, "")}</li>)}</ul>)
    : <p key={i} className={lead && i === 0 ? "answer-lead" : undefined}>{b}</p>)}</>;
}

function Bubble({ m, onAsk, last }: { m: Message; onAsk: (q: string) => void; last: boolean }) {
  const { opportunities, company } = useWorkspace();
  const copy = useCopy();
  if (m.from === "user") return <div className="msg user"><div><span className="sr">{T.you}: </span><p>{m.text}</p>{m.about && <small>{m.about}</small>}</div></div>;
  const a = m.answer;
  const about = m.requirementId ? findRow(opportunities, m.requirementId) : null; // câu hỏi giải thích một yêu cầu: tách lập luận, nguồn, việc nên làm
  const sources = (a?.sources ?? []).flatMap((s): Source[] => {
    const hit = s.kind === "requirement" ? findRow(opportunities, s.id) : null, e = s.kind === "evidence" ? company.evidence.find((x) => x.id === s.id) : null;
    return hit ? [quoteOf(hit.row)] : e ? [documentOf(e, company.evidence)] : [];
  });
  return (
    <div className="msg bot"><div>
      <span className="sr">{T.bot}: </span>{m.by && <Origin by={m.by} note={a?.note} />}
      {about && <h4>{T.reasoning}</h4>}
      <Lines text={m.text} />
      {m.insights && m.insights.length > 0 && <InsightList compact items={m.insights} />}
      {sources.length > 0 && <><h4>{T.sources}</h4><div className="source-list">{sources.map((s) => <SourceButton key={s.ref.id} s={s} />)}</div></>}
      {about && <><h4>{T.action}</h4><p>{nextFor(about.o, about.row)}</p>{about.row.status !== "MET" && <a className="text-link" href={tenderHref(about.o.tender.id)}>{T.openTender}<Icon name="arrow" size={15} /></a>}</>}
      {last && a && a.followups.length > 0 && <div className="prompts">{a.followups.slice(0, 2).map((f) => <button key={f} onClick={() => onAsk(f)}>{f}</button>)}</div>}
      <button className="link small" onClick={() => copy(m.text)}>{T.copy}</button>
    </div></div>
  );
}

/** Copilot theo ngữ cảnh, đứng cạnh trang làm việc. Hội thoại nằm trong store nên còn nguyên khi chuyển trang. */
export default function Assist({ context, pending, onTaken, onClose }: { context: AssistContext; pending: string | null; onTaken: () => void; onClose: () => void }) {
  const w = useWorkspace();
  const { ai, reuse, chat, addMessage, clearChat, opportunities, hours: cap } = w;
  const { scope, page, step, o, requirementId } = context;
  const insights = useInsights(context);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<{ text: string; question: string } | null>(null);
  const [showFound, setShowFound] = useState(chat.length === 0);
  const [filter, setFilter] = useState<Group | null>(null);
  const place = `${scope}-${o?.tender.id}`;
  useEffect(() => setFilter(null), [place]);
  const body = useRef<HTMLDivElement>(null);
  const asked = useRef(false); // chỉ cuộn khi vừa hỏi, không cuộn lúc mở khung
  // Cuộn tới câu vừa hỏi, để đọc câu trả lời từ đầu.
  useEffect(() => {
    const box = body.current, question = [...(box?.querySelectorAll<HTMLElement>(".msg.user") ?? [])].at(-1);
    if (asked.current && box && question) box.scrollTop += question.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
  }, [chat.length, waiting, error]);

  /** Câu về cả danh mục: tính từ đúng dữ liệu các trang đang dùng, không gọi mô hình. */
  async function overall(question: string): Promise<Pick<Message, "text" | "insights"> | null> {
    if (question === L.risk) { const top = (o ? tenderInsights(o, w) : companyInsights(w)).filter((i) => i.severity === "high"); return { text: T.riskLead(top.length), insights: top }; }
    if (question === L.match) return { text: T.matchLead, insights: matchInsights(w).reverse() };
    if (question === G.next) {
      const open = opportunities.filter((x) => nextStep(x)).sort(byDeadline).map((x) => `${x.tender.id}: ${nextAction(x, hours).text}`);
      const team = (await api.next()).map((n) => `${n.title} (${TEXT.list(n.tender_ids)}): ${n.detail}`);
      const all = [...open, ...team].slice(0, 4);
      return { text: all.map((x, i) => `${i + 1}. ${x}`).join("\n") || T.noNext };
    }
    if (question === G.fit) {
      const { potential: p, main } = await api.overview(cap, "count");
      return { text: p.selected.length ? T.fit(p.selected.length, p.selected.join(", "), hours(p.optimized_minutes), main.separate.selected.length) : T.noFit };
    }
    if (question === G.why) {
      const a = await api.analysis();
      const groups = a?.groups.filter((g) => !g.problem) ?? [];
      return { text: a && groups.length ? T.whyShared(hours(a.totals.separate), hours(a.totals.possible), groups.map((g) => g.name).join(", ")) : T.noShared };
    }
    return null;
  }

  async function ask(raw: string, retry = false) {
    const question = raw.trim();
    if (!question || waiting) return;
    asked.current = true;
    if (!retry) addMessage({ from: "user", text: question, about: o ? TEXT.tender(o.tender.id) : page });
    setText("");
    setError(null);
    setShowFound(false);
    setWaiting(true);
    try {
      const own = await overall(question);
      // Câu nhắc tên một gói thì hỏi về gói đó, kể cả khi đang mở gói khác.
      const about = mentioned(question, opportunities.map((x) => x.tender.id)) ?? o?.tender.id;
      if (own) addMessage({ from: "bot", by: "rules", ...own });
      else if (!about && scope !== "company" && !T.company.includes(question)) addMessage({ from: "bot", text: T.needId });
      else {
        const target = askedRow(question, opportunities.find((x) => x.tender.id === about));
        const answer = about ? await api.ask({ tender_id: about, question, requirement_id: target ?? (about === o?.tender.id ? requirementId : undefined) }) : await api.askCompany(question);
        addMessage({ from: "bot", text: answer.lines.join("\n"), by: answer.by, answer, requirementId: target || undefined });
      }
    } catch (e) {
      setError({ text: (e as Error).message, question });
    } finally {
      setWaiting(false);
    }
  }
  useEffect(() => { if (pending && !waiting) { onTaken(); ask(pending); } }, [pending, waiting]);

  const help: Partial<Record<AssistStep, ReactNode>> = {
    find: <FindHelp />, resources: <ReusePanel key={reuseKey(reuse)} />,
    ...(o ? { fix: <FixHelp key={o.tender.id} o={o} />, bid: <BidHelp key={o.tender.id} o={o} /> } : {}),
  };
  const drafts = step === "fix" || step === "bid" || step === "resources";
  const requirement = o?.rows.find((r) => r.requirement.id === requirementId)?.requirement;
  const prompts = o && step !== "general" ? [...(requirement ? [T.why(codeOf(requirement.id))] : []), ...T.prompts[step]] : PROMPTS[scope] ?? PROMPTS.home!;
  const counts = GROUPS.map((g) => ({ g, n: insights.filter((i) => GROUP[i.kind] === g).length })).filter((x) => x.n > 0);
  const shown = filter ? insights.filter((i) => GROUP[i.kind] === filter) : insights;
  return (
    <aside id="assist" className="copilot no-print" aria-label={T.head} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } }}
      onClick={(e) => { if (matchMedia("(max-width: 1100px)").matches && (e.target as Element).closest("a[href^='#'], [data-source]")) onClose(); }}>
      <header className="copilot-head"><span className="ai-mark"><Icon name="spark" /></span>
        <div><h2>{T.head}</h2><p title={ai.connected ? T.connected(ai.model!) : T.offline}><i className={ai.connected ? "live on" : "live"} />{T.status(ai)}</p></div>
        <button className="square" aria-label={T.close} title={T.close} onClick={onClose}><Icon name="next" /></button></header>
      <div className="copilot-context"><span className="muted small">{T.context}</span><b>{o && <Tid id={o.tender.id} />}{page}</b><span className="muted small">{T.scope[scope]}</span></div>
      <div className="copilot-body" ref={body}>
        {counts.length > 0 && <section className="intel" aria-label={T.summary}><h3>{T.summary}<Origin by="rules" /></h3>
          <div className="intel-filters">{counts.map(({ g, n }) => <button key={g} className={g} aria-pressed={filter === g} onClick={() => { setFilter(filter === g ? null : g); setShowFound(true); }}><b>{n}</b>{TEXT.insight.group[g]}</button>)}</div></section>}
        <details className="found" open={showFound} onToggle={(e) => setShowFound(e.currentTarget.open)}><summary>{T.foundTitle}</summary>
          {insights.length === 0 ? <p className="muted small">{T.foundNone}</p> : shown.length === 0 ? <p className="muted small">{T.filterNone}</p>
            : EMBEDDED.includes(scope) && !filter ? <InsightRows items={shown} /> : <InsightList key={`${place}-${filter}`} compact items={shown} limit={2} />}</details>
        {help[step] && <details className="tools" open={chat.length === 0}><summary>{T.tools}</summary><div className="stack tight">{drafts && <p className="muted small">{T.propose} {ai.connected && T.connected(ai.model!)}</p>}{help[step]}</div></details>}
        {chat.length === 0 && <section className="abilities" aria-label={T.can}><h3>{T.can}</h3>
          <ul>{prompts.map((p) => <li key={p}><button disabled={waiting} onClick={() => ask(p)}><Icon name={ABILITY[p] ?? "chat"} size={17} /><span>{p}</span><Icon name="next" size={16} /></button></li>)}</ul></section>}
        {chat.length > 0 && <div className="log" role="log" aria-label={T.log}>{chat.map((m, i) => <Bubble key={i} m={m} onAsk={ask} last={i === chat.length - 1 && !waiting} />)}</div>}
        {waiting && <p className="thinking" role="status"><span className="spinner" />{T.thinking}</p>}
        {error && <div className="line"><ErrorNote message={error.text} /><button onClick={() => ask(error.question, true)}>{TEXT.retry}</button></div>}
      </div>
      <footer className="copilot-foot">
        {chat.length > 0 && <><div className="line"><span className="muted small">{T.ready}</span><button className="link small" onClick={() => { clearChat(); setError(null); setShowFound(true); }}>{T.clear}</button></div>
          <div className="prompts one-row">{prompts.map((p) => <button key={p} disabled={waiting} onClick={() => ask(p)}>{p}</button>)}</div></>}
        <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <textarea rows={1} maxLength={1000} placeholder={o ? T.placeholder : T.placeholderAll} aria-label={T.chat} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }} />
          <button className="ai-button" aria-label={T.send} title={T.send} disabled={!text.trim() || waiting}><Icon name="send" /></button>
        </form>
        {!ai.connected && <p className="muted small">{T.offline}</p>}
      </footer>
    </aside>
  );
}
