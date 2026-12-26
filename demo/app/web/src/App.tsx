import { useEffect, useState } from "react";
import { useWorkspaceState, WorkspaceContext } from "./store";
import { TEXT } from "./text";
import { Confirm, ErrorNote, Icon, type IconName } from "./ui";
import Overview from "./pages/Overview";
import Discover from "./pages/Discover";
import Opportunities from "./pages/Opportunities";
import Analysis from "./pages/Analysis";
import Resources from "./pages/Resources";
import Company from "./pages/Company";
import Staff from "./pages/Staff";
import NewAnalysis from "./pages/NewAnalysis";
import RunView from "./pages/RunView";
import Copilot from "./pages/Copilot";
import Report from "./pages/Report";

const PAGES = {
  overview: { icon: "home", group: "work" },
  discover: { icon: "search", group: "work" },
  opportunities: { icon: "target", group: "work" },
  analysis: { icon: "document", group: "work" },
  resources: { icon: "optimize", group: "work" },
  copilot: { icon: "spark", group: "work" },
  company: { icon: "vault", group: "data" },
  staff: { icon: "people", group: "data" },
  // Ba trang mở từ nút, không nằm trong menu.
  new: { icon: "upload", group: "work", hidden: true },
  run: { icon: "wait", group: "work", hidden: true },
  report: { icon: "download", group: "work", hidden: true },
} satisfies Record<string, { icon: IconName; group: keyof typeof TEXT.navGroup; hidden?: boolean }>;
type Page = keyof typeof PAGES;
const GROUPS = Object.keys(TEXT.navGroup) as (keyof typeof TEXT.navGroup)[];

const OF_TENDER: Page[] = ["analysis", "copilot", "report", "new"]; // trang có mã gói trong đường dẫn

/** Đường dẫn dạng #/analysis/T2/T2-R03, để nút quay lại của trình duyệt hoạt động. */
function useRoute() {
  const read = () => {
    const [name, id, sub] = location.hash.replace(/^#\//, "").split("/");
    const page = (name in PAGES ? name : "overview") as Page;
    return { page, id, sub, tenderId: OF_TENDER.includes(page) ? id : undefined };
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
  const [lastTender, setLastTender] = useState<string | undefined>(tenderId);
  useEffect(() => { if (tenderId) setLastTender(tenderId); }, [tenderId]);
  useEffect(() => {
    setMenuOpen(false);
    if (page !== "analysis" || !sub) scrollTo(0, 0);
    document.title = `${TEXT.nav[page]} · ${TEXT.brand}`;
  }, [page, id, sub]);

  const ids = workspace?.opportunities.map((o) => o.tender.id) ?? [];
  // Mở thẳng trang phân tích thì ưu tiên gói vừa xem, sau đó gói đang có vấn đề.
  const current = [tenderId, lastTender].find((id) => id && ids.includes(id))
    ?? workspace?.opportunities.find((o) => o.criticalCount > 0)?.tender.id ?? ids[0];

  return (
    <div className={`shell ${collapsed ? "collapsed" : ""} ${menuOpen ? "menu-open" : ""}`}>
      <aside className="side">
        <a className="brand" href="#/overview"><strong>{TEXT.brand}</strong><span>{TEXT.tagline}</span></a>
        <button className="ghost menu" aria-expanded={menuOpen} aria-label={TEXT.menu} onClick={() => setMenuOpen(!menuOpen)}><Icon name={menuOpen ? "close" : "menu"} size={22} /></button>
        <nav aria-label={TEXT.mainNav}>
          <a className="button primary new" href="#/new" title={TEXT.nav.new} aria-current={page === "new" ? "page" : undefined}><Icon name="spark" /><span>{TEXT.nav.new}</span></a>
          {GROUPS.map((g) => (
            <div key={g} role="group" aria-label={TEXT.navGroup[g]}>
              <p className="nav-group">{TEXT.navGroup[g]}</p>
              {(Object.keys(PAGES) as Page[]).filter((key) => PAGES[key].group === g && !("hidden" in PAGES[key])).map((key) => (
                <a key={key} className="nav" href={`#/${key}`} title={TEXT.nav[key]} aria-current={key === page ? "page" : undefined}>
                  <Icon name={PAGES[key].icon} /><span>{TEXT.nav[key]}</span>
                </a>
              ))}
            </div>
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
            {page === "analysis" || page === "report"
              ? <><a href="#/opportunities">{TEXT.analysis.back}</a><Icon name="next" size={14} /><span aria-current="page">{TEXT.nav[page]}{current && ` ${current}`}</span></>
              : <><span>{TEXT.navGroup[PAGES[page].group]}</span><Icon name="next" size={14} /><span aria-current="page">{TEXT.nav[page]}</span></>}
          </nav>
          <span className="prototype">{TEXT.prototype}</span>
        </header>
        <main>
          <ErrorNote message={(workspace && error) || resetError || workspace?.planError || null} />
          {workspace && current ? (
            <WorkspaceContext value={workspace}>
              {page === "overview" && <Overview />}
              {page === "discover" && <Discover />}
              {page === "opportunities" && <Opportunities />}
              {page === "analysis" && <Analysis key={current} id={current} requirementId={sub} />}
              {page === "resources" && <Resources />}
              {page === "company" && <Company id={id} />}
              {page === "new" && <NewAnalysis key={id} tenderId={tenderId} />}
              {page === "run" && <RunView key={id} id={id} />}
              {page === "copilot" && <Copilot key={current} id={current} requirementId={sub} />}
              {page === "report" && <Report id={current} kind={sub} />}
              {page === "staff" && <Staff />}
            </WorkspaceContext>
          ) : error ? (
            <section className="panel state" role="alert">
              <Icon name="bad" size={36} /><h2>{TEXT.loadFailed}</h2><p>{error}</p>
              <button className="outline" onClick={reload}>{TEXT.retry}</button>
            </section>
          ) : workspace ? (
            <section className="panel state"><Icon name="target" size={36} /><h2>{TEXT.overview.headline(0, 0, 0)}</h2></section>
          ) : (
            <section aria-busy="true" className="loading">
              <p className="muted">{TEXT.loading}</p>
              <div className="kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="panel skeleton"><span /><span /><span /></div>)}</div>
              <div className="panel skeleton tall"><span /><span /><span /></div>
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
