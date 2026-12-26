import { useEffect, useState } from "react";
import { api } from "../api";
import { NewTenderBar } from "../StepBar";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { ErrorNote, Icon, PageHead } from "../ui";

const T = TEXT.create;

/** Gói không có trong danh sách tin: người dùng tự nhập tên và hạn nộp, rồi sang bước 2. */
export default function NewTender() {
  const { tenders, busy, run } = useWorkspace();
  const [draft, setDraft] = useState({ name: "", code: "", deadline: "", description: "" });
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Chờ dữ liệu chung có gói mới rồi mới chuyển trang.
  useEffect(() => { if (created && tenders.some((t) => t.id === created)) location.replace(`#/new/${created}`); }, [created, tenders]);
  const save = () => run(async () => {
    const t = await api.addTender({ name: draft.name.trim(), deadline: draft.deadline, code: draft.code.trim() || undefined, description: draft.description.trim() || undefined });
    setCreated(t.id);
  }).then(setError);
  return (
    <>
      <NewTenderBar />
      <PageHead title={T.newTitle} sub={T.newSub} />
      <ErrorNote message={error} />
      <form className="panel wizard" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="form">
          <label className="full">{T.name}<input required minLength={3} maxLength={200} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label>{T.deadline}<input required type="date" value={draft.deadline} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} /></label>
          <label>{T.code}<input value={draft.code} maxLength={50} onChange={(e) => setDraft({ ...draft, code: e.target.value })} /></label>
          <label className="full">{T.description}<textarea rows={2} maxLength={1000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
        </div>
        <div className="toolbar"><button className="primary" disabled={busy || created !== null}>{T.newSave}<Icon name="arrow" /></button><a className="button" href="#/mine">{TEXT.cancel}</a></div>
      </form>
    </>
  );
}
