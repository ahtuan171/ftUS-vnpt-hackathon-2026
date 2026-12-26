import { useState } from "react";
import { api, type Portfolio, type Reuse, type Task } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import type { Opportunity } from "../decision";
import { StepDone, StepHead } from "../StepBar";
import { Badge, ErrorNote, hours, Icon, Num } from "../ui";

const T = TEXT.resources;
const pct = (part: number, whole: number) => `${whole ? (part / whole) * 100 : 0}%`;

function SkillChart({ tasks, staff, capacity, total }: {
  tasks: Task[]; staff: { id: string; skills: string[] }[]; capacity: Record<string, number>; total: number;
}) {
  const skills = [...new Set(tasks.map((t) => t.skill))].map((skill) => {
    const own = tasks.filter((t) => t.skill === skill);
    return {
      skill, name: TEXT.skill[skill] ?? skill,
      separate: own.reduce((n, t) => n + t.minutes * t.tender_ids.length, 0),
      shared: own.reduce((n, t) => n + (t.shared ? t.minutes + t.review_minutes * t.tender_ids.length : t.minutes), 0),
      have: staff.filter((s) => s.skills.includes(skill)).reduce((n, s) => n + capacity[s.id] * 60, 0),
    };
  }).sort((a, b) => (b.separate - b.have) - (a.separate - a.have));
  const max = Math.max(1, ...skills.flatMap((s) => [s.separate, s.shared, s.have])) * 1.03;
  const tight = skills.filter((s) => s.separate > s.have);

  return (
    <section className="panel pad">
      <h2>{T.why}</h2>
      <p className="muted">{T.whyRule}</p>
      <ul className="reasons">
        {tight.length === 0 && <li>{T.noBottleneck}</li>}
        {tight.map((s) => (
          <li key={s.skill}><span className={`tone ${s.shared > s.have ? "bad" : "ok"}`}><Icon name={s.shared > s.have ? "bad" : "ok"} size={18} /></span>
            {T.bottleneck(s.name, hours(s.separate), hours(s.have), hours(s.shared))}</li>
        ))}
      </ul>
      <div className="line chart-head">
        <h3>{T.chart(total)}</h3>
        <div className="legend"><span><i className="k-sep" />{T.separate}</span><span><i className="k-shared" />{T.shared}</span><span><i className="k-cap" />{T.capacity}</span></div>
      </div>
      <div className="skills">
        {skills.map((s) => (
          <div key={s.skill} className="skill">
            <span className="skill-name"><b>{s.name}</b><span className="muted">{T.have(hours(s.have))}</span></span>
            <div className="plot">
              <div className="bar"><i className="k-sep" style={{ width: pct(s.separate, max) }} /></div>
              <div className="bar"><i className="k-shared" style={{ width: pct(s.shared, max) }} /></div>
              <div className="cap" style={{ left: pct(s.have, max) }} title={`${T.capacity}: ${hours(s.have)} ${TEXT.hour}`} />
            </div>
            <div className="values"><span><span className="sr">{T.separate}: </span>{hours(s.separate)}</span><span><span className="sr">{T.shared}: </span>{hours(s.shared)}</span></div>
          </div>
        ))}
      </div>
      <p className="muted small">{T.overlap}</p>
    </section>
  );
}

function Plan({ title, plan, on, onUse }: { title: string; plan: Portfolio; on: boolean; onUse: () => void }) {
  const { planned } = useWorkspace();
  return (
    <article className={`plan ${on ? "on" : ""}`} aria-label={title}>
      <div className="line"><h3>{title}</h3><span>{T.planHours(hours(plan.optimized_minutes), plan.selected.length)}</span></div>
      <ul>
        {planned.map((t) => {
          const e = plan.excluded.find((x) => x.tender_id === t.id);
          return (
            <li key={t.id}><b>{t.id}</b><Badge tone={e ? "bad" : "ok"}>{e ? T.dropped : T.fits}</Badge>
              {e && <span className="muted">{TEXT.why.shortage(e, hours)}</span>}</li>
          );
        })}
      </ul>
      <button className={on ? "" : "outline"} aria-pressed={on} onClick={onUse}>{on && <Icon name="ok" size={18} />}{on ? T.using : T.use}</button>
    </article>
  );
}

