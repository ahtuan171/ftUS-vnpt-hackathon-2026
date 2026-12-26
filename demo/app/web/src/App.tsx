import { Fragment, useEffect, useState } from "react";
import { OpenAssistContext, useWorkspaceState, WorkspaceContext } from "./store";
import { TEXT } from "./text";
import { Confirm, Dialog, ErrorNote, hue, Icon, shortCompany, type IconName } from "./ui";
import { TenderBar } from "./StepBar";
import { nextStep, stepHref, type StepKey } from "./steps";
import Find from "./Find";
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
import Knowledge from "./pages/Knowledge";

type Menu = keyof typeof TEXT.nav;
const MENU: Record<Menu, IconName> = { home: "home", opps: "search", work: "layers", company: "company" };
const HOME: Record<Menu, string> = { home: "#/todo", opps: "#/mine", work: "#/portfolio", company: "#/company" };

/** Mỗi trang thuộc một mục menu. Trang có `step` nằm trong một gói thầu và hiện thanh 6 bước; null là trang của gói nhưng không thuộc bước nào. */
const PAGES = {
  todo: { menu: "home" }, impact: { menu: "home" }, discover: { menu: "opps" }, mine: { menu: "opps" }, company: { menu: "company" }, staff: { menu: "company" }, products: { menu: "company" }, knowledge: { menu: "company" },
  portfolio: { menu: "work" }, bid: { menu: "work" },
  run: { menu: "opps" },
  new: { menu: "opps", step: "upload" }, confirm: { menu: "opps", step: "confirm" }, fix: { menu: "opps", step: "fix" },
  resources: { menu: "opps", step: "resources" }, decide: { menu: "opps", step: "decide" }, report: { menu: "opps", step: "decide" },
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

export default function App() {
  const { page, id, sub, tenderId } = useRoute();
  const { workspace, error, reload, reset, toast } = useWorkspaceState();
  const [resetError, setResetError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assist, setAssist] = useState(false);
  const [finding, setFinding] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [lastTender, setLastTender] = useState<string | undefined>(tenderId);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setFinding(true); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  useEffect(() => { if (tenderId) setLastTender(tenderId); }, [tenderId]);
  useEffect(() => {
    setMenuOpen(false);
    scrollTo(0, 0);
    document.title = `${tenderId ? `${tenderId} · ` : ""}${TEXT.nav[page === "portfolio" && id === "plan" ? "opps" : PAGES[page].menu]} · ${TEXT.brand}`;
  }, [page, id, sub]);

  const menu: Menu = page === "portfolio" && id === "plan" ? "opps" : PAGES[page].menu;
  const step = stepOf(page);
  const adding = page === "new" && !id;
  // Mở trang của gói mà không kèm mã thì dùng gói vừa xem.
  const wanted = tenderId || lastTender;
  const list = workspace?.opportunities ?? [];
  const o = step === undefined || adding ? undefined : wanted ? list.find((x) => x.tender.id === wanted) : list[0];

  const followed = [...list].sort((a, b) => a.tender.id.localeCompare(b.tender.id, undefined, { numeric: true }));
  const openId = page === "bid" ? bidTender(list, id)?.tender.id : o?.tender.id;
  const assistStep: AssistStep = page === "discover" ? "find" : page === "bid" ? "bid" : page !== "report" && o && step ? step : "general";
  const assistFor = page === "bid" ? bidTender(list, id) : o;

  return (
    <div className={`shell ${collapsed ? "collapsed" : ""} ${menuOpen ? "menu-open" : ""}`}>
      <aside className="side no-print">
        <a className="brand" href="#/todo"><Icon name="layers" size={24} /><strong>{TEXT.brand}</strong></a>
        <button className="ghost menu" aria-expanded={menuOpen} aria-label={TEXT.menu} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} size={22} /></button>
        <button className="finder" title={TEXT.find.open} aria-label={TEXT.find.open} onClick={() => setFinding(true)}><Icon name="search" size={16} /><span>{TEXT.find.open}</span><kbd>Ctrl K</kbd></button>
        <nav aria-label={TEXT.mainNav}>
          {(Object.keys(MENU) as Menu[]).map((key) => (
            <a key={key} className="nav" href={HOME[key]} title={TEXT.nav[key]} aria-current={key === menu ? "page" : undefined}><Icon name={MENU[key]} /><span>{TEXT.nav[key]}</span></a>
          ))}
        </nav>
        {followed.length > 0 && <nav className="tree" aria-label={TEXT.following}>
          <p className="nav-label">{TEXT.following}</p>
          {followed.map((x) => <a key={x.tender.id} className="nav" href={stepHref(nextStep(x) ?? "decide", x.tender.id)} title={x.tender.name} aria-current={x.tender.id === openId ? "true" : undefined}><i className={`dot c${hue(x.tender.id)}`} /><span>{x.tender.id} · {TEXT.shortName[x.tender.name] ?? x.tender.name}</span></a>)}
        </nav>}
        <div className="side-foot">
          <div className="side-tools">
            <button className="ghost" title={TEXT.how.open} aria-label={TEXT.how.open} onClick={() => setExplaining(true)}><Icon name="flow" /></button>
            <button className="ghost" title={TEXT.reset} aria-label={TEXT.reset} onClick={() => setAsking(true)}><Icon name="reset" /></button>
            <button className="ghost collapse" title={collapsed ? TEXT.expand : TEXT.collapse} aria-label={collapsed ? TEXT.expand : TEXT.collapse} onClick={() => setCollapsed(!collapsed)}><Icon name={collapsed ? "expand" : "collapse"} /></button>
          </div>
          {workspace && <label className="team" title={TEXT.as}><i className="avatar" aria-hidden="true">{workspace.who}</i><span><b>{shortCompany(workspace.company.name)}</b><small>{TEXT.roleOf(workspace.staff.find((x) => x.id === workspace.who)?.role ?? "")}</small></span><Icon name="sort" size={15} />
            <select aria-label={TEXT.as} value={workspace.who} onChange={(e) => workspace.setWho(e.target.value)}>{workspace.staff.map((x) => <option key={x.id} value={x.id}>{x.id}, {x.role}</option>)}</select></label>}
          <p className="prototype">{TEXT.prototype}</p>
        </div>
      </aside>
      <div className="content">
        <main>
          <ErrorNote message={(workspace && error) || resetError || workspace?.planError || null} />
          {workspace ? (
            <WorkspaceContext value={workspace}><OpenAssistContext value={() => setAssist(true)}>
              {o && <TenderBar o={o} viewing={step ?? null} />}
              <div className="stack">
              {(page === "todo" || page === "impact") && <Todo key={page} showImpact={page === "impact"} />}
              {page === "discover" && <Discover />}
              {page === "mine" && <Mine />}
              {page === "company" && <Company id={id} />}
              {page === "staff" && <Staff />}
              {page === "products" && <Products />}
              {page === "knowledge" && <Knowledge />}
              {page === "portfolio" && <Portfolio tab={id} focus={sub} />}
              {page === "bid" && <Bid id={id} tab={sub} />}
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
                <section className="panel state small"><Icon name="search" size={32} /><p>{TEXT.noTender}</p><a className="button primary" href="#/mine">{TEXT.mine.title}</a></section>
              )}
              </div>
              {assist && <Assist key={`${assistStep}-${assistFor?.tender.id}`} step={assistStep} o={assistStep === "general" ? undefined : assistFor} requirementId={page === "confirm" ? sub : undefined} onClose={() => setAssist(false)} />}
              <button className="chat-launch glass no-print" aria-label={TEXT.assist.name} aria-expanded={assist} aria-controls="assist" onClick={() => setAssist(!assist)}><Icon name={assist ? "close" : "chat"} size={20} /><span>{TEXT.assist.ask}</span></button>
              {finding && <Find onClose={() => setFinding(false)} />}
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
      {explaining && (
        <Dialog title={TEXT.how.open} onClose={() => setExplaining(false)}>
          <ol className="how">{TEXT.how.steps.map(([name, text], i) => <li key={name}><span className="step-no">{i + 1}</span><div><b>{name}</b><p className="muted">{text}</p></div></li>)}</ol>
          <p className="muted small"><b>{TEXT.how.scopeTitle}.</b> {TEXT.how.scope}</p>
        </Dialog>
      )}
      {asking && <Confirm title={TEXT.resetAsk} body={TEXT.resetBody} action={TEXT.reset}
        onConfirm={() => reset().then(setResetError)} onClose={() => setAsking(false)} />}
    </div>
  );
}
