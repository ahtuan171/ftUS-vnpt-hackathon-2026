import { useState } from "react";
import { stepHref, nextStep } from "./steps";
import { useWorkspace } from "./store";
import { TEXT } from "./text";
import { Dialog, Icon, plain, Tid, type IconName } from "./ui";

const T = TEXT.find;
interface Hit { key: string; name: string; note: string; href: string; icon?: IconName; tender?: string }

/** Ô tìm nhanh (Ctrl K): gói thầu, tài liệu công ty và các trang. */
export default function Find({ onClose }: { onClose: () => void }) {
  const { opportunities, company } = useWorkspace();
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const all: Hit[] = [
    ...[...opportunities].sort((a, b) => a.tender.id.localeCompare(b.tender.id, undefined, { numeric: true })).map((o) => ({ key: o.tender.id, tender: o.tender.id, name: o.tender.name, note: T.tender, href: stepHref(nextStep(o) ?? "decide", o.tender.id) })),
    ...T.pages.map(([name, href]) => ({ key: href, name, note: T.page, href, icon: "next" as const })),
    ...company.evidence.map((e) => ({ key: e.id, name: e.name, note: T.document, href: `#/company/${e.id}`, icon: "vault" as const })),
  ];
  const words = plain(text.trim()).split(/\s+/);
  const hits = all.filter((h) => { const s = plain(`${h.tender ?? ""} ${h.name}`); return words.every((w) => s.includes(w)); }).slice(0, 8);
  const open = (h?: Hit) => { if (h) { location.hash = h.href; onClose(); } };
  return (
    <Dialog title={T.title} onClose={onClose}>
      <input type="search" data-focus aria-label={T.title} placeholder={T.placeholder} value={text} onChange={(e) => { setText(e.target.value); setAt(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.min(hits.length - 1, Math.max(0, n + (e.key === "ArrowDown" ? 1 : -1)))); }
          if (e.key === "Enter") { e.preventDefault(); open(hits[at]); }
        }} />
      <ul className="hits">{hits.map((h, i) => (
        <li key={h.key}><a href={h.href} className={i === at ? "on" : ""} onClick={onClose}>{h.tender ? <Tid id={h.tender} /> : <Icon name={h.icon!} />}<span>{h.name}</span><small className="muted">{h.note}</small></a></li>
      ))}</ul>
      {hits.length === 0 && <p className="muted">{T.none}</p>}
    </Dialog>
  );
}
