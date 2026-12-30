import { useEffect, useState } from "react";
import { OpenAssistContext, OpenSourceContext, useWorkspaceState, WorkspaceContext, type SourceRef } from "./store";
import SourceView from "./SourceView";
import { TEXT } from "./text";
import { Confirm, Dialog, ErrorNote, hue, Icon, shortCompany, type IconName } from "./ui";
import { Sheet, TenderPanel, type TenderTab } from "./Panel";
import { TenderBar } from "./StepBar";
import { tenderHref, type StepKey } from "./steps";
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
import Assist, { type AssistContext, type AssistStep, type Scope } from "./Assist";
import Knowledge from "./pages/Knowledge";

type Menu = keyof typeof TEXT.nav;
const MENU: Record<Menu, IconName> = { home: "home", opps: "search", work: "layers", company: "company" };
const HOME: Record<Menu, string> = { home: "#/todo", opps: "#/mine", work: "#/portfolio", company: "#/company" };

/** Mỗi trang thuộc một mục menu. Trang có `step` nằm trong một gói thầu; trang có `drawer` mở thành khung bên phải, trang đang xem ở phía sau giữ nguyên. */
const PAGES = {
  todo: { menu: "home" }, impact: { menu: "home" }, discover: { menu: "opps" }, mine: { menu: "opps" }, company: { menu: "company" }, staff: { menu: "company" }, products: { menu: "company" }, knowledge: { menu: "company" },
  portfolio: { menu: "work" }, bid: { menu: "work" },
  run: { menu: "opps", step: "upload", drawer: "new" }, new: { menu: "opps", step: "upload", drawer: "new" }, confirm: { menu: "opps", step: "confirm", drawer: "confirm" },
  fix: { menu: "opps", step: "fix", drawer: "fix" }, decide: { menu: "opps", step: "decide", drawer: "decide" },
  resources: { menu: "opps", step: "resources" }, report: { menu: "opps", step: "decide" },
} satisfies Record<string, { menu: Menu; step?: StepKey; drawer?: TenderTab }>;
type Page = keyof typeof PAGES;
const info = (page: Page): { menu: Menu; step?: StepKey; drawer?: TenderTab } => PAGES[page];
const OLD: Record<string, Page> = { overview: "todo", opportunities: "mine", analysis: "confirm", copilot: "decide" }; // liên kết cũ vẫn mở được

const SCOPE: Partial<Record<Page, Scope>> = { todo: "home", impact: "home", mine: "opps", discover: "discover", portfolio: "work", company: "company", staff: "company", products: "company", knowledge: "company" };
const PAGE_NAME: Partial<Record<Page, string>> = { company: TEXT.company.title, staff: TEXT.company.staffTitle, products: TEXT.company.productsTitle, knowledge: TEXT.knowledge.title, discover: TEXT.opps.find };

/** Mỗi lần mở web, Copilot mở sẵn trên màn rộng. Màn hẹp chỉ mở khi bấm vì khung sẽ che nội dung. */
const WIDE = "(min-width: 1101px)";

interface Route { page: Page; id?: string; sub?: string; hash: string }

