import type { ReactNode } from "react";
import type { Opportunity } from "./decision";
import { tenderHref, type StepKey } from "./steps";
import { TEXT } from "./text";
import { Deadline, hue, Icon, QualificationBadge } from "./ui";

/** Đầu trang của hai trang rộng thuộc một gói: báo cáo và phân bổ nguồn lực. Các phần khác của gói mở trong khung bên phải. */
export function TenderBar({ o }: { o: Opportunity }) {
  const { tender: t } = o;
  return (
    <>
      <div className={`band thin no-print c${hue(t.id)}`} aria-hidden="true"><i /><i /></div>
      <section className="tender-bar no-print" aria-label={TEXT.tenderTitle(t.id, t.name)}>
        <span className={`glass badge-tile c${hue(t.id)}`}>{t.id}</span>
        <h1>{t.name}</h1>
        <p className="meta"><Deadline o={o} /><QualificationBadge value={o.qualification} />{t.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}<a className="text-link" href={tenderHref(t.id)}>{TEXT.panel.open}</a></p>
      </section>
    </>
  );
}

/** Một câu nói phải làm gì ở thẻ này, kèm thao tác chung của thẻ. */
export const StepHead = ({ step, children }: { step: StepKey; children?: ReactNode }) => (
  <div className="line"><p className="muted">{TEXT.steps.guide[step]}</p>{children && <div className="toolbar">{children}</div>}</div>
);

/** Hiện khi phần đang xem đã xong. Nút sang việc tiếp theo nằm ở cuối khung gói thầu. */
export const StepDone = ({ text, tone = "ok" }: { text: string; tone?: "ok" | "warn" }) => (
  <p className={`notice ${tone === "ok" ? "done" : ""}`}><Icon name={tone} />{text}</p>
);
