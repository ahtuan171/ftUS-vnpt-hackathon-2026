import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { PageHead } from "../ui";
import { CompanyTabs } from "./Company";

const T = TEXT.company;

export default function Products() {
  const { catalog } = useWorkspace();
  const partner = (id: string) => catalog.partners.find((n) => n.id === id)?.name ?? "–";
  return (
    <>
      <PageHead title={TEXT.nav.company} sub={T.productsSub} />
      <CompanyTabs page="products" />
      <section className="panel">
        <div className="scroll">
          <table>
            <thead><tr><th>{T.group.product}</th><th>{T.spec}</th><th>{T.partner}</th><th>{T.offeredIn}</th></tr></thead>
            <tbody>{catalog.products.map((p) => (
              <tr key={p.id}>
                <td><b>{p.name}</b></td>
                <td><ul>{p.evidence.map((e) => <li key={e.id}><a className="text-link" href={`#/company/${e.id}`}>{TEXT.attribute[e.attribute ?? ""] ?? e.name}: {e.value} {e.unit}</a></li>)}</ul></td>
                <td>{partner(p.partner_id)}</td>
                <td>{p.tender_ids.length ? TEXT.list(p.tender_ids) : <span className="muted">{T.nowhere}</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="note small">{T.supply}</p>
      </section>
      <section className="panel">
        <div className="scroll">
          <table>
            <thead><tr><th>{T.partner}</th><th>{T.provides}</th><th>{T.lead}</th></tr></thead>
            <tbody>{catalog.partners.map((n) => (
              <tr key={n.id}><td><b>{n.name}</b></td><td>{n.documents.map((d) => TEXT.attribute[d] ?? d).join(", ")}</td><td>{T.leadDays(n.lead_days)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="note small">{T.partnerNote}</p>
      </section>
    </>
  );
}
