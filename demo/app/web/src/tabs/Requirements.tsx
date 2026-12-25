import { useRef, useState } from "react";
import { api, type Tender } from "../api";
import { dmy, ErrorNote, threshold, TYPE_LABEL, useLoad } from "../ui";

export default function Requirements({ tenders }: { tenders: Tender[] }) {
  const [tenderId, setTenderId] = useState(tenders[0].id);
  const [mandatoryOnly, setMandatoryOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { data, error, reload } = useLoad(api.requirements, []);

  const rows = (data ?? []).filter((r) => r.tender_id === tenderId && (r.mandatory || !mandatoryOnly));
  const selected = rows.find((r) => r.id === selectedId) ?? rows[0];

  async function upload(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      await api.upload(tenderId, file);
      reload();
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <div className="cards">
        {tenders.map((t) => (
          <button key={t.id} className="card" aria-pressed={t.id === tenderId} onClick={() => setTenderId(t.id)}>
            <strong>{t.id} · {t.name}</strong>
            <span>Hạn nộp {dmy(t.deadline)}</span>
            <span>{t.requirement_count} yêu cầu, {t.mandatory_count} bắt buộc</span>
            {t.is_synthetic && <span className="badge warn">HSMT giả lập</span>}
          </button>
        ))}
      </div>
      <div className="toolbar">
        <label>
          <input type="checkbox" checked={mandatoryOnly} onChange={(e) => setMandatoryOnly(e.target.checked)} />
          Chỉ hiện yêu cầu bắt buộc
        </label>
        <input
          ref={fileInput} type="file" accept="application/pdf" hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) upload(file);
          }}
        />
        <button className="push" disabled={uploading} onClick={() => fileInput.current?.click()}>
          {uploading ? "Đang trích xuất…" : `Tải HSMT cho ${tenderId}`}
        </button>
      </div>
      <ErrorNote message={error ?? uploadError} />
      <div className="split">
        <table>
          <thead><tr><th>Yêu cầu</th><th>Loại</th><th>Ngưỡng</th><th>Bắt buộc</th><th>Trang</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.id === selected?.id ? "selected" : ""} onClick={() => setSelectedId(r.id)}>
                <td>
                  <button className="link">{r.text}</button>
                  {r.needs_review && <span className="badge warn">Cần xem lại</span>}
                </td>
                <td>{TYPE_LABEL[r.type] ?? r.type}</td>
                <td className="nowrap">{threshold(r)}</td>
                <td>{r.mandatory ? "Có" : "Không"}</td>
                <td>{r.page ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {selected && (
          <aside>
            <h2>Nguồn</h2>
            <p>{selected.document}, trang {selected.page ?? "chưa rõ"}</p>
            <blockquote>{selected.quote ?? "Chưa có câu gốc"}</blockquote>
          </aside>
        )}
      </div>
    </>
  );
}
