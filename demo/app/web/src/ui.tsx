import { useEffect, useState, type DependencyList } from "react";
import type { Requirement, Status, Tender } from "./api";

export const hours = (minutes: number) =>
  (minutes / 60).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
export const dmy = (iso: string) => iso.split("-").reverse().join("/");

const SIGN = { gte: "≥", lte: "≤", eq: "=", exists: "" };
export const threshold = (r: Requirement) =>
  r.operator === "exists" ? "Phải có" : r.value === null ? "Chưa rõ" : `${SIGN[r.operator]} ${r.value} ${r.unit ?? ""}`;

export const TYPE_LABEL: Record<string, string> = {
  legal: "Pháp lý", certificate: "Chứng chỉ", financial: "Tài chính",
  experience: "Kinh nghiệm", technical: "Kỹ thuật",
};
export const SKILL_LABEL: Record<string, string> = {
  manage: "quản lý", bid: "hồ sơ thầu", tech: "kỹ thuật", finance: "tài chính",
};
const STATUS: Record<Status, [string, string]> = {
  MET: ["Đạt", "ok"], NOT_MET: ["Chưa đạt", "bad"], UNVERIFIED: ["Chưa xác minh", "warn"],
};

export function StatusBadge({ status }: { status: Status }) {
  const [label, tone] = STATUS[status];
  return <span className={`badge ${tone}`}>{label}</span>;
}

export function TenderPicker({ tenders, value, onChange }: { tenders: Tender[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="picker" role="group" aria-label="Chọn gói thầu">
      {tenders.map((t) => (
        <button key={t.id} aria-pressed={t.id === value} onClick={() => onChange(t.id)}>{t.id}</button>
      ))}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  return message ? <p className="error" role="alert">{message}</p> : null;
}

/** Tải dữ liệu, bỏ qua kết quả cũ nếu deps đã đổi. */
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    load().then(
      (d) => { if (current) { setData(d); setError(null); } },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [...deps, version]);
  return { data, error, reload: () => setVersion((v) => v + 1) };
}
