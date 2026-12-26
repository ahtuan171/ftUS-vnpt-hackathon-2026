import { useRef, useState } from "react";
import { api, type Evidence, type EvidenceInput, type StoredFile } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Dialog, ErrorNote, Icon } from "../ui";

const T = TEXT.company;
/** Đơn vị cố định theo thuộc tính, vì luật chỉ so khi hai đơn vị giống nhau. */
const UNIT: Record<string, string> = { annual_revenue: "tỷ VND", similar_contract: "tỷ VND", ram: "GB", ssd: "GB", warranty: "tháng" };

/** Thông số phải thuộc một sản phẩm, để không ghép RAM của máy này với SSD của máy khác. */
const SPECS = ["ram", "ssd", "warranty"];

export function EvidenceForm({ start, action, busy, onSave, onCancel }: {
  start: EvidenceInput; action: string; busy: boolean; onSave: (e: EvidenceInput) => void; onCancel: () => void;
}) {
  const { catalog } = useWorkspace();
  const [form, setForm] = useState({ ...start, product_id: start.product_id ?? catalog.products[0].id });
  const spec = SPECS.includes(form.attribute ?? "");
  const unit = form.attribute ? UNIT[form.attribute] : undefined;
  const set = (patch: Partial<EvidenceInput> & { product_id?: string }) => setForm({ ...form, ...patch });
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); onSave({ ...form, unit: unit ?? null, value: unit ? form.value : null, product_id: spec ? form.product_id : start.product_id }); }}>
      <label className="full">{T.form.name}<input required minLength={2} maxLength={200} value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>{T.form.attribute}<select value={form.attribute ?? ""} onChange={(e) => set({ attribute: e.target.value || null })}>
        <option value="">{T.form.none}</option>{Object.entries(TEXT.attribute).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>{T.form.type}<select value={form.type} onChange={(e) => set({ type: e.target.value })}>
        {Object.entries(T.group).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      {spec && <label>{T.form.product}<select value={form.product_id} onChange={(e) => set({ product_id: e.target.value })}>
        {catalog.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>{T.form.until}<input type="date" value={form.valid_until ?? ""} onChange={(e) => set({ valid_until: e.target.value || null })} /></label>
      {unit && <label>{T.form.value} ({unit})<input type="number" step="any" min={0} required value={form.value ?? ""} onChange={(e) => set({ value: e.target.value === "" ? null : Number(e.target.value) })} /></label>}
      <div className="toolbar end full"><button type="button" onClick={onCancel}>{TEXT.cancel}</button><button className="primary" disabled={busy}>{action}</button></div>
    </form>
  );
}

/** Tải file, để máy đọc gợi ý thông tin, rồi người dùng sửa và xác nhận trước khi vào kho. */
export default function AddDocument({ onClose, onAdded }: { onClose: () => void; onAdded?: (e: Evidence) => void }) {
  const { busy, run } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [draft, setDraft] = useState<{ file: StoredFile; guess: EvidenceInput; notes: string[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function read(file: File) {
    setReading(true);
    setError(null);
    try {
      const stored = await api.upload(file, () => {});
      const { notes, ...guess } = await api.readEvidence(stored.id);
      setDraft({ file: stored, guess, notes });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }
  const cancel = () => {
    if (draft) api.removeFile(draft.file.id).catch(() => {}); // file chưa được dùng thì không giữ lại
    onClose();
  };
  async function save(e: EvidenceInput) {
    let added: Evidence | null = null;
    const failed = await run(async () => { added = await api.addEvidence({ ...e, file_id: draft!.file.id }); }, T.addDone);
    if (failed) return setError(failed);
    if (added) onAdded?.(added);
    onClose();
  }

  return (
    <Dialog title={T.addTitle} onClose={cancel}>
      <div className="stack tight">
        <ErrorNote message={error} />
        {!draft ? (
          <>
            <p>{T.addHint}</p>
            <input ref={input} type="file" accept="application/pdf" hidden aria-label={T.upload}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }} />
            <button className="primary" disabled={reading} onClick={() => input.current?.click()}><Icon name="upload" />{reading ? T.reading : TEXT.create.browse}</button>
          </>
        ) : (
          <>
            <p className="muted">{T.readBy}</p>
            {draft.notes.length === 0 ? <p className="tone ok"><Icon name="ok" />{T.noNotes}</p>
              : <ul className="reasons" aria-label={T.notesTitle}>{draft.notes.map((n) => <li key={n}><span className="tone warn"><Icon name="warn" /></span>{n}</li>)}</ul>}
            <a className="text-link" href={api.fileUrl(draft.file.id)} target="_blank" rel="noreferrer">{T.viewFile}<Icon name="arrow" size={15} /></a>
            <EvidenceForm start={draft.guess} action={T.confirmAdd} busy={busy} onSave={save} onCancel={cancel} />
          </>
        )}
      </div>
    </Dialog>
  );
}
