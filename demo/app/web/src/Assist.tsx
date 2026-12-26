import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, type Author, type EmailDraft, type Remedy, type Rewrite, type RewriteStyle } from "./api";
import type { Opportunity } from "./decision";
import { useWorkspace } from "./store";
import { byDeadline, nextAction, nextStep, type StepKey } from "./steps";
import { TEXT } from "./text";
import { ErrorNote, hours, Icon, useLoad } from "./ui";
import { ReusePanel, reuseKey } from "./pages/Resources";

const T = TEXT.assist;
export type AssistStep = StepKey | "bid" | "general";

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

const By = ({ by, note }: { by: Author; note: string }) => by === "preset" ? null : <p className="by"><span className="who">{T.by[by]}</span><span className="muted small">{note}</span></p>;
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
          <By by={draft.by} note={draft.note} />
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
          <By by={draft.by} note={draft.note} />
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

/** Hội thoại nổi. Đang ở trong một gói thì hỏi về gói đó; ở trang chung thì trả lời từ kế hoạch hoặc từ gói được nhắc tên. */
function Chat({ o, prompts, requirementId, tools }: { o?: Opportunity; prompts: string[]; requirementId?: string; tools?: ReactNode }) {
  const { chats, addMessage, clearChat, opportunities, hours: cap } = useWorkspace();
  const copy = useCopy();
  const id = o?.tender.id ?? "general";
  const chat = chats[id] ?? [];
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<{ text: string; question: string } | null>(null);
  const last = useRef<HTMLDivElement>(null);
  const asked = useRef(false); // chỉ cuộn khi vừa hỏi, không cuộn lúc mở khung
  useEffect(() => { if (asked.current) last.current?.scrollIntoView({ block: "nearest" }); }, [chat.length, waiting]);

  /** Ba câu về cả danh mục, tính từ đúng dữ liệu các trang đang dùng. */
  async function overall(question: string): Promise<string | null> {
    const G = T.general;
    if (question === G.next) {
      const open = opportunities.filter((x) => nextStep(x)).sort(byDeadline).map((x) => `${x.tender.id}: ${nextAction(x, hours).text}`);
      const team = (await api.next()).map((n) => `${n.title} (${TEXT.list(n.tender_ids)}): ${n.detail}`);
      return [...open, ...team].slice(0, 4).join("\n") || T.noNext;
    }
    if (question === G.fit) {
      const { potential: p, main } = await api.overview(cap, "count");
      return p.selected.length ? T.fit(p.selected.length, p.selected.join(", "), hours(p.optimized_minutes), main.separate.selected.length) : T.noFit;
    }
    if (question === G.why) {
      const a = await api.analysis();
      const groups = a?.groups.filter((g) => !g.problem) ?? [];
      return a && groups.length ? T.whyShared(hours(a.totals.separate), hours(a.totals.possible), groups.map((g) => g.name).join(", ")) : T.noShared;
    }
    return null;
  }

  async function ask(question: string, retry = false) {
    if (!question.trim() || waiting) return;
    asked.current = true;
    if (!retry) addMessage(id, { from: "user", text: question.trim() });
    setText("");
    setError(null);
    setWaiting(true);
    try {
      const own = o ? null : await overall(question.trim());
      const about = o?.tender.id ?? mentioned(question, opportunities.map((x) => x.tender.id));
      if (own !== null) addMessage(id, { from: "bot", text: own });
      else if (!about) addMessage(id, { from: "bot", text: T.needId });
      else {
        const answer = await api.ask({ tender_id: about, question: question.trim(), requirement_id: requirementId });
        addMessage(id, { from: "bot", text: answer.lines.join("\n"), answer, tenderId: about });
      }
    } catch (e) {
      setError({ text: (e as Error).message, question });
    } finally {
      setWaiting(false);
    }
  }
  return (
    <>
      <div className="assist-body">
        {tools && <details className="tools" open><summary>{T.tools}</summary><div className="stack tight">{tools}</div></details>}
        <div className="msg bot"><div><p>{o ? T.hello(o.tender.id) : T.helloAll}</p></div></div>
        {chat.length > 0 && (
          <div className="log" role="log" aria-label={T.log}>{chat.map((m, i) => (
            <div key={i} ref={i === chat.length - 1 ? last : undefined} className={`msg ${m.from}`}>
              <div><span className="sr">{m.from === "user" ? T.you : T.bot}: </span>
                {m.answer && m.answer.by !== "preset" && <span className="who" title={m.answer.note}>{T.chatBy[m.answer.by]}</span>}
                {m.text.split("\n").map((line, n) => <p key={n}>{line}</p>)}
                {m.answer && m.answer.sources.length > 0 && (
                  <div className="cites"><span className="muted small">{T.sources}</span>
                    {m.answer.sources.map((s) => <a key={s.kind + s.id} href={s.kind === "requirement" ? `#/confirm/${m.tenderId ?? id}/${s.id}` : `#/company/${s.id}`}><Icon name={s.kind === "requirement" ? "document" : "vault"} size={14} />{s.label}</a>)}</div>
                )}
                {m.from === "bot" && <button className="link small" onClick={() => copy(m.text)}>{T.copy}</button>}
              </div>
            </div>
          ))}</div>
        )}
        {waiting && <p className="muted by"><span className="spinner" />{T.thinking}</p>}
        {error && <div className="line"><ErrorNote message={error.text} /><button onClick={() => ask(error.question, true)}>{TEXT.retry}</button></div>}
      </div>
      <div className="assist-foot">
        <div className="prompts">{prompts.map((p) => <button key={p} disabled={waiting} onClick={() => ask(p)}>{p}</button>)}{chat.length > 0 && <button className="link" onClick={() => clearChat(id)}>{T.clear}</button>}</div>
        <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <textarea rows={1} maxLength={1000} placeholder={o ? T.placeholder : T.placeholderAll} aria-label={T.chat} value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(text); } }} />
          <button className="primary" disabled={!text.trim() || waiting}>{T.send}</button>
        </form>
      </div>
    </>
  );
}

/** Khung trợ lý nổi ở góc phải, có ở mọi trang. Công cụ của bước đang làm nằm trên cùng. */
export default function Assist({ step, o, requirementId, onClose }: { step: AssistStep; o?: Opportunity; requirementId?: string; onClose: () => void }) {
  const { ai, reuse } = useWorkspace();
  const help: Partial<Record<AssistStep, ReactNode>> = {
    find: <FindHelp />, resources: <ReusePanel key={reuseKey(reuse)} />,
    ...(o ? { fix: <FixHelp o={o} />, bid: <BidHelp o={o} /> } : {}),
  };
  const drafts = step === "fix" || step === "bid" || step === "resources";
  const requirement = o?.rows.find((r) => r.requirement.id === requirementId)?.requirement;
  const own = step === "find" || step === "general" ? undefined : o;
  const prompts = own && step !== "general" ? [...(requirement ? [T.why(codeOf(requirement.id))] : []), ...T.prompts[step]] : Object.values(T.general);
  return (
    <aside id="assist" className="assist glass no-print" aria-label={T.head} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <div className="assist-head"><div><h2>{T.head}</h2><p>{own ? TEXT.tender(own.tender.id) : T.headNote}</p></div><button className="link" aria-label={T.close} title={T.close} onClick={onClose}><Icon name="close" /></button></div>
      <Chat o={own} requirementId={requirementId} prompts={prompts} tools={help[step] && <>{drafts && <p className="muted small">{T.propose} {ai.connected && T.connected(ai.model!)}</p>}{help[step]}</>} />
    </aside>
  );
}