function Matrix({ plan }: { plan: Portfolio }) {
  const { staff } = useWorkspace();
  // Gộp theo tên việc: "Phương án kỹ thuật" của ba gói nằm chung một dòng.
  const names = [...new Set(plan.assignments.map((a) => a.name))];
  const of = (name: string) => plan.assignments.filter((a) => a.name === name);
  const sum = (list: Portfolio["assignments"]) => list.reduce((n, a) => n + a.minutes, 0);
  const rows = names.map((name) => ({ name, list: of(name), shared: of(name).some((a) => a.kind === "shared") }))
    .sort((a, b) => Number(b.shared) - Number(a.shared));
  const max = Math.max(1, ...rows.flatMap((r) => staff.map((s) => sum(r.list.filter((a) => a.staff_id === s.id)))));
  if (rows.length === 0) return <p className="pad">{T.noAssign}</p>;
  return (
    <div className="scroll">
      <table className="matrix alloc">
        <thead><tr><th>{T.task}</th>{staff.map((s) => <th key={s.id}>{s.id}<span>{s.role}</span></th>)}<th>{T.total}</th></tr></thead>
        <tbody>
          {rows.map(({ name, list, shared }) => (
            <tr key={name}>
              <th scope="row">{name}{shared && <span className="tag blue">{T.once}</span>}</th>
              {staff.map((s) => {
                const mine = list.filter((a) => a.staff_id === s.id);
                const minutes = sum(mine);
                return (
                  <td key={s.id}>{minutes > 0 && (
                    <span className="heat" style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(8 + 24 * (minutes / max))}%, white)` }}
                      title={mine.map((a) => `${a.tender_ids.filter((t) => plan.selected.includes(t)).join(", ")}: ${hours(a.minutes)} ${TEXT.hour}, ${T.kind[a.kind]}`).join("\n")}>
                      {hours(minutes)}
                    </span>
                  )}</td>
                );
              })}
              <td><b>{hours(sum(list))}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const reuseKey = (r: Reuse | null) => (r ? r.by + r.tender_ids.join() + r.groups.map((g) => g.id + g.requirement_ids.join()).join() + r.applied?.join() : "");

/** AI đề xuất việc làm chung; người dùng chọn việc nào được tính. */
function ReusePanel() {
  const { reuse, opportunities, busy, run } = useWorkspace();
  const R = T.reuse;
  const counted = reuse?.groups.filter((g) => g.counted) ?? [];
  const [picked, setPicked] = useState(new Set(reuse?.applied ?? counted.map((g) => g.id)));
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requirements = opportunities.flatMap((o) => o.rows).map((r) => r.requirement);
  const act = async (action: () => Promise<unknown>, done: string) => setError(await run(action, done));
  const find = async () => { setFinding(true); await act(api.findReuse, R.found); setFinding(false); };
  const toggle = (id: string) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); setPicked(next); };

  return (
    <section className="panel pad reuse" aria-busy={finding}>
      <div className="line">
        <div><h2><Icon name="spark" size={20} />{R.title}</h2><p className="muted">{R.intro}</p></div>
        <button className={reuse ? "" : "primary"} disabled={busy || finding} onClick={find}>{finding ? <span className="spinner" /> : <Icon name="spark" />}{finding ? R.finding : reuse ? R.again : R.start}</button>
      </div>
      <ErrorNote message={error} />
      {!reuse && <p className="muted small">{R.initial}</p>}
      {reuse && (
        <>
          <p className="by"><span className="who">{R.by[reuse.by]}</span><span className="muted small">{reuse.note}</span></p>
          {reuse.groups.length === 0 && <p>{R.none}</p>}
          <ul className="groups">
            {reuse.groups.map((g) => (
              <li key={g.id}>
                <input type="checkbox" aria-label={R.use(g.name)} disabled={!g.counted} checked={g.counted && picked.has(g.id)} onChange={() => toggle(g.id)} />
                <div>
                  <p className="line"><b>{g.name}</b><span>{g.tender_ids.map((t) => <span key={t} className="id">{t}</span>)}</span></p>
                  {g.reasons.map((r) => <p key={r}>{r}</p>)}
                  {g.differences.map((d) => <p key={d} className="muted">{R.check}: {d}</p>)}
                  <details><summary>{R.quotes(g.requirement_ids.length)}</summary>
                    <ul>{g.requirement_ids.map((id) => {
                      const r = requirements.find((x) => x.id === id);
                      return r && <li key={id}><a href={`#/confirm/${r.tender_id}/${id}`}>{r.tender_id}, {TEXT.analysis.page(r.page).toLowerCase()}</a>: {r.quote ?? r.text}</li>;
                    })}</ul></details>
                </div>
                <span className={g.counted ? "tone ok" : "muted small"}>{g.counted ? R.once(hours(g.separate_minutes!), hours(g.shared_minutes!)) : R.uncounted}</span>
              </li>
            ))}
          </ul>
          {counted.length > 0 && (
            <div className="line">
              <span className="muted small">{reuse.applied ? `${R.applied(reuse.applied.length)}. ` : ""}{R.hours}</span>
              <button className="primary" disabled={busy || finding} onClick={() => act(() => api.applyReuse([...picked]), R.done)}>{R.apply(picked.size)}</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** Bước 5 của một gói, nhưng luôn tính chung mọi gói vì đội chỉ có một. */
export default function Resources({ o }: { o: Opportunity }) {
  const w = useWorkspace();
  const { plan, plans, staff, tasks, planned: tenders, hours: cap, opportunities } = w;
  const unplanned = w.tenders.filter((t) => !tenders.includes(t)).map((t) => t.id);
  const changed = Object.keys(w.pins).length;
  const shared = tasks.tasks.filter((t) => t.shared);
  const ram = opportunities.flatMap((o) => o.rows).map((r) => r.requirement)
    .filter((r) => r.attribute === "ram" && r.value !== null)
    .sort((a, b) => a.tender_id.localeCompare(b.tender_id))
    .map((r) => `${r.tender_id} cần ${r.value} ${r.unit}`).join(", ");
  // Gói mới chưa làm chung việc nào, và lần tìm việc trùng gần nhất chưa xét tới nó.
  const alone = o.planned && !shared.some((t) => t.tender_ids.includes(o.tender.id)) && !w.reuse?.tender_ids.includes(o.tender.id);
  const saved = plan && w.sharing ? plan.baseline_minutes - plan.optimized_minutes : 0;
  const source = w.reuse?.applied ? T.reuse.applied(w.reuse.applied.length) : T.preset;
  const edited = staff.some((s) => cap[s.id] !== s.hours);
  const scale = Math.max(40, ...staff.map((s) => cap[s.id])) * 60;

  return (
    <div className={`stack ${w.computing && plans ? "dimmed" : ""}`} aria-busy={w.computing}>
      <StepHead step="resources" />
      {!o.planned && <StepDone o={o} step="resources" tone="warn" text={T.unplannedHere(o.tender.id, o.recommendation === "skip")} />}
      {o.feasible === true && <StepDone o={o} step="resources" text={T.fitsHere(o.tender.id)} />}
      {plan && (
        <section className="panel pad stack tight" aria-live="polite">
          <h2 className="answer">{T.headline(plan.selected.length, tenders.length)}</h2>
          {plan.selected.length > 0 && <p className="lead">{w.sharing ? T.saving(hours(saved), hours(plan.baseline_minutes), hours(plan.optimized_minutes)) : T.notShared(hours(plan.optimized_minutes))}</p>}
          {o.shortage && <p className="tone bad wrap"><Icon name="bad" />{o.tender.id}: {TEXT.why.shortage(o.shortage, hours)} {T.shortHint}</p>}
          {alone && w.sharing && <p className="notice info"><Icon name="spark" />{T.alone(o.tender.id)}</p>}
          <p className="muted small">{w.sharing ? `${source}. ` : ""}{T.assumed}. {unplanned.length > 0 && T.unplanned(unplanned)}</p>
        </section>
      )}

      <details className="panel" key={`hours-${o.feasible === false}`} open={o.feasible === false}>
        <summary>{T.adjust}</summary>
        <div className="inset">
      <div className="duo even">
        <section className="panel pad">
          <div className="line"><h2>{T.team}</h2>{edited && <button onClick={w.restoreHours}>{T.restore}</button>}</div>
          <p className="muted">{T.teamHint}</p>
          <div className="legend"><span><i className="k-shared" />{T.sharedWork}</span><span><i className="k-own" />{T.ownWork}</span><span><i className="k-free" />{T.free}</span></div>
          {staff.map((s) => {
            const mine = plan?.assignments.filter((a) => a.staff_id === s.id) ?? [];
            const own = mine.filter((a) => a.kind === "own").reduce((n, a) => n + a.minutes, 0);
            const used = mine.reduce((n, a) => n + a.minutes, 0);
            const have = cap[s.id] * 60;
            return (
              <div key={s.id} className="member">
                <div className="line"><span><b>{s.id}</b> {s.role}</span><span className="nowrap"><b>{hours(used)}</b> / {cap[s.id]} {TEXT.hour}</span></div>
                <div className="load" role="img" aria-label={`${s.id}: ${T.used(hours(used), String(cap[s.id]))}`}>
                  <div className="load-cap" style={{ width: pct(Math.max(have, used), scale) }}>
                    {used - own > 0 && <i className="k-shared" style={{ flexGrow: used - own }} title={`${T.sharedWork}: ${hours(used - own)} ${TEXT.hour}`} />}
                    {own > 0 && <i className="k-own" style={{ flexGrow: own }} title={`${T.ownWork}: ${hours(own)} ${TEXT.hour}`} />}
                    {have > used && <i className="k-free" style={{ flexGrow: have - used }} title={`${T.free}: ${hours(have - used)} ${TEXT.hour}`} />}
                  </div>
                </div>
                <input type="range" min={0} max={40} value={cap[s.id]} aria-label={T.hoursOf(s.id)} aria-valuetext={`${cap[s.id]} ${TEXT.hour}`}
                  onChange={(e) => w.setHours(s.id, Number(e.target.value))} />
              </div>
            );
          })}
        </section>
        <SkillChart tasks={tasks.tasks} staff={staff} capacity={cap} total={tenders.length} />
      </div>

        </div>
      </details>
      {changed > 0 && plan && (
        <div className="notice info line" aria-live="polite">
          <div><p><b>{T.pinCount(changed)}</b> {T.pinRest}</p>
            {plan.excluded.map((e) => <p key={e.tender_id} className="tone bad wrap">{e.tender_id}: {TEXT.why.shortage(e, hours)}</p>)}</div>
          <button onClick={w.clearPins}><Icon name="reset" />{T.unpinAll}</button>
        </div>
      )}
      {plan && (
        <details className="panel"><summary>{T.matrix}</summary>
          <Matrix plan={plan} />
          {plan.assignments.length > 0 && <details className="sub" open={changed > 0 || undefined}><summary>{T.details(plan.assignments.length)}</summary>
          <p className="muted small pad">{T.pinHint}</p>
          <div className="scroll">
            <table>
              <thead><tr><th>{T.task}</th><th>{T.tenderCol}</th><th className="num">{T.hours}</th><th>{T.person}</th></tr></thead>
              <tbody>
                {[...plan.assignments].sort((a, b) => a.name.localeCompare(b.name, "vi") || a.id.localeCompare(b.id)).map((a) => {
                  const pinned = a.id in w.pins;
                  return (
                    <tr key={a.id}>
                      <td>{a.name} ({T.kind[a.kind]})</td>
                      <td>{a.tender_ids.filter((t) => plan.selected.includes(t)).join(", ")}</td>
                      <td className="num"><Num>{hours(a.minutes)}</Num></td>
                      <td className="assignee">
                        <select value={a.staff_id} disabled={w.computing} aria-label={T.pinOf(a.name, a.tender_ids.join(", "))} onChange={(e) => w.setPin(a.id, e.target.value)}>
                          {staff.filter((s) => s.skills.includes(a.skill)).map((s) => <option key={s.id} value={s.id}>{s.id} · {s.role}</option>)}
                        </select>
                        {pinned && <><span className="tag blue">{T.pinned}</span><button className="square" title={T.unpin} aria-label={T.unpin} onClick={() => w.setPin(a.id, null)}><Icon name="reset" /></button></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </details>}
        </details>
      )}
      <details className="panel" open={alone || !!w.reuse}><summary>{T.sharedTitle}</summary>
        <div className="inset"><ReusePanel key={reuseKey(w.reuse)} /></div>
        <div className="scroll">
          <table>
            <thead><tr><th>{T.task}</th><th className="num">{T.doOnce}</th><th className="num">{T.check}</th><th className="num">{T.instead}</th><th className="num">{T.saves}</th></tr></thead>
            <tbody>
              {shared.map((t) => {
                const separate = t.minutes * t.tender_ids.length;
                const once = t.minutes + t.review_minutes * t.tender_ids.length;
                return (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    <td className="num"><Num>{hours(t.minutes)}</Num> {TEXT.hour}</td>
                    <td className="num"><Num>{t.review_minutes}</Num> {TEXT.minute}</td>
                    <td className="num"><Num>{hours(separate)}</Num> {TEXT.hour}</td>
                    <td className="num"><b><Num>{hours(separate - once)}</Num> {TEXT.hour}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {ram && <p className="note">{T.ramNote(ram)}</p>}
      </details>
      {plans && <details className="panel"><summary>{T.plans}</summary><div className="pad">
          <div className="plans" role="group" aria-label={T.plans}>
            <Plan title={T.separate} plan={plans.separate} on={!w.sharing} onUse={() => w.setSharing(false)} />
            <Plan title={T.shared} plan={plans.shared} on={w.sharing} onUse={() => w.setSharing(true)} />
          </div>
          <p className="muted">{T.allSeparate(tenders.length, hours(tasks.baseline_minutes))} {unplanned.length > 0 && T.unplanned(unplanned)}</p>
      </div></details>}
    </div>
  );
}
