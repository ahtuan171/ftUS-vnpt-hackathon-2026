import { Fragment, useState } from "react";
import { daysLeft, isHighFit, viewOf, type Eligibility, type Opportunity, type Recommendation } from "../decision";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import {
  dmy, Icon, PageHead, Pips, plain, Reasons, RecBadge, resourceText, resourceTone, Score, threshold, VIEW_TONE, worstTone, type Tone,
} from "../ui";

const T = TEXT.opportunities;
const EMPTY = { rec: "", fit: "", eligibility: "", resource: "", due: "" };
type Filters = typeof EMPTY;
const KEYS = Object.keys(EMPTY) as (keyof Filters)[];
const ELIGIBILITY_TONE: Record<Eligibility, Tone> = { eligible: "ok", blocked: "bad", pending: "warn" };

const OPTIONS: Record<keyof Filters, [string, string][]> = {
  rec: (["join", "consider", "skip"] as Recommendation[]).map((r) => [r, TEXT.recommendation[r]]),
  fit: [["full", T.fit.full], ["part", T.fit.part]],
  eligibility: Object.entries(T.eligibility),
  resource: [["yes", TEXT.dim.enough], ["no", TEXT.dim.short]],
  due: [7, 14, 30].map((n) => [String(n), T.due(n)]),
};

const matches = (o: Opportunity, f: Filters, query: string) => {
  const left = daysLeft(o.tender.deadline);
  return plain(`${o.tender.id} ${o.tender.name}`).includes(plain(query.trim()))
    && (!f.rec || o.recommendation === f.rec)
    && (!f.fit || (f.fit === "full") === isHighFit(o))
    && (!f.eligibility || o.eligibility === f.eligibility)
    && (!f.resource || o.feasible === (f.resource === "yes"))
    && (!f.due || (left >= 0 && left <= Number(f.due)));
};

const ratio = (t: { met: number; total: number }) => (t.total ? t.met / t.total : 0);
const SORT = {
  name: (o: Opportunity) => o.tender.id,
  due: (o: Opportunity) => o.tender.deadline,
  fit: (o: Opportunity) => ratio(o.fit),
  mandatory: (o: Opportunity) => ratio(o.mandatory),
};
type SortKey = keyof typeof SORT;

const TYPES = ["legal", "certificate", "financial", "experience", "technical"];

