import {
  ArrowDown, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpDown, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronLeft, ChevronRight,
  CircleCheck, CircleX, Clock, Download, FileCheck, FileSearch, House, Layers, Lightbulb, Menu, MessageCircle, PanelLeftClose, PanelLeftOpen, RotateCcw,
  Search, Send, ShieldAlert, ShieldCheck, Sparkles, TriangleAlert, Upload, Users, Workflow, X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, type DependencyList, type ReactNode } from "react";
import { api, type Qualification, type Requirement } from "./api";
import { daysLeft, viewOf, type Opportunity, type Recommendation, type View } from "./decision";
import { TEXT } from "./text";

export const hours = (minutes: number) =>
  (minutes / 60).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
export const shortCompany = (name: string) => name.replace(/^công ty\s+/i, "").replace(/^(giả lập|tnhh|cp|cổ phần)\s+/i, "");
/** Mỗi gói một màu, giống nhau ở mọi trang: T1 xanh, T2 cam, T3 vàng, rồi lặp lại sau sáu màu. */
export const hue = (id: string) => (Math.max(1, Number(/\d+$/.exec(id)?.[0] ?? 1)) - 1) % 6;
export const Tid = ({ id, big }: { id: string; big?: boolean }) => <span className={`${big ? "tile-id" : "id"} c${hue(id)}`}>{id}</span>;
export const dmy = (iso: string) => iso.split("-").reverse().join("/");

const SIGN = { gte: "≥", lte: "≤", eq: "=", exists: "" };
export const threshold = (r: Requirement) =>
  r.operator === "exists" ? (r.mandatory ? TEXT.mustHave : TEXT.niceToHave) : r.value === null ? TEXT.unknown : `${SIGN[r.operator]} ${r.value} ${r.unit ?? ""}`;

const ICONS = {
  home: House, target: BriefcaseBusiness, document: FileSearch, optimize: ChartNoAxesCombined, layers: Layers,
  vault: FileCheck, people: Users, company: Building2, risk: ShieldAlert, verified: ShieldCheck, reset: RotateCcw,
  arrow: ArrowRight, back: ChevronLeft, next: ChevronRight, up: ArrowUp, down: ArrowDown, sort: ArrowUpDown,
  spark: Sparkles, send: Send, close: X, search: Search, upload: Upload, download: Download, menu: Menu, collapse: PanelLeftClose, expand: PanelLeftOpen,
  chat: MessageCircle, idea: Lightbulb, share: ArrowLeftRight, flow: Workflow,
  ok: CircleCheck, bad: CircleX, warn: TriangleAlert, wait: Clock,
};
export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const Glyph = ICONS[name];
  return <Glyph className="icon" aria-hidden="true" size={size} strokeWidth={1.75} />;
}

export function PageHead({ title, sub, children }: { title: string; sub: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1><p className="muted">{sub}</p></div>
      {children && <div className="toolbar">{children}</div>}
    </div>
  );
}

export function Kpi({ label, value, unit, note, icon, tone, onClick, pressed, share }: {
  label: string; value: string | number; unit?: string; note?: string; share?: number; // 0 tới 1, vẽ thành thanh
  icon?: IconName; tone?: Tone;
  onClick?: () => void; pressed?: boolean; // có onClick thì cả ô là nút lọc nhanh
}) {
  return (
    <div className={`panel kpi ${pressed ? "on" : ""}`}>
      {onClick && <button className="cover" aria-label={label} aria-pressed={pressed} onClick={onClick} />}
      <dt>{label}{icon && <span className={tone ? `tone ${tone}` : "muted"}><Icon name={icon} /></span>}</dt>
      <dd><Num>{value}</Num>{unit && <small> {unit}</small>}</dd>
      {share !== undefined && <progress aria-hidden="true" max={1} value={share} />}
      {note && <p className="muted small">{note}</p>}
    </div>
  );
}

/** Hộp xác nhận cho thao tác không hoàn tác được. */
export function Confirm({ title, body, action, onConfirm, onClose }: {
  title: string; body: string; action: string; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{body}</p>
      <div className="toolbar end">
        <button onClick={onClose}>{TEXT.cancel}</button>
        <button className="primary" onClick={() => { onConfirm(); onClose(); }}>{action}</button>
      </div>
    </Dialog>
  );
}

