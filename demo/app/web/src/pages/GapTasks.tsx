import { useState } from "react";
import { api, type GapTask } from "../api";
import type { Opportunity } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { ErrorNote, Icon, useLoad } from "../ui";

const T = TEXT.fix.tasks;

/** Việc cần làm cho các thiếu sót. Làm xong việc không tự xóa lỗi: lỗi chỉ hết khi có minh chứng mới. */
export default function GapTasks({ o }: { o: Opportunity }) {
  const { notify } = useWorkspace();
  const id = o.tender.id;
  // Kết quả đối chiếu đổi thì hỏi lại: máy chủ bỏ danh sách cũ khi thiếu sót đã khác.
  const { data, error, reload } = useLoad(() => api.triage(id), [id, o.rows]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setFailed(null);
    try {
      await api.runTriage(id);
      reload();
      notify(T.done);
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel pad reuse" aria-busy={busy}>
      <div className="line">
        <div><h2><Icon name="spark" size={20} />{T.title}</h2><p className="muted">{T.intro}</p></div>
        <button className={data ? "" : "primary"} disabled={busy} onClick={start}>{busy ? <span className="spinner" /> : <Icon name="spark" />}{busy ? T.running : data ? T.again : T.start}</button>
      </div>
      <ErrorNote message={failed ?? error} />
      {data && (
        <>
          <p className="by"><span className="who">{T.by[data.by]}</span><span className="muted small">{data.note}</span></p>
          <p><b>{T.count(data.tasks.filter((t) => t.route === "AI").length, data.tasks.filter((t) => t.route === "HUMAN").length)}</b></p>
          <ul className="gap-tasks">{data.tasks.map((t) => <Item key={`${t.id}-${t.draft?.text}`} task={t} />)}</ul>
          <p className="muted small">{T.note}</p>
        </>
      )}
    </section>
  );
}

function Item({ task: t }: { task: GapTask }) {
  const { staff } = useWorkspace();
  const [text, setText] = useState(t.draft?.text ?? "");
  const [copied, setCopied] = useState(false);
  const ai = t.route === "AI";
  const people = staff.filter((s) => t.staff_ids.includes(s.id)).map((s) => `${s.role} (${s.id})`).join(", ");
  return (
    <li>
      <span className={`badge ${ai ? "ok" : "wait"}`}><Icon name={ai ? "spark" : "people"} size={17} />{ai ? T.ai : T.human}</span>
      <div>
        <b>{t.name}</b>
        <p>{t.route_reason}. <span className="muted">{ai ? T.reviewer : T.owner}: {people || T.nobody}</span></p>
        {t.missing_info.length > 0 && <p className="muted small">{T.missing}: {t.missing_info.join("; ")}</p>}
        <ErrorNote message={t.draft_error && T.draftFailed(t.draft_error)} />
        {t.draft && (
          <details><summary>{T.draft}</summary>
            {t.draft.unverified_numbers.length > 0 && <p className="notice"><Icon name="warn" />{T.numbers(t.draft.unverified_numbers.join(", "))}</p>}
            <textarea rows={14} aria-label={`${T.draft}: ${t.name}`} value={text} onChange={(e) => { setText(e.target.value); setCopied(false); }} />
            <p className="line"><span className="muted small">{T.draftNote}</span>
              <button onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>{copied ? T.copied : T.copy}</button></p>
          </details>
        )}
      </div>
    </li>
  );
}
