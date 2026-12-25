import { useState } from "react";
import { api, type Tender } from "../api";
import { dmy, ErrorNote, StatusBadge, threshold, useLoad } from "../ui";

export default function BidExpand({ tenders }: { tenders: Tender[] }) {
  const [tenderId, setTenderId] = useState(tenders[0].id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, error } = useLoad(() => Promise.all(tenders.map((t) => api.assessment(t.id))), []);
  const current = data?.find((a) => a.tender_id === tenderId);
  const selected = current?.rows.find((r) => r.requirement.id === selectedId) ?? current?.rows[0];

  return (
    <>
      <ErrorNote message={error} />
      <div className="cards">
        {data?.map((a) => (
          <button key={a.tender_id} className="card" aria-pressed={a.tender_id === tenderId} onClick={() => setTenderId(a.tender_id)}>
            <strong>{a.tender_id} · Đề xuất: {a.recommendation}</strong>
            <span>{a.counts.MET} Đạt · {a.counts.NOT_MET} Chưa đạt · {a.counts.UNVERIFIED} Chưa xác minh</span>
          </button>
        ))}
      </div>
      <div className="split">
        <table>
          <thead><tr><th>Yêu cầu</th><th>Minh chứng</th><th>Trạng thái</th><th>Lý do</th></tr></thead>
          <tbody>
            {current?.rows.map((r) => (
              <tr key={r.requirement.id} className={r === selected ? "selected" : ""} onClick={() => setSelectedId(r.requirement.id)}>
                <td><button className="link">{r.requirement.text}</button></td>
                <td>{r.evidence?.name ?? "–"}</td>
                <td className="nowrap"><StatusBadge status={r.status} /></td>
                <td>{r.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {selected && (
          <aside>
            <h2>Yêu cầu</h2>
            <p>{threshold(selected.requirement)}{selected.requirement.mandatory ? ", bắt buộc" : ", không bắt buộc"}</p>
            <blockquote>{selected.requirement.quote}</blockquote>
            <p>{selected.requirement.document}, trang {selected.requirement.page}</p>
            <h2>Minh chứng</h2>
            {selected.evidence ? (
              <>
                <p>{selected.evidence.name}{selected.evidence.value !== null && `: ${selected.evidence.value} ${selected.evidence.unit}`}</p>
                <p>{selected.evidence.valid_until ? `Hiệu lực đến ${dmy(selected.evidence.valid_until)}` : "Không có thời hạn"}</p>
                <p>{selected.evidence.source}</p>
              </>
            ) : <p>Chưa có minh chứng</p>}
            <p><StatusBadge status={selected.status} /> {selected.reason}</p>
          </aside>
        )}
      </div>
    </>
  );
}