export function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); ref.current?.querySelector<HTMLElement>("[data-focus]")?.focus(); }, []);
  return (
    <dialog ref={ref} className={wide ? "wide" : undefined} onClose={onClose} aria-labelledby="dialog-title">
      <div className="line dialog-head"><h2 id="dialog-title">{title}</h2><button className="square" aria-label={TEXT.close} onClick={onClose}><Icon name="close" /></button></div>
      {children}
    </dialog>
  );
}

/** Xem PDF gốc ngay tại trang cần kiểm chứng. */
export const PdfDialog = ({ fileId, name, page, onClose }: { fileId: string; name: string; page?: number | null; onClose: () => void }) => (
  <Dialog title={name} wide onClose={onClose}><iframe className="pdf" title={name} src={api.fileUrl(fileId, page)} /></Dialog>
);

export const clock = (iso: string) => new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

export type Tone = "ok" | "bad" | "warn" | "wait";
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}><Icon name={tone} size={17} />{children}</span>;
}

export const VIEW_TONE: Record<View, Tone> = { MET: "ok", NOT_MET: "bad", MISSING: "warn", REVIEW: "warn" };
export const ViewBadge = ({ view }: { view: View }) => <Badge tone={VIEW_TONE[view]}>{TEXT.view[view]}</Badge>;

const REC_TONE: Record<Recommendation, Tone> = { join: "ok", consider: "warn", skip: "bad" };
export const RecBadge = ({ value }: { value: Recommendation }) => <Badge tone={REC_TONE[value]}>{TEXT.recommendation[value]}</Badge>;

const QUALIFICATION_TONE: Record<Qualification, Tone> = { QUALIFIED: "ok", CONDITIONAL: "warn", UNKNOWN: "wait", UNASSESSED: "wait", INELIGIBLE: "bad" };
export const QualificationBadge = ({ value }: { value: Qualification }) => <Badge tone={QUALIFICATION_TONE[value]}>{TEXT.qualification[value]}</Badge>;

export function reasonsOf(o: Opportunity): { tone: Tone; text: string }[] {
  if (o.rows.length === 0) return [{ tone: "warn", text: TEXT.why.empty }];
  const out: { tone: Tone; text: string }[] = o.blockers.map((r) => ({
    tone: VIEW_TONE[viewOf(r)], text: `${TEXT.why.failed(r.requirement.text, r.reason)}.`,
  }));
  if (out.length === 0) out.push({ tone: "ok", text: TEXT.why.allMandatory(o.mandatory.total) });
  if (o.shortage) out.push({ tone: "bad", text: TEXT.why.shortage(o.shortage, hours) });
  else if (!o.planned) out.push({ tone: "wait", text: TEXT.why.unplanned });
  else if (o.feasible) out.push({ tone: "ok", text: TEXT.why.enough });
  if (o.optionalOpen) out.push({ tone: "warn", text: TEXT.why.optional(o.optionalOpen) });
  return out;
}
export const Reasons = ({ o }: { o: Opportunity }) => (
  <ul className="reasons">
    {reasonsOf(o).map((r) => <li key={r.text}><span className={`tone ${r.tone}`}><Icon name={r.tone} size={18} /></span>{r.text}</li>)}
  </ul>
);

export const Deadline = ({ o }: { o: Opportunity }) => (
  <span className="muted">{TEXT.deadline} {dmy(o.tender.deadline)}, {TEXT.daysLeft(daysLeft(o.tender.deadline))}</span>
);

/** Đặt mỗi chữ số trong một ô cùng độ rộng. */
export function Num({ children }: { children: string | number }) {
  return <>{[...String(children)].map((c, i) => (/\d/.test(c) ? <span key={i} className="digit">{c}</span> : <Fragment key={i}>{c}</Fragment>))}</>;
}

export function ErrorNote({ message }: { message: string | null }) {
  return message ? <p className="error" role="alert"><Icon name="bad" />{message}</p> : null;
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

/** Bỏ dấu để tìm "may tinh" vẫn ra "máy tính". */
export const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
