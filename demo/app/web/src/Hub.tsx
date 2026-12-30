import { useContext, type ReactNode } from "react";
import { api } from "./api";
import { OpenAssistContext, useWorkspace } from "./store";
import { TEXT } from "./text";
import { Icon, PageHead, useLoad } from "./ui";

type OppTab = keyof typeof TEXT.opps.tabs;
const OPP_HREF: Record<OppTab, string> = { mine: "#/mine", discover: "#/discover", plan: "#/portfolio/plan" };

/** Đầu trang chung của ba trang trong Cơ hội thầu. */
export function OppHead({ tab, children }: { tab: OppTab; children?: ReactNode }) {
  const { tenders } = useWorkspace();
  const T = TEXT.opps;
  return (
    <>
      <PageHead title={TEXT.nav.opps} sub={T.sub}>{children ?? <a className="button primary" href="#/discover"><Icon name="search" />{T.find}</a>}</PageHead>
      <nav className="segments tabs" aria-label={TEXT.nav.opps}>{(Object.keys(OPP_HREF) as OppTab[]).map((k) => (
        <a key={k} href={OPP_HREF[k]} aria-current={k === tab ? "page" : undefined}>{k === "mine" ? T.tabs.mine(tenders.length) : T.tabs[k]}</a>))}</nav>
    </>
  );
}

type SpaceStep = keyof typeof TEXT.space.steps;
const SPACE_HREF: Record<SpaceStep, string> = { shared: "#/portfolio/shared", work: "#/portfolio/work", bid: "#/bid" };

/** Đầu trang chung của Không gian dự thầu: đang ở bước nào trong ba bước. */
export function SpaceHead({ step }: { step: SpaceStep }) {
  const { opportunities } = useWorkspace();
  const T = TEXT.space;
  const work = useLoad(api.work, [opportunities]).data;
  const done: Record<SpaceStep, boolean> = { shared: !!work && !work.stale, work: !!work && work.jobs.every((j) => j.status === "VERIFIED"), bid: false };
  return (
    <div className="line space-head">
      <ol className="space-steps" aria-label={T.label}>{(Object.keys(SPACE_HREF) as SpaceStep[]).map((k, i) => (
        <li key={k}><a href={SPACE_HREF[k]} className={done[k] ? "done" : k !== "shared" && !work ? "later" : ""} aria-current={k === step ? "step" : undefined}><span className="step-no">{done[k] && k !== step ? <Icon name="ok" size={16} /> : i + 1}</span>{T.steps[k]}</a></li>
      ))}</ol>
      <a className="text-link" href="#/portfolio/plan"><Icon name="back" />{T.optimize}</a>
    </div>
  );
}

/** Thanh cuối trang: đang có gì và nút duy nhất sang bước sau. Trên máy tính, nút mở trợ lý nằm luôn trong thanh này. */
export function FootBar({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) {
  const openAssist = useContext(OpenAssistContext);
  return (
    <section className="glass foot-bar"><div><b>{title}</b>{note && <p className="muted small">{note}</p>}</div>
      <div className="toolbar">{children}<button className="foot-ask" title={TEXT.assist.name} aria-label={TEXT.assist.name} onClick={() => openAssist()}><Icon name="spark" size={20} /></button></div></section>
  );
}
