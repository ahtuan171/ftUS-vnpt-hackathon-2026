import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { viewOf } from "./decision";
import { findRow, isInvalid, nextFor } from "./insights";
import { Sheet } from "./Panel";
import { tenderHref } from "./steps";
import { useWorkspace, type SourceRef } from "./store";
import { TEXT } from "./text";
import { dmy, ErrorNote, Icon, PdfDialog, Tid, useLoad, ViewBadge } from "./ui";

const T = TEXT.insight.source;

/** Tài liệu gốc mở đúng trang, đoạn trích được tô sáng, kèm lập luận của luật và việc nên làm.
 *  Không tìm thấy đoạn trích thì nói rõ, không tô chỗ khác thay thế. */
export default function SourceView({ source, onClose }: { source: SourceRef; onClose: () => void }) {
  const { opportunities, company } = useWorkspace();
  const { data, error } = useLoad(() => api.passage(source.kind, source.id), [source.kind, source.id]);
  const [page, setPage] = useState<number | null>(null);
  const [ready, setReady] = useState<string | null>(null); // ảnh đã tải xong
  const [broken, setBroken] = useState(false);
  const [pdf, setPdf] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const found = source.kind === "requirement" ? findRow(opportunities, source.id) : null;
  const e = source.kind === "evidence" ? company.evidence.find((x) => x.id === source.id) : undefined;
  const home = data?.page ?? 1;
  const shown = page ?? home;
  const url = data ? api.pageImage(data.file_id, shown) : null;
  const boxes = data && shown === data.page ? data.boxes : [];
  useEffect(() => {
    if (!ready || !frame.current) return;
    const mark = frame.current.querySelector<HTMLElement>(".page-mark");
    frame.current.scrollTop = mark ? mark.offsetTop - 90 : 0;
  }, [ready]);

  const quote = found ? found.row.requirement.quote : data?.text;
  const user = e && opportunities.flatMap((o) => o.rows.filter((row) => row.evidence?.id === e.id).map((row) => ({ o, row }))).sort((a, b) => Number(viewOf(a.row) === "MET") - Number(viewOf(b.row) === "MET"))[0];
  const reason = found ? (found.row.requirement.needs_review ? T.unverified : viewOf(found.row) === "MET" ? `${T.met} ${found.row.evidence?.name ?? ""}.` : found.row.evidence ? `${found.row.reason}.` : T.none)
    : !e ? "" : e.valid_until ? (isInvalid(e, opportunities) ? T.docInvalid : T.docValid)(dmy(e.valid_until)) : e.value !== null ? T.docValue(`${e.value} ${e.unit ?? ""}`.trim()) : T.docPlain;
  const next = found ? nextFor(found.o, found.row) : user ? nextFor(user.o, user.row) : null;
  const tender = found?.o ?? user?.o;
  const title = data?.name ?? found?.row.requirement.document ?? e?.source ?? T.title;
  const turn = (n: number) => { setBroken(false); setPage(n); };
  return (
    <Sheet title={title} onClose={onClose}>
      <dl className="source-facts">
        {found && <div><dt>{TEXT.requirement}</dt><dd><Tid id={found.o.tender.id} /> {found.row.requirement.text} <ViewBadge view={viewOf(found.row)} /></dd></div>}
        {quote && <div><dt>{T.quote}</dt><dd>“{quote}”</dd></div>}
        <div><dt>{T.reason}</dt><dd>{reason}</dd></div>
        {next && <div><dt>{TEXT.insight.nextLabel}</dt><dd>{next}</dd></div>}
      </dl>
      <div className="toolbar">
        {tender && next && next !== TEXT.insight.nextNone && <a className="button primary" href={tenderHref(tender.tender.id)}>{TEXT.insight.act.fix(tender.tender.id)}<Icon name="arrow" size={16} /></a>}
        {found ? <a className="button" href={`#/confirm/${found.o.tender.id}/${source.id}`}>{T.requirement}</a> : e && <a className="button" href={`#/company/${e.id}`}>{T.document}</a>}
        {data && <button onClick={() => setPdf(true)}><Icon name="document" size={16} />{T.pdf}</button>}
      </div>
      <ErrorNote message={error} />
      {!data && !error && <p className="muted by"><span className="spinner" />{T.loading}</p>}
      {data && url && (
        <section className="page-view" aria-label={T.title}>
          <header className="line"><p className={`tone wrap ${data.boxes.length ? "ok" : "warn"}`} role="status"><Icon name={data.boxes.length ? "ok" : "warn"} size={16} />{data.boxes.length ? T.highlighted : T.notFound}</p>
            <div className="toolbar">{shown !== home && <button className="link small" onClick={() => turn(home)}>{T.back}</button>}
              <button className="square" aria-label={T.prev} title={T.prev} disabled={shown <= 1} onClick={() => turn(shown - 1)}><Icon name="back" /></button><b>{T.of(shown, data.total)}</b>
              <button className="square" aria-label={T.next} title={T.next} disabled={shown >= data.total} onClick={() => turn(shown + 1)}><Icon name="next" /></button></div></header>
          <div className="page-frame" ref={frame} tabIndex={0}>
            {broken ? <p className="pad tone bad"><Icon name="bad" />{T.failed}</p> : <div className="page-sheet">
              <img src={url} alt={`${title}, ${T.of(shown, data.total)}`} onLoad={() => setReady(url)} onError={() => setBroken(true)} />
              {ready === url && boxes.map(([x, y, w, h], n) => <i key={n} className="page-mark" style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />)}</div>}
          </div>
        </section>
      )}
      {pdf && data && <PdfDialog fileId={data.file_id} name={title} page={shown} onClose={() => setPdf(false)} />}
    </Sheet>
  );
}
