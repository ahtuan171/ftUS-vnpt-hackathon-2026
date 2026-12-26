import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useWorkspace, type Message } from "../store";
import { TEXT } from "../text";
import { ErrorNote, Icon, PageHead } from "../ui";

const T = TEXT.copilot;
const codeOf = (id: string) => id.split("-").at(-1)!;

export default function Copilot({ id, requirementId }: { id: string; requirementId?: string }) {
  const { tenders, opportunities, chats, addMessage, clearChat, notify } = useWorkspace();
  const chat = chats[id] ?? [];
  const requirement = opportunities.find((o) => o.tender.id === id)?.rows.find((r) => r.requirement.id === requirementId)?.requirement;
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<{ text: string; question: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (chat.length || waiting) end.current?.scrollIntoView({ block: "end" }); }, [chat.length, waiting]);

  async function ask(question: string, retry = false) {
    if (!question.trim() || waiting) return;
    if (!retry) addMessage(id, { from: "user", text: question.trim() });
    setDraft("");
    setError(null);
    setWaiting(true);
    try {
      const answer = await api.ask({ tender_id: id, question: question.trim(), requirement_id: requirementId });
      addMessage(id, { from: "bot", text: answer.lines.join("\n"), answer });
    } catch (e) {
      setError({ text: (e as Error).message, question });
    } finally {
      setWaiting(false);
      input.current?.focus();
    }
  }
  const copy = (m: Message) => navigator.clipboard?.writeText(m.text).then(() => notify(T.copied), () => notify(T.copyFailed)) ?? notify(T.copyFailed);
  const prompts = [...(requirement ? [T.why(codeOf(requirement.id))] : []), ...T.prompts];
  const followups = chat.at(-1)?.answer?.followups;

  return (
    <>
      <PageHead title={T.title} sub={T.sub}>
        <a className="button" href={`#/new/${id}`}><Icon name="upload" />{T.addFile}</a>
        <button disabled={!chat.length} onClick={() => clearChat(id)}>{T.clear}</button>
      </PageHead>
      <section className="panel chat">
        <div className="line chat-head">
          <label>{T.context}<select value={id} onChange={(e) => { location.hash = `#/copilot/${e.target.value}`; }}>
            {tenders.map((t) => <option key={t.id} value={t.id}>{TEXT.tenderTitle(t.id, t.name)}</option>)}</select></label>
          {requirement && <span className="chat-focus"><span className="id">{codeOf(requirement.id)}</span>{requirement.text}</span>}
        </div>
        <p className="notice"><Icon name="warn" />{T.mode}</p>
        <div className="log" role="log" aria-label={T.log}>
          {chat.length === 0 && (
            <div className="welcome"><span className="bot-icon"><Icon name="spark" size={22} /></span><p>{T.hello}</p>
              <div className="prompts">{prompts.map((p) => <button key={p} onClick={() => ask(p)}>{p}</button>)}</div></div>
          )}
          {chat.map((m, i) => (
            <div key={i} className={`msg ${m.from}`}>
              <span className="sr">{m.from === "user" ? T.you : T.bot}: </span>
              {m.from === "bot" && <span className="bot-icon"><Icon name="spark" /></span>}
              <div>
                {m.text.split("\n").map((line, n) => <p key={n}>{line}</p>)}
                {m.answer && m.answer.sources.length > 0 && (
                  <div className="cites"><span className="muted small">{T.sources}</span>
                    {m.answer.sources.map((s) => <a key={s.kind + s.id} href={s.kind === "requirement" ? `#/analysis/${id}/${s.id}` : `#/company/${s.id}`}><Icon name={s.kind === "requirement" ? "document" : "vault"} size={14} />{s.label}</a>)}</div>
                )}
                {m.from === "bot" && <button className="link small" onClick={() => copy(m)}>{T.copy}</button>}
              </div>
            </div>
          ))}
          {waiting && <p className="msg bot muted"><span className="spinner" />{T.thinking}</p>}
          {error && <div className="line"><ErrorNote message={error.text} /><button onClick={() => ask(error.question, true)}>{TEXT.retry}</button></div>}
          <div ref={end} />
        </div>
        {followups && !waiting && <div className="prompts follow">{followups.map((p) => <button key={p} onClick={() => ask(p)}>{p}</button>)}</div>}
        <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(draft); }}>
          <textarea ref={input} rows={1} maxLength={1000} placeholder={T.placeholder} aria-label={T.placeholder} value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(draft); } }} />
          <button className="primary" disabled={!draft.trim() || waiting}><Icon name="send" />{T.send}</button>
        </form>
      </section>
    </>
  );
}
