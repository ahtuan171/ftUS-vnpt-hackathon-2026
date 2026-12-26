import { useState } from "react";
import { api, type Compliance, type GapTask, type Staff } from "../api";
import { ErrorNote, useLoad } from "../ui";

const STREAMS: [string, string][] = [
  ["legal", "Pháp lý, chứng chỉ"], ["technical", "Kỹ thuật"], ["financial", "Tài chính"], ["experience", "Kinh nghiệm"],
];

/** Việc cần làm cho các thiếu sót của một gói. Làm xong việc không tự xóa lỗi: lỗi chỉ hết khi có minh chứng mới. */
export default function GapTasks({ tenderId, compliance }: { tenderId: string; compliance: Compliance }) {
  const [busy, setBusy] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  // Bảng đáp ứng đổi thì hỏi lại: máy chủ bỏ kết quả cũ khi thiếu sót đã khác.
  const { data, error, reload } = useLoad(() => api.triage(tenderId), [tenderId, compliance]);
  const { data: staff } = useLoad(api.staff, []);
  const tasks = data?.tasks;

  async function run() {
    setBusy(true);
    setRunError(null);
    try {
      await api.runTriage(tenderId);
      reload();
    } catch (e) {
      setRunError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="toolbar">
        <h2>Việc cần làm</h2>
        {tasks && (
          <span>AI viết nháp {tasks.filter((t) => t.route === "AI").length} việc, người làm {tasks.filter((t) => t.route === "HUMAN").length} việc</span>
        )}
        <button className="push" disabled={busy || !data} onClick={run}>
          {busy ? "AI đang chia việc, khoảng nửa phút…" : tasks ? "Chia lại" : "Chia việc bằng AI"}
        </button>
      </div>
      <ErrorNote message={error ?? runError} />
      {!tasks && !busy && <p className="note">AI chia thiếu sót thành từng việc và viết nháp việc dễ. Việc về giá, cam kết hoặc cần chuyên môn được chuyển cho người.</p>}
      {tasks && STREAMS.map(([stream, title]) => {
        const rows = tasks.filter((t) => t.stream === stream);
        return rows.length > 0 && (
          <div key={stream}>
            <h3>{title}</h3>
            {rows.map((t) => <TaskRow key={`${t.id}-${t.draft?.text}`} task={t} staff={staff ?? []} />)}
          </div>
        );
      })}
    </section>
  );
}

function TaskRow({ task, staff }: { task: GapTask; staff: Staff[] }) {
  const [text, setText] = useState(task.draft?.text ?? "");
  const [copied, setCopied] = useState(false);
  const isAI = task.route === "AI";
  const people = task.candidate_staff_ids.map((id) => `${staff.find((s) => s.id === id)?.role ?? ""} (${id})`.trim());

  return (
    <div className="gap-task">
      <span className={`badge ${isAI ? "ok" : "warn"}`}>{isAI ? "AI viết nháp" : "Người làm"}</span> <strong>{task.name}</strong>
      <p><small>
        {task.route_reason}. {isAI ? "Người duyệt" : "Đề xuất người làm"}: {people.join(", ") || "chưa có ai đủ kỹ năng"}
        {!isAI && task.missing_info.length > 0 && <><br />Cần có trước: {task.missing_info.join("; ")}</>}
      </small></p>
      {task.draft_error && <ErrorNote message={`Chưa viết được nháp: ${task.draft_error}`} />}
      {task.draft && (
        <details>
          <summary>Xem bản nháp</summary>
          {task.draft.unverified_numbers.length > 0 && <p>Số cần kiểm tra: {task.draft.unverified_numbers.join(", ")}</p>}
          {task.draft.unknown_evidence_ids.length > 0 && <p>Minh chứng không tồn tại: {task.draft.unknown_evidence_ids.join(", ")}</p>}
          <textarea aria-label={`Bản nháp: ${task.name}`} value={text} onChange={(e) => { setText(e.target.value); setCopied(false); }} />
          <p>
            <button onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true))}>{copied ? "Đã sao chép" : "Sao chép"}</button>{" "}
            <small>Chờ người duyệt. Nội dung sửa ở đây không được lưu.</small>
          </p>
        </details>
      )}
    </div>
  );
}
