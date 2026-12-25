import { useState } from "react";
import { api, type Portfolio, type Tender } from "../api";
import { ErrorNote, hours, SKILL_LABEL, useLoad } from "../ui";

const KIND = { shared: "làm một lần", review: "kiểm tra riêng", own: "việc riêng" };

export default function BidScale({ tenders }: { tenders: Tender[] }) {
  const { data, error } = useLoad(() => Promise.all([api.tasks(), api.staff()]), []);
  const [sharing, setSharing] = useState(true);
  const [staffHours, setStaffHours] = useState<Record<string, number>>({});
  const [result, setResult] = useState<Portfolio | null>(null);
  const [solving, setSolving] = useState(false);
  const [solveError, setSolveError] = useState<string | null>(null);

  if (!data) return error ? <ErrorNote message={error} /> : <p>Đang tải…</p>;
  const [summary, staff] = data;
  const shared = summary.tasks.filter((t) => t.shared);
  const saving = Math.round((1 - summary.shared_minutes / summary.baseline_minutes) * 100);

  async function solve() {
    setSolving(true);
    setSolveError(null);
    try {
      setResult(await api.optimize(sharing, staffHours));
    } catch (e) {
      setSolveError((e as Error).message);
    } finally {
      setSolving(false);
    }
  }

  return (
    <>
      <section>
        <h2>Việc dùng chung giữa {tenders.length} gói</h2>
        <div className="figures">
          <p><b>{hours(summary.baseline_minutes)} giờ</b>Làm riêng từng gói</p>
          <p><b>{hours(summary.shared_minutes)} giờ</b>Dùng chung việc</p>
          <p className="gain"><b>{saving}%</b>Tiết kiệm</p>
        </div>
        <table>
          <thead><tr><th>Việc</th><th>Áp dụng cho</th><th>Làm một lần</th><th>Kiểm tra mỗi gói</th></tr></thead>
          <tbody>
            {shared.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td><td>{t.tender_ids.join(", ")}</td>
                <td>{hours(t.minutes)} giờ</td><td>{t.review_minutes} phút</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          Khảo sát laptop chỉ làm một lần, nhưng ngưỡng RAM vẫn kiểm tra riêng: T1 cần 16 GB, T2 cần 32 GB, T3 cần 16 GB.
          Giờ công là số giả định để minh họa.
        </p>
      </section>
      <section>
        <h2>Chọn danh mục</h2>
        <div className="split even">
          <div>
            {staff.map((s) => {
              const value = staffHours[s.id] ?? s.hours;
              return (
                <label key={s.id} className="slider">
                  <span>{s.id} · {s.role} ({s.skills.map((k) => SKILL_LABEL[k] ?? k).join(", ")})</span>
                  <input type="range" min={0} max={40} value={value}
                    onChange={(e) => { setStaffHours({ ...staffHours, [s.id]: Number(e.target.value) }); setResult(null); }} />
                  <output>{value} giờ</output>
                </label>
              );
            })}
            <div className="toolbar">
              <label>
                <input type="checkbox" role="switch" checked={sharing}
                  onChange={(e) => { setSharing(e.target.checked); setResult(null); }} />
                Dùng chung việc
              </label>
              <button className="primary" disabled={solving} onClick={solve}>{solving ? "Đang tối ưu…" : "Tối ưu"}</button>
            </div>
          </div>
          <div aria-live="polite">
            <ErrorNote message={solveError} />
            {!result && !solveError && <p className="note">Chỉnh giờ rồi bấm "Tối ưu" để chọn danh mục.</p>}
            {result && (
              <>
                <p className="headline">
                  {result.selected.length ? `Chọn ${result.selected.length} gói: ${result.selected.join(", ")}` : "Không đủ giờ cho gói nào"}
                </p>
                <p>Tổng {hours(result.optimized_minutes)} giờ. {result.status}, giải trong {result.solve_ms} ms.</p>
                {result.excluded.map((e) => (
                  <p key={e.tender_id}><span className="badge bad">Loại {e.tender_id}</span> {e.reason}</p>
                ))}
                {result.staff_load.map((s) => (
                  <div key={s.staff_id} className="load">
                    <span>{s.staff_id}</span>
                    <progress max={s.capacity_minutes || 1} value={s.used_minutes} aria-label={`Giờ của ${s.staff_id}`} />
                    <span>{hours(s.used_minutes)} / {hours(s.capacity_minutes)} giờ</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
        {result && result.assignments.length > 0 && (
          <details>
            <summary>Đề xuất phân công ({result.assignments.length} việc)</summary>
            <table>
              <thead><tr><th>Người</th><th>Việc</th><th>Gói</th><th>Giờ</th></tr></thead>
              <tbody>
                {[...result.assignments].sort((a, b) => a.staff_id.localeCompare(b.staff_id)).map((a) => (
                  <tr key={a.id}>
                    <td>{a.staff_id}</td><td>{a.name} ({KIND[a.kind]})</td>
                    <td>{a.tender_ids.filter((t) => result.selected.includes(t)).join(", ")}</td><td>{hours(a.minutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </section>
    </>
  );
}