/** Đường dẫn dạng #/confirm/T2/T2-R03, để nút quay lại của trình duyệt hoạt động. `base` là trang nằm sau khung gói thầu. */
function useRoute() {
  const read = (): Route => {
    const [name, id, sub] = location.hash.replace(/^#\//, "").split("/");
    return { page: OLD[name] ?? ((name in PAGES ? name : "todo") as Page), id, sub, hash: location.hash };
  };
  const [routes, setRoutes] = useState(() => {
    const route = read();
    return { route, base: info(route.page).drawer ? { page: "mine" as Page, hash: "#/mine" } as Route : route };
  });
  useEffect(() => {
    const update = () => { const route = read(); setRoutes((r) => ({ route, base: info(route.page).drawer ? r.base : route })); };
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return routes;
}

export default function App() {
  const { route, base } = useRoute();
  const { page, id, sub } = base;
  const drawer = info(route.page).drawer;
  const { workspace, error, reload, reset, toast } = useWorkspaceState();
  const [resetError, setResetError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assist, setAssist] = useState(() => matchMedia(WIDE).matches);
  const [question, setQuestion] = useState<string | null>(null);
  const [source, setSource] = useState<SourceRef | null>(null);
  const openAssist = (q?: string) => { setAssist(true); if (q) setQuestion(q); };
  const [finding, setFinding] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [lastTender, setLastTender] = useState<string | undefined>();
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setFinding(true); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const menu: Menu = page === "portfolio" && id === "plan" ? "opps" : info(page).menu;
  const step = info(route.page).step;
  const adding = route.page === "new" && !route.id;
  // Trang tiến trình mang mã lần chạy, nên tra ra gói của lần chạy đó.
  const tenderId = route.page === "run" ? workspace?.runs.find((r) => r.id === route.id)?.tender_id : step ? route.id : undefined;
  useEffect(() => { if (tenderId) setLastTender(tenderId); }, [tenderId]);
  useEffect(() => { scrollTo(0, 0); }, [page, id, sub]); // mở hay đóng khung gói thầu thì trang phía sau đứng yên
  useEffect(() => { setMenuOpen(false); setFinding(false); setSource(null); document.title = `${tenderId ? `${tenderId} · ` : ""}${TEXT.nav[menu]} · ${TEXT.brand}`; }, [route.hash, tenderId]);
  const close = () => location.replace(base.hash || "#/todo");
  // Mở trang của gói mà không kèm mã thì dùng gói vừa xem.
  const wanted = tenderId || lastTender;
  const list = workspace?.opportunities ?? [];
  const o = step === undefined || adding ? undefined : wanted ? list.find((x) => x.tender.id === wanted) : list[0];

  const followed = [...list].sort((a, b) => a.tender.id.localeCompare(b.tender.id, undefined, { numeric: true }));
  const openId = o?.tender.id ?? (page === "bid" ? bidTender(list, id)?.tender.id : undefined);
  const assistStep: AssistStep = route.page !== "report" && o && step ? step : page === "discover" ? "find" : page === "bid" ? "bid" : "general";
  const assistFor = o ?? (page === "bid" ? bidTender(list, id) : undefined);
  const inTender = Boolean(o && step);
  const context: AssistContext = {
    step: assistStep, o: assistFor, requirementId: route.page === "confirm" ? route.sub : undefined,
    scope: inTender ? "tender" : page === "bid" && assistFor ? "bid" : page === "portfolio" && id === "plan" ? "opps" : SCOPE[page] ?? "home",
    page: inTender ? (drawer ? TEXT.panel.tabs[drawer] : page === "report" ? TEXT.report.title : TEXT.panel.resources)
      : page === "bid" ? TEXT.space.steps.bid : page === "portfolio" ? (id === "plan" ? TEXT.opps.tabs.plan : id === "work" ? TEXT.space.steps.work : TEXT.space.steps.shared) : PAGE_NAME[page] ?? TEXT.nav[menu],
  };
  // Khung chi tiết nằm ở body nên cần biết Copilot chiếm bao nhiêu bên phải.
  const docked = workspace ? (assist ? "open" : "rail") : "none";
  useEffect(() => { document.body.dataset.copilot = docked; }, [docked]);

  return (
    <div className={`shell copilot-${docked} ${collapsed ? "collapsed" : ""} ${menuOpen ? "menu-open" : ""}`}>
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
          {followed.map((x) => <a key={x.tender.id} className="nav" href={tenderHref(x.tender.id)} title={x.tender.name} aria-current={x.tender.id === openId ? "true" : undefined}><i className={`dot c${hue(x.tender.id)}`} /><span>{x.tender.id} · {TEXT.shortName[x.tender.name] ?? x.tender.name}</span></a>)}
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
            <WorkspaceContext value={workspace}><OpenAssistContext value={openAssist}><OpenSourceContext value={setSource}>
              {o && !drawer && <TenderBar o={o} />}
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
              {!drawer && step && (o ? (page === "resources" ? <Resources key={o.tender.id} o={o} /> : <Report key={o.tender.id} id={o.tender.id} kind={sub} />)
                : <section className="panel state small"><Icon name="search" size={32} /><p>{TEXT.noTender}</p><a className="button primary" href="#/mine">{TEXT.mine.title}</a></section>)}
              </div>
              {drawer && (adding ? <Sheet title={TEXT.create.newTitle} onClose={close}><NewTender onCancel={close} /></Sheet>
                : o ? (
                  <TenderPanel key={o.tender.id} o={o} tab={drawer} running={route.page === "run"} onClose={close}>
                    {route.page === "run" && <RunView key={route.id} id={route.id} />}
                    {route.page === "new" && <UploadStep o={o} />}
                    {route.page === "confirm" && <ConfirmStep o={o} requirementId={route.sub} />}
                    {route.page === "fix" && <Fix o={o} />}
                    {route.page === "decide" && <Decide o={o} />}
                  </TenderPanel>
                ) : <Sheet title={TEXT.panel.label} onClose={close}><p>{TEXT.noTender}</p></Sheet>)}
              {source && <SourceView key={source.kind + source.id} source={source} onClose={() => setSource(null)} />}
              {finding && <Find onClose={() => setFinding(false)} />}
            </OpenSourceContext></OpenAssistContext></WorkspaceContext>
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
      {workspace && <WorkspaceContext value={workspace}><OpenAssistContext value={openAssist}><OpenSourceContext value={setSource}>
        {assist ? <Assist context={context} pending={question} onTaken={() => setQuestion(null)} onClose={() => setAssist(false)} />
          : <button className="copilot-launch no-print" aria-label={TEXT.assist.open} title={TEXT.assist.open} aria-expanded={false} onClick={() => openAssist()}><Icon name="spark" size={20} /><span>{TEXT.assist.ask}</span></button>}
      </OpenSourceContext></OpenAssistContext></WorkspaceContext>}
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
