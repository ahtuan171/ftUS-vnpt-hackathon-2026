import { useContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Opportunity } from "./decision";
import { nextAction, nextStep, stepHref, tenderHref, type StepKey } from "./steps";
import { OpenAssistContext } from "./store";
import { TEXT } from "./text";
import { Badge, Deadline, hours, hue, Icon, QualificationBadge } from "./ui";

let open = 0;

/** Khung chi tiết trượt ra ở bên phải. Trang phía sau giữ nguyên: đóng khung là về đúng chỗ đang làm. */
export function Sheet({ title, cover, foot, onClose, children }: { title: string; cover?: ReactNode; foot?: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const behind = document.querySelectorAll<HTMLElement>(".side, main > .stack");
    const mark = () => { document.body.classList.toggle("has-drawer", open > 0); behind.forEach((e) => { e.inert = open > 0; }); };
    open += 1;
    mark();
    ref.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      // Hộp thoại đang mở thì Esc đóng hộp thoại trước; nhiều khung chồng nhau thì chỉ đóng khung trên cùng.
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]") || [...document.querySelectorAll(".drawer")].at(-1) !== ref.current) return;
      close.current();
    };
    addEventListener("keydown", key);
    return () => { removeEventListener("keydown", key); open -= 1; mark(); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return createPortal(
    <>
      <div className="drawer-back no-print" onClick={onClose} />
      <aside ref={ref} className="drawer no-print" role="dialog" aria-label={title} tabIndex={-1}>
        {cover ?? <header className="drawer-head line"><h2>{title}</h2><button className="square" aria-label={TEXT.close} title={TEXT.close} onClick={onClose}><Icon name="close" /></button></header>}
        <div className="drawer-body stack">{children}</div>
        {foot && <footer className="drawer-foot line">{foot}</footer>}
      </aside>
    </>, document.body);
}

export type TenderTab = "fix" | "confirm" | "new" | "decide";
const TABS: TenderTab[] = ["fix", "confirm", "new", "decide"];
const TAB_OF: Record<StepKey, TenderTab> = { find: "new", upload: "new", confirm: "confirm", fix: "fix", resources: "decide", decide: "decide" };

/** Mọi thông tin của một gói trong một khung: bốn thẻ và một nút cho việc tiếp theo. */
export function TenderPanel({ o, tab, running, onClose, children }: { o: Opportunity; tab: TenderTab; running?: boolean; onClose: () => void; children: ReactNode }) {
  const openAssist = useContext(OpenAssistContext);
  const { tender: t } = o;
  const T = TEXT.panel;
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.closest(".drawer")?.scrollTo(0, 0); }, [tab]);
  const finished = nextStep(o) === null;
  const action = nextAction(o, hours);
  const foot = running ? null
    : finished ? <><p><b>{TEXT.todo.finished}.</b> {T.afterApprove}</p><a className="button primary" href="#/portfolio/plan">{T.toPlan}<Icon name="arrow" /></a></>
      : TAB_OF[action.step] === tab ? null
        : <><p><b>{T.next}:</b> {action.text}</p><a className="button primary" href={stepHref(action.step, t.id)}>{action.button}<Icon name="arrow" /></a></>;
  return (
    <Sheet title={TEXT.tenderTitle(t.id, t.name)} onClose={onClose} foot={foot} cover={
      <header className={`tender-cover c${hue(t.id)}`}>
        <div className="band thin" aria-hidden="true"><i /><i /></div>
        <div className="cover-tools"><button className="ask-pop" onClick={() => openAssist()}><Icon name="spark" />{TEXT.assist.ask}</button><button className="square" aria-label={TEXT.close} title={TEXT.close} onClick={onClose}><Icon name="close" /></button></div>
        <div className="cover-text"><span className="glass badge-tile">{t.id}</span><h2>{t.name}</h2>
          <p className="meta"><Deadline o={o} /><QualificationBadge value={o.qualification} />{finished && <Badge tone="ok">{TEXT.todo.finished}</Badge>}{t.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}</p></div>
      </header>}>
      <div className="drawer-tabs"><nav className="segments soft" aria-label={T.label}>{TABS.map((k) => (
        <a key={k} href={k === "fix" ? tenderHref(t.id) : `#/${k}/${t.id}`} aria-current={k === tab ? "page" : undefined}>{T.tabs[k]}</a>))}</nav></div>
      <div ref={body} className="stack">{children}</div>
    </Sheet>
  );
}