/** Đặt các gói cạnh nhau theo từng điều kiện, để thấy gói nào đòi hỏi cao hơn. */
function Comparison({ list }: { list: Opportunity[] }) {
  const { company } = useWorkspace();
  const all = list.flatMap((o) => o.rows);
  const types = [...new Set([...TYPES, ...all.map((r) => r.requirement.type)])];
  return (
    <section className="panel">
      <div className="panel-title"><h2>{T.compare}</h2><p className="muted">{T.compareNote}</p></div>
      <div className="scroll">
        <table className="matrix compare">
          <thead><tr><th>{TEXT.requirement}</th>{list.map((o) => <th key={o.tender.id}><b>{o.tender.id}</b> {o.tender.name}</th>)}<th>{T.company}</th></tr></thead>
          {types.map((type) => {
            const attributes = [...new Set(all.filter((r) => r.requirement.type === type).map((r) => r.requirement.attribute))];
            return attributes.length > 0 && (
              <tbody key={type}>
                <tr className="group"><th colSpan={list.length + 2} scope="rowgroup">{TEXT.type[type] ?? type}</th></tr>
                {attributes.map((attribute) => {
                  const own = company.evidence.find((e) => e.id === all.find((r) => r.requirement.attribute === attribute && r.evidence)?.evidence?.id);
                  return (
                    <tr key={attribute}>
                      <th scope="row">{TEXT.attribute[attribute] ?? attribute}</th>
                      {list.map((o) => {
                        const row = o.rows.find((r) => r.requirement.attribute === attribute);
                        if (!row) return <td key={o.tender.id} className="muted">{TEXT.overview.none}</td>;
                        const view = viewOf(row);
                        return (
                          <td key={o.tender.id}>
                            <a className={`tone ${VIEW_TONE[view]}`} href={`#/analysis/${o.tender.id}/${row.requirement.id}`} title={TEXT.view[view]}>
                              <Icon name={VIEW_TONE[view]} size={16} /><span className="sr">{TEXT.view[view]}, </span><span className="need">{threshold(row.requirement)}</span>
                            </a>
                            {!row.requirement.mandatory && <span className="muted small block">{TEXT.analysis.optional}</span>}
                          </td>
                        );
                      })}
                      <td>{!own ? <span className="muted">{TEXT.view.MISSING}</span>
                        : own.value !== null ? `${own.value} ${own.unit ?? ""}`
                          : own.valid_until ? TEXT.analysis.validUntil(dmy(own.valid_until)) : own.name}</td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
    </section>
  );
}

export default function Opportunities() {
  const { opportunities } = useWorkspace();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(EMPTY);
  const [sort, setSort] = useState<{ key: SortKey; down: boolean } | null>(null); // null: theo khuyến nghị
  const [open, setOpen] = useState<string | null>(null);
  const rows = opportunities.filter((o) => matches(o, filters, query));
  if (sort) rows.sort((a, b) => {
    const [x, y] = [SORT[sort.key](a), SORT[sort.key](b)];
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
  });
  const applied = KEYS.filter((k) => filters[k]);
  const clear = () => { setQuery(""); setFilters(EMPTY); };

  const head = (key: SortKey, label: string) => {
    const on = sort?.key === key;
    return (
      <th aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}>
        <button className="sort" title={T.sort(label)} onClick={() => setSort(on ? (sort.down ? null : { key, down: true }) : { key, down: false })}>
          {label}<Icon name={on ? (sort.down ? "down" : "up") : "sort"} size={14} />
        </button>
      </th>
    );
  };

  return (
    <>
      <PageHead title={T.title} sub={T.sub}><a className="button" href="#/discover"><Icon name="search" />{T.find}</a><a className="button primary" href="#/new"><Icon name="upload" />{TEXT.nav.new}</a></PageHead>
      <section className="panel filters">
        <label className="search">{T.search}<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        {KEYS.map((key) => (
          <label key={key}>{T.filter[key]}
            <select value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
              <option value="">{T.all}</option>
              {OPTIONS[key].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        ))}
        {applied.length > 0 && (
          <div className="applied">
            {applied.map((k) => {
              const label = `${T.filter[k]}: ${OPTIONS[k].find(([v]) => v === filters[k])?.[1]}`;
              return <button key={k} aria-label={T.remove(label)} onClick={() => setFilters({ ...filters, [k]: "" })}>{label}<Icon name="close" size={14} /></button>;
            })}
            <button className="link" onClick={clear}>{T.clear}</button>
          </div>
        )}
      </section>
      <section className="panel">
        <p className="table-note" aria-live="polite">{T.count(rows.length, opportunities.length, rows.filter(isHighFit).length, rows.filter((o) => o.recommendation === "consider").length)}</p>
        {rows.length === 0 ? (
          <div className="state small"><Icon name="search" size={32} /><p>{T.empty}</p><button className="outline" onClick={clear}>{T.clear}</button></div>
        ) : (
          <div className="scroll">
            <table className="opps">
              <thead><tr>
                {head("name", T.name)}{head("due", T.due2)}{head("fit", TEXT.dim.fit)}{head("mandatory", TEXT.dim.mandatory)}<th>{TEXT.dim.resource}</th><th>{T.filter.rec}</th>
              </tr></thead>
              <tbody>
                {rows.map((o) => {
                  const { id, name, deadline } = o.tender;
                  const shown = open === id;
                  return (
                    <Fragment key={id}>
                      <tr className="row" onClick={(e) => { if (!(e.target as Element).closest("button, a")) location.hash = `#/analysis/${id}`; }}>
                        <td className="name"><a href={`#/analysis/${id}`}>{name}</a><span className="muted small">{id}{o.tender.is_synthetic && `, ${TEXT.synthetic}`}{o.tender.source_url && <>, <a href={o.tender.source_url} target="_blank" rel="noreferrer">{T.source}</a></>}</span></td>
                        <td className="nowrap"><span>{dmy(deadline)}</span><span className="muted small">{TEXT.daysLeft(daysLeft(deadline))}</span></td>
                        <td><span className={`tone ${worstTone(o.fit)}`}><Score tally={o.fit} /></span><Pips tally={o.fit} /></td>
                        <td><span className={`tone ${worstTone(o.mandatory)}`}><Score tally={o.mandatory} /></span><Pips tally={o.mandatory} />
                          <span className={`small tone ${ELIGIBILITY_TONE[o.eligibility]}`}>{T.eligibility[o.eligibility]}</span></td>
                        <td><span className={`tone ${resourceTone(o)}`}><Icon name={resourceTone(o)} size={16} />{resourceText(o)}</span></td>
                        <td><RecBadge value={o.recommendation} />
                          <button className="link small" aria-expanded={shown} aria-label={`${shown ? T.hide : T.show}, ${id}`} onClick={() => setOpen(shown ? null : id)}>{shown ? T.hide : T.show}</button></td>
                      </tr>
                      {shown && <tr className="quick"><td colSpan={6}><h4>{T.reasons(id)}</h4><Reasons o={o} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {rows.length > 1 && <Comparison list={rows} />}
      <p className="muted small">{T.missing}</p>
    </>
  );
}
