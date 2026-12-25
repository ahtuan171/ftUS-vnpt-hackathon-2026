import {
  ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, BriefcaseBusiness, Building2, ChartNoAxesCombined, ChevronLeft, ChevronRight,
  CircleCheck, CircleX, Clock, Download, FileCheck, FileSearch, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, RotateCcw,
  Search, Send, ShieldAlert, ShieldCheck, Sparkles, TriangleAlert, Upload, Users, X,
} from "lucide-react";
import { Fragment, useEffect, useRef, useState, type DependencyList, type ReactNode } from "react";
import { api, type Requirement } from "./api";
import { daysLeft, viewOf, type Opportunity, type Recommendation, type Tally, type View } from "./decision";
import { TEXT } from "./text";

export const hours = (minutes: number) =>
  (minutes / 60).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
export const dmy = (iso: string) => iso.split("-").reverse().join("/");
export const percentSaved = (before: number, after: number) => (before ? Math.round((1 - after / before) * 100) : 0);

const SIGN = { gte: "≥", lte: "≤", eq: "=", exists: "" };
export const threshold = (r: Requirement) =>
  r.operator === "exists" ? (r.mandatory ? TEXT.mustHave : TEXT.niceToHave) : r.value === null ? TEXT.unknown : `${SIGN[r.operator]} ${r.value} ${r.unit ?? ""}`;

const ICONS = {
  home: LayoutDashboard, target: BriefcaseBusiness, document: FileSearch, optimize: ChartNoAxesCombined,
  vault: FileCheck, people: Users, company: Building2, risk: ShieldAlert, verified: ShieldCheck, reset: RotateCcw,
  arrow: ArrowRight, back: ChevronLeft, next: ChevronRight, up: ArrowUp, down: ArrowDown, sort: ArrowUpDown,
  spark: Sparkles, send: Send, close: X, search: Search, upload: Upload, download: Download, menu: Menu, collapse: PanelLeftClose, expand: PanelLeftOpen,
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

export function Kpi({ label, value, unit, note, icon, tone, onClick, pressed }: {
  label: string; value: string | number; unit?: string; note?: string; icon?: IconName; tone?: Tone;
  onClick?: () => void; pressed?: boolean; // có onClick thì cả ô là nút lọc nhanh
}) {
  return (
    <div className={`panel kpi ${pressed ? "on" : ""}`}>
      {onClick && <button className="cover" aria-label={label} aria-pressed={pressed} onClick={onClick} />}
      <dt>{label}{icon && <span className={tone ? `tone ${tone}` : "muted"}><Icon name={icon} /></span>}</dt>
      <dd><Num>{value}</Num>{unit && <small> {unit}</small>}</dd>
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
  useEffect(() => { ref.current?.showModal(); }, []);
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

/** Trạng thái xấu nhất của một nhóm yêu cầu. */
export const worstTone = (t: Tally): Tone =>
  t.views.includes("NOT_MET") ? "bad" : t.total === 0 || t.met < t.total ? "warn" : "ok";

export const Score = ({ tally }: { tally: Tally }) =>
  <>{tally.total ? TEXT.dim.of(tally.met, tally.total) : TEXT.dim.noData}</>;

export const resourceTone = (o: Opportunity): Tone => (o.feasible === null ? "wait" : o.feasible ? "ok" : "bad");
export const resourceText = (o: Opportunity) =>
  !o.planned ? TEXT.dim.unplanned : o.feasible === null ? TEXT.dim.computing : o.feasible ? TEXT.dim.enough : TEXT.dim.short;

const PIP_ORDER: View[] = ["MET", "REVIEW", "MISSING", "NOT_MET"];
/** Mỗi vạch là một yêu cầu, tô theo kết quả đối chiếu. */
export function Pips({ tally }: { tally: Tally }) {
  const views = [...tally.views].sort((a, b) => PIP_ORDER.indexOf(a) - PIP_ORDER.indexOf(b));
  return <span className="pips" aria-hidden="true">{views.map((v, i) => <i key={i} className={VIEW_TONE[v]} />)}</span>;
}

export const evidenceTone = ({ evidence: e }: Opportunity): Tone => (e.expired ? "bad" : e.missing + e.review ? "warn" : "ok");
export const evidenceText = ({ evidence: e }: Opportunity) =>
  TEXT.dim.evidenceGap(e.expired, e.missing, e.review) || TEXT.dim.evidenceFull;

/** Các đánh giá luôn đứng riêng, không gộp thành một điểm. */
export function Dimensions({ o }: { o: Opportunity }) {
  const line = (label: string, hint: string, tone: Tone, value: ReactNode, pips?: Tally) => (
    <div className="dim" title={hint}>
      <dt>{label}</dt>
      <dd><span className={`tone ${tone}`}><Icon name={tone} size={18} />{value}</span></dd>
      {pips && pips.total > 0 && <Pips tally={pips} />}
    </div>
  );
  return (
    <dl className="dims">
      {line(TEXT.dim.fit, TEXT.dim.fitHint, worstTone(o.fit), <Score tally={o.fit} />, o.fit)}
      {line(TEXT.dim.mandatory, TEXT.dim.mandatoryHint, worstTone(o.mandatory), <Score tally={o.mandatory} />, o.mandatory)}
      {line(TEXT.dim.evidence, TEXT.dim.evidenceHint, evidenceTone(o), o.rows.length ? evidenceText(o) : TEXT.dim.noData)}
      {line(TEXT.dim.resource, TEXT.dim.resourceHint, resourceTone(o), resourceText(o))}
    </dl>
  );
}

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

/** Be Vietnam Pro không có số đều nhau, nên đặt mỗi chữ số trong một ô cùng độ rộng. */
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
