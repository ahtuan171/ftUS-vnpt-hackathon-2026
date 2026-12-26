import { useState } from "react";
import { api, type Remedy, type RemedyPatch } from "../api";
import { daysLeft } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, type Tone } from "../ui";

const R = TEXT.remedy;
const TONE: Record<Remedy["feasibility"], Tone> = { FEASIBLE: "ok", UNKNOWN: "wait", NOT_FEASIBLE: "bad" };

type Act = (action: () => Promise<unknown>, done: string) => Promise<string | null>;
type Solve = (r: Remedy) => { text: string; run: () => void } | null;

function EditForm({ r, busy, onSave, onClose }: { r: Remedy; busy: boolean; onSave: (body: RemedyPatch) => void; onClose: () => void }) {
  const { staff } = useWorkspace();
  const [days, setDays] = useState(r.lead_time_days?.toString() ?? "");
  const [cost, setCost] = useState(r.estimated_cost_vnd?.toString() ?? "");
  const [owner, setOwner] = useState(r.owner ?? "");
  const [partner, setPartner] = useState(r.partner_confirmation);
  const number = (s: string) => (s === "" ? null : Number(s));
  return (
    <form className="form" onSubmit={(e) => {
      e.preventDefault();
      onSave({ lead_time_days: number(days), estimated_cost_vnd: number(cost), owner: owner || null, ...(partner ? { partner_confirmation: partner } : {}) });
    }}>
      <label>{R.form.days}<input type="number" min={0} max={365} step={1} value={days} onChange={(e) => setDays(e.target.value)} /></label>
      <label>{R.form.cost}<input type="number" min={0} max={1e12} step={1} value={cost} onChange={(e) => setCost(e.target.value)} /></label>
      <label>{R.form.owner}<select value={owner} onChange={(e) => setOwner(e.target.value)}>
        <option value="">{R.form.none}</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.id}, {s.role}</option>)}</select></label>
      {partner && <label>{R.form.partner}<select value={partner} onChange={(e) => setPartner(e.target.value as typeof partner)}>
        {Object.entries(R.partner).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
      <div className="toolbar end full"><button type="button" onClick={onClose}>{TEXT.cancel}</button><button className="primary" disabled={busy}>{R.save}</button></div>
    </form>
  );
}

function RejectForm({ busy, onSave, onClose }: { busy: boolean; onSave: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) onSave(reason.trim()); }}>
      <label className="full">{R.form.reason}<input required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="toolbar end full"><button type="button" onClick={onClose}>{TEXT.cancel}</button><button className="primary" disabled={busy}>{R.reject}</button></div>
    </form>
  );
}

interface Limits { due?: string; deadline: string }
const DAY = 86_400_000;

/** Từ hôm nay tới hạn nộp: làm cách này xong lúc nào, có trước mốc cần xong không. */
function Timeline({ days, due, deadline }: { days: number; due: string; deadline: string }) {
  const total = daysLeft(deadline), limit = daysLeft(due);
  if (total <= 0 || limit <= 0 || limit > total) return null;
  const end = new Date(new Date().setHours(0, 0, 0, 0) + days * DAY);
  const short = (iso: string) => iso.slice(5).split("-").reverse().join("/");
  const done = `${String(end.getDate()).padStart(2, "0")}/${String(end.getMonth() + 1).padStart(2, "0")}`;
  const late = days > limit;
  const at = (n: number) => `${Math.min(100, (n / total) * 100)}%`;
  return (
    <div className={`timeline ${late ? "late" : ""}`}>
      <p className="line small"><b>{R.finish(done)}</b><span>{late ? R.late(short(due)) : R.spare(limit - days, short(due))}</span></p>
      <div aria-hidden="true"><i style={{ width: at(days) }} /><b style={{ left: at(limit) }} /></div>
      <p className="line small muted"><span>{TEXT.today}</span><span>{TEXT.deadline} {short(deadline)}</span></p>
    </div>
  );
}

