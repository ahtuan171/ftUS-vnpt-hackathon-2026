import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { CompanyTabs } from "./Company";
import { hours, Kpi, Num, PageHead } from "../ui";

const T = TEXT.company;

export default function Staff() {
  const { staff, plan, hours: cap } = useWorkspace();
  const used = (id: string) => plan?.staff_load.find((s) => s.staff_id === id)?.used_minutes ?? 0;
  const total = staff.reduce((n, s) => n + cap[s.id], 0) * 60;
  const spent = staff.reduce((n, s) => n + used(s.id), 0);
  return (
    <>
      <PageHead title={TEXT.nav.company} sub={T.staffSub}><a className="button" href="#/resources">{T.editHours}</a></PageHead>
      <CompanyTabs page="staff" />
      <dl className="kpis">
        <Kpi label={TEXT.resources.kpi.staff} value={staff.length} unit={TEXT.resources.people} />
        <Kpi label={T.hours} value={hours(total)} unit={TEXT.hour} />
        <Kpi label={T.allocated} value={plan ? hours(spent) : "–"} unit={TEXT.hour} />
        <Kpi label={T.remaining} value={plan ? hours(total - spent) : "–"} unit={TEXT.hour} />
      </dl>
      <section className="panel">
        <div className="scroll">
          <table>
            <thead><tr><th>{T.role}</th><th>{T.skills}</th><th className="num">{T.hours}</th><th className="num">{T.allocated}</th><th className="num">{T.remaining}</th></tr></thead>
            <tbody>{staff.map((s) => (
              <tr key={s.id}>
                <td><b>{s.id}</b> {s.role}</td>
                <td>{s.skills.map((k) => TEXT.skill[k] ?? k).join(", ")}</td>
                <td className="num"><Num>{cap[s.id]}</Num> {TEXT.hour}</td>
                <td className="num">{plan ? <><Num>{hours(used(s.id))}</Num> {TEXT.hour}</> : "–"}</td>
                <td className="num">{plan ? <><Num>{hours(cap[s.id] * 60 - used(s.id))}</Num> {TEXT.hour}</> : "–"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="note small">{T.staffMissing}</p>
      </section>
    </>
  );
}
