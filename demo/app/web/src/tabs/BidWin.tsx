import { useState } from "react";
import { api, type Tender } from "../api";
import { dmy, ErrorNote, StatusBadge, TenderPicker, useLoad } from "../ui";
import GapTasks from "./GapTasks";

const RENEWED_UNTIL = "2027-11-30"; // hạn của bản chứng chỉ mới trong kịch bản giả lập
const APPROVER = "Bid Manager (NV1)";
const PACKAGE = { DRAFT: "Đang chuẩn bị", READY: "Sẵn sàng nộp", APPROVED: "Đã phê duyệt" };

export default function BidWin({ tenders }: { tenders: Tender[] }) {
  const [tenderId, setTenderId] = useState(tenders.find((t) => t.id === "T2")?.id ?? tenders[0].id);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useLoad(() => api.compliance(tenderId), [tenderId]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return error ? <ErrorNote message={error} /> : <p>Đang tải…</p>;
  const blocked = data.critical_count > 0;
  const { status, approver } = data.package;

  return (
    <>
      <div className="toolbar">
        <TenderPicker tenders={tenders} value={tenderId} onChange={setTenderId} />
        <span>Hồ sơ {tenderId}: <strong>{PACKAGE[status]}{approver && ` bởi ${approver}`}</strong></span>
        <a className="button push" href={api.exportUrl(tenderId)}>Xuất XLSX</a>
        <button disabled={busy || blocked || status !== "DRAFT"} onClick={() => run(() => api.ready(tenderId))}>
          {blocked ? `Sẵn sàng nộp (còn ${data.critical_count} lỗi)` : "Sẵn sàng nộp"}
        </button>
        <button className="primary" disabled={busy || blocked || status === "APPROVED"} onClick={() => run(() => api.approve(tenderId, APPROVER))}>
          Phê duyệt
        </button>
      </div>
      <ErrorNote message={error ?? actionError} />
      <section>
        <h2>Lỗi cần xử lý</h2>
        {data.issues.length === 0 && <p>Không còn lỗi.</p>}
        {data.issues.map((i) => (
          <div key={i.requirement_id} className="issue">
            <span className={`badge ${i.severity === "CRITICAL" ? "bad" : "warn"}`}>
              {i.severity === "CRITICAL" ? "Nghiêm trọng" : "Cảnh báo"}
            </span>
            <span>{i.description}<br /><small>Cách sửa: {i.fix}</small></span>
            {i.renewable_evidence_id && (
              <button disabled={busy} onClick={() => run(() => api.renew(i.renewable_evidence_id!, RENEWED_UNTIL))}>
                Cập nhật minh chứng (hạn {dmy(RENEWED_UNTIL)})
              </button>
            )}
          </div>
        ))}
      </section>
      {data.issues.length > 0 && <GapTasks key={tenderId} tenderId={tenderId} compliance={data} />}
      <section>
        <h2>Bảng đáp ứng</h2>
        <table>
          <thead><tr><th>Yêu cầu</th><th>Giá trị chào</th><th>Minh chứng</th><th>Trạng thái</th></tr></thead>
          <tbody>
            {data.rows.map(({ requirement: r, evidence: e, status: s }) => (
              <tr key={r.id}>
                <td>{r.text}</td>
                <td className="nowrap">{e && e.value !== null ? `${e.value} ${e.unit}` : "–"}</td>
                <td>{e ? `${e.name}${e.valid_until ? `, đến ${dmy(e.valid_until)}` : ""}` : "–"}</td>
                <td className="nowrap"><StatusBadge status={s} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
