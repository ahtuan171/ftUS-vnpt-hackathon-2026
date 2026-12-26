import { Fragment, useEffect, useState } from "react";
import { OpenAssistContext, useWorkspaceState, WorkspaceContext } from "./store";
import { TEXT } from "./text";
import { Confirm, ErrorNote, Icon, type IconName } from "./ui";
import { TenderBar } from "./StepBar";
import type { StepKey } from "./steps";
import Todo from "./pages/Todo";
import Discover from "./pages/Discover";
import Mine from "./pages/Mine";
import NewTender from "./pages/NewTender";
import UploadStep from "./pages/UploadStep";
import RunView from "./pages/RunView";
import ConfirmStep from "./pages/Confirm";
import Fix from "./pages/Fix";
import Resources from "./pages/Resources";
import Decide from "./pages/Decide";
import Report from "./pages/Report";
import Company from "./pages/Company";
import Products from "./pages/Products";
import Staff from "./pages/Staff";
import Portfolio from "./pages/Portfolio";
import Bid, { bidTender } from "./pages/Bid";
import Assist, { type AssistStep } from "./Assist";
import Impact from "./pages/Impact";
import Knowledge from "./pages/Knowledge";

type Menu = keyof typeof TEXT.nav;
const MENU: Record<Menu, IconName> = { todo: "home", discover: "search", mine: "target", portfolio: "optimize", bid: "document", company: "company", impact: "verified" };

/** Mỗi trang thuộc một mục menu. Trang có `step` nằm trong một gói thầu và hiện thanh 6 bước; null là trang của gói nhưng không thuộc bước nào. */
const PAGES = {
  todo: { menu: "todo" }, discover: { menu: "discover" }, mine: { menu: "mine" }, company: { menu: "company" }, staff: { menu: "company" }, products: { menu: "company" }, knowledge: { menu: "company" },
  portfolio: { menu: "portfolio" }, bid: { menu: "bid" }, impact: { menu: "impact" },
  run: { menu: "mine" },
  new: { menu: "mine", step: "upload" }, confirm: { menu: "mine", step: "confirm" }, fix: { menu: "mine", step: "fix" },
  resources: { menu: "mine", step: "resources" }, decide: { menu: "mine", step: "decide" }, report: { menu: "mine", step: "decide" },
} satisfies Record<string, { menu: Menu; step?: StepKey | null }>;
type Page = keyof typeof PAGES;
const stepOf = (page: Page) => ("step" in PAGES[page] ? (PAGES[page] as { step: StepKey | null }).step : undefined);
const OLD: Record<string, Page> = { overview: "todo", opportunities: "mine", analysis: "confirm", copilot: "decide" }; // liên kết cũ vẫn mở được

