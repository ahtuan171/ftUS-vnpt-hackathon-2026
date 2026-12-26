import { useState } from "react";
import { api } from "../api";
import { useWorkspace } from "../store";
import { TEXT } from "../text";
import { Badge, ErrorNote, PageHead, useLoad } from "../ui";
import { CompanyTabs } from "./Company";
import { Table } from "./Portfolio";

const T = TEXT.knowledge;

export default function Knowledge() {
  const { run, busy, opportunities } = useWorkspace();
  const { data, error: failed } = useLoad(api.knowledge, [opportunities]);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <PageHead title={T.title} sub={T.sub} />
      <CompanyTabs page="knowledge" />
      <ErrorNote message={error ?? failed} />
      {data?.length === 0 && <section className="panel state small"><p>{T.empty}</p><a className="button outline" href="#/portfolio/work">{TEXT.portfolio.tabs.work}</a></section>}
      {data && data.length > 0 && (
        <section className="panel"><Table head={[TEXT.portfolio.cols.task, T.sources, T.from, T.reviewer, T.reused, T.state, ""]}>{data.map((k) => (
          <tr key={k.id}><td><b>{k.name}</b><span className="muted small block">{k.id}, {TEXT.work.version(k.version)}</span></td>
            <td>{k.lines.map((l) => <span key={l.evidence_id} className="block">{l.name}, {TEXT.work.version(l.evidence_version)}</span>)}</td><td>{TEXT.list(k.used_by)}</td><td>{k.reviewer}</td><td className="num">{k.reused}</td>
            <td><Badge tone={k.status === "VERIFIED" ? "ok" : "bad"}>{T.status[k.status] ?? k.status}</Badge></td>
            <td>{k.status !== "REVOKED" && <button disabled={busy} onClick={() => run(() => api.revoke(k.id, "NV1"), T.revoked).then(setError)}>{T.revoke}</button>}</td></tr>
        ))}</Table></section>
      )}
    </>
  );
}