function Option({ r, act, solve, due, deadline }: { r: Remedy; act: Act; solve: Solve } & Limits) {
  const { busy } = useWorkspace();
  const [open, setOpen] = useState<"edit" | "reject" | null>(null);
  const save = (body: RemedyPatch) => act(() => api.updateRemedy(r.id, body), R.saved).then((error) => { if (!error) setOpen(null); });
  const manual = r.kind === "MANUAL_REVIEW";
  const working = r.status !== "PROPOSED" && r.status !== "REJECTED";
  const direct = r.status !== "REJECTED" ? solve(r) : null;
  const facts = [!manual && R.days(r.lead_time_days), !manual && r.kind !== "USE_EXISTING" && R.cost(r.estimated_cost_vnd),
    r.partner_confirmation && R.partner[r.partner_confirmation], r.owner && R.owner(r.owner), r.status === "REJECTED" && r.reason && R.reason(r.reason)];
  return (
    <div className={`remedy ${r.status === "REJECTED" ? "off" : ""}`}>
      <div className="line"><b>{r.title}</b>
        <span className="toolbar">{r.status !== "PROPOSED" && <Badge tone={r.status === "REJECTED" ? "wait" : "warn"}>{R.status[r.status]}</Badge>}
          {!manual && r.status !== "REJECTED" && <Badge tone={TONE[r.feasibility]}>{R.feasibility[r.feasibility]}</Badge>}</span></div>
      <p className="muted small">{facts.filter(Boolean).join(" · ")}</p>
      {!!r.lead_time_days && due && r.status !== "REJECTED" && <Timeline days={r.lead_time_days} due={due} deadline={deadline} />}
      {r.notes.map((n) => <p key={n} className="muted small">{n}</p>)}
      {open === "edit" ? <EditForm r={r} busy={busy} onSave={save} onClose={() => setOpen(null)} />
        : open === "reject" ? <RejectForm busy={busy} onSave={(reason) => save({ status: "REJECTED", reason })} onClose={() => setOpen(null)} />
          : (
            <div className="toolbar">
              {direct && <button className="outline" disabled={busy} onClick={direct.run}>{direct.text}</button>}
              {!direct && r.status === "PROPOSED" && <button className="outline" disabled={busy || r.feasibility === "NOT_FEASIBLE"} onClick={() => save({ status: "ACCEPTED_FOR_ACTION" })}>{R.accept}</button>}
              {r.status === "ACCEPTED_FOR_ACTION" && <button disabled={busy} onClick={() => save({ status: "IN_PROGRESS" })}>{R.start}</button>}
              {r.status !== "REJECTED" && <button disabled={busy} onClick={() => setOpen("edit")}>{R.edit}</button>}
              {r.status !== "PROPOSED" && <button disabled={busy} onClick={() => save({ status: "PROPOSED" })}>{R.undo}</button>}
              {!working && r.status !== "REJECTED" && <button disabled={busy} onClick={() => setOpen("reject")}>{R.reject}</button>}
            </div>
          )}
    </div>
  );
}

/** Phương án tốt nhất hiện ngay, các phương án khác nằm trong phần mở rộng. */
export function RemedyList({ options, act, solve, ...limits }: { options: Remedy[]; act: Act; solve: Solve } & Limits) {
  // Đang làm cách nào thì cách đó đứng đầu, dù cách khác nhanh hơn.
  const working = options.find((r) => r.status !== "PROPOSED" && r.status !== "REJECTED") ?? options[0];
  const others = options.filter((r) => r !== working);
  return (
    <div className="remedies" aria-label={R.best}>
      <Option key={working.id} r={working} act={act} solve={solve} {...limits} />
      {others.length > 0 && <details><summary>{R.others(others.length)}</summary>{others.map((r) => <Option key={r.id} r={r} act={act} solve={solve} {...limits} />)}</details>}
    </div>
  );
}