/** Đường dẫn dạng #/confirm/T2/T2-R03, để nút quay lại của trình duyệt hoạt động. */
function useRoute() {
  const read = () => {
    const [name, id, sub] = location.hash.replace(/^#\//, "").split("/");
    const page = OLD[name] ?? ((name in PAGES ? name : "todo") as Page);
    return { page, id, sub, tenderId: stepOf(page) !== undefined ? id : undefined };
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
}

const isWide = () => matchMedia("(min-width: 1281px)").matches; // đủ chỗ đặt khung trợ lý cạnh nội dung

export default function App() {
  const { page, id, sub, tenderId } = useRoute();
  const { workspace, error, reload, reset, toast } = useWorkspaceState();
  const [resetError, setResetError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assist, setAssist] = useState(() => isWide() && localStorage.getItem("assist") !== "off");
  const [lastTender, setLastTender] = useState<string | undefined>(tenderId);
  useEffect(() => { if (tenderId) setLastTender(tenderId); }, [tenderId]);
  useEffect(() => {
    setMenuOpen(false);
    if (!isWide()) setAssist(false); // khung phủ lên trang nên phải nhường chỗ khi chuyển trang
    scrollTo(0, 0);
    document.title = `${tenderId ? `${tenderId} · ` : ""}${TEXT.nav[PAGES[page].menu]} · ${TEXT.brand}`;
  }, [page, id, sub]);

  const menu = PAGES[page].menu;
  const step = stepOf(page);
  const adding = page === "new" && !id;
  // Mở trang của gói mà không kèm mã thì dùng gói vừa xem.
  const wanted = tenderId || lastTender;
  const list = workspace?.opportunities ?? [];
  const o = step === undefined || adding ? undefined : wanted ? list.find((x) => x.tender.id === wanted) : list[0];

  const assistStep: AssistStep | null = page === "discover" ? "find" : page === "bid" ? "bid" : page !== "report" && o && step ? step : null;
  const assistFor = page === "bid" ? bidTender(list, id) : o;
  const showAssist = (on: boolean) => { setAssist(on); if (isWide()) localStorage.setItem("assist", on ? "on" : "off"); };

  return (
    <div className={`shell ${collapsed ? "collapsed" : ""} ${menuOpen ? "menu-open" : ""}`}>
      <aside className="side">
        <a className="brand" href="#/todo"><strong>{TEXT.brand}</strong><span>{TEXT.tagline}</span></a>
        <button className="ghost menu" aria-expanded={menuOpen} aria-label={TEXT.menu} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} size={22} /></button>
        <nav aria-label={TEXT.mainNav}>
          {(Object.keys(MENU) as Menu[]).map((key) => (
            <a key={key} className="nav" href={`#/${key}`} title={TEXT.nav[key]} aria-current={key === menu ? "page" : undefined}><Icon name={MENU[key]} /><span>{TEXT.nav[key]}</span></a>
          ))}
        </nav>
        <div className="side-foot">
          <button className="ghost" title={TEXT.reset} onClick={() => setAsking(true)}><Icon name="reset" /><span>{TEXT.reset}</span></button>
          <button className="ghost collapse" title={collapsed ? TEXT.expand : TEXT.collapse} aria-label={collapsed ? TEXT.expand : TEXT.collapse} onClick={() => setCollapsed(!collapsed)}>
            <Icon name={collapsed ? "expand" : "collapse"} /><span>{TEXT.collapse}</span>
          </button>
        </div>
      </aside>
      <div className="content">
        <header>
          <nav className="crumbs" aria-label={TEXT.breadcrumb}>
            {o ? <><a href={`#/${menu}`}>{TEXT.nav[menu]}</a><Icon name="next" size={14} /><span aria-current="page">{TEXT.tender(o.tender.id)}</span></>
              : <span aria-current="page">{TEXT.nav[menu]}</span>}
          </nav>
          <span className="toolbar">
            {workspace && assistStep && <button className="assist-toggle" aria-expanded={assist} aria-controls="assist" onClick={() => showAssist(!assist)}><Icon name="spark" />{TEXT.assist.name}</button>}
            <span className="prototype">{TEXT.prototype}</span></span>
        </header>
        <main>
          <ErrorNote message={(workspace && error) || resetError || workspace?.planError || null} />
          {workspace ? (
            <WorkspaceContext value={workspace}><OpenAssistContext value={() => showAssist(true)}>
              {o && <TenderBar o={o} viewing={step ?? null} />}
              <div className={assistStep && assist ? "assist-grid" : ""}><div className="stack">
              {page === "todo" && <Todo />}
              {page === "discover" && <Discover />}
              {page === "mine" && <Mine />}
              {page === "company" && <Company id={id} />}
              {page === "staff" && <Staff />}
              {page === "products" && <Products />}
              {page === "knowledge" && <Knowledge />}
              {page === "portfolio" && <Portfolio tab={id} focus={sub} />}
              {page === "bid" && <Bid id={id} tab={sub} />}
              {page === "impact" && <Impact />}
              {page === "run" && <RunView key={id} id={id} />}
              {adding && <NewTender />}
              {o ? (
                <Fragment key={o.tender.id}>
                  {page === "new" && <UploadStep o={o} />}
                  {page === "confirm" && <ConfirmStep o={o} requirementId={sub} />}
                  {page === "fix" && <Fix o={o} />}
                  {page === "resources" && <Resources o={o} />}
                  {page === "decide" && <Decide o={o} />}
                  {page === "report" && <Report id={o.tender.id} kind={sub} />}
                </Fragment>
              ) : step !== undefined && !adding && (
                <section className="panel state small"><Icon name="search" size={32} /><p>{TEXT.noTender}</p><a className="button primary" href="#/mine">{TEXT.nav.mine}</a></section>
              )}
              </div>
              {assistStep && assist && <Assist key={`${assistStep}-${assistFor?.tender.id}`} step={assistStep} o={assistFor} requirementId={page === "confirm" ? sub : undefined} onClose={() => showAssist(false)} />}
              </div>
            </OpenAssistContext></WorkspaceContext>
          ) : error ? (
            <section className="panel state" role="alert">
              <Icon name="bad" size={36} /><h2>{TEXT.loadFailed}</h2><p>{error}</p>
              <button className="outline" onClick={reload}>{TEXT.retry}</button>
            </section>
          ) : (
            <section aria-busy="true" className="loading">
              <p className="muted">{TEXT.loading}</p>
              {[0, 1, 2].map((i) => <div key={i} className="panel skeleton"><span /><span /><span /></div>)}
            </section>
          )}
        </main>
      </div>
      <div role="status" className={toast ? "toast on" : "toast"}>{toast && <><Icon name="ok" />{toast.text}</>}</div>
      {asking && <Confirm title={TEXT.resetAsk} body={TEXT.resetBody} action={TEXT.reset}
        onConfirm={() => reset().then(setResetError)} onClose={() => setAsking(false)} />}
    </div>
  );
}
