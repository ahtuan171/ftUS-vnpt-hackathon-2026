import type { ReactNode } from "react";
import type { Opportunity } from "./decision";
import { nextStep, stepHref, stepNo, STEPS, stepStates, type StepKey } from "./steps";
import { TEXT } from "./text";
import { Deadline, hue, Icon, QualificationBadge } from "./ui";

const T = TEXT.steps;

/** Đầu trang chung của mọi bước: đang ở gói nào, bước nào, còn bước nào. */
export function TenderBar({ o, viewing }: { o: Opportunity; viewing: StepKey | null }) {
  const { tender: t } = o;
  const states = stepStates(o);
  return (
    <>
      <div className={`band thin no-print c${hue(t.id)}`} aria-hidden="true"><i /><i /></div>
      <section className="tender-bar no-print" aria-label={TEXT.tenderTitle(t.id, t.name)}>
        <span className={`glass badge-tile c${hue(t.id)}`}>{t.id}</span>
        <h1>{t.name}</h1>
        <p className="meta"><Deadline o={o} /><QualificationBadge value={o.qualification} />{t.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}</p>
        <ol className={`steps c${hue(t.id)}`} aria-label={T.label}>
          {STEPS.map((key) => (
            <li key={key} className={states[key]}>
              <a href={stepHref(key, t.id)} aria-current={key === viewing ? "step" : undefined}>{T.name[key]}<span className="step-state">{T.state[states[key]]}</span></a>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

/** Thanh bước khi gói chưa được tạo: cho biết sau khi nhập tên còn phải làm gì. */
export const NewTenderBar = () => (
  <section className="tender-bar no-print">
    <ol className="steps c0" aria-label={T.label}>
      {STEPS.map((key, i) => (
        <li key={key} className={i ? "todo" : "next"}>
          <a aria-current={i ? undefined : "step"}>
            {i ? T.name[key] : T.enter}<span className="step-state">{T.state[i ? "todo" : "next"]}</span>
          </a>
        </li>
      ))}
    </ol>
  </section>
);

/** Tiêu đề của một bước, kèm một câu nói phải làm gì. */
export const StepHead = ({ step, children }: { step: StepKey; children?: ReactNode }) => (
  <div className="page-head">
    <div><h2>{T.title(stepNo(step), T.name[step])}</h2><p className="muted">{T.guide[step]}</p></div>
    {children && <div className="toolbar">{children}</div>}
  </div>
);

/** Hiện khi bước đang xem đã xong: nút duy nhất dẫn tới việc tiếp theo. */
export function StepDone({ o, step, text, tone = "ok" }: { o: Opportunity; step: StepKey; text: string; tone?: "ok" | "warn" }) {
  const next = nextStep(o) ?? "decide";
  if (next === step) return null;
  return (
    <div className={`notice line ${tone === "ok" ? "done" : ""}`}><span><Icon name={tone} />{text}</span>
      <a className="button primary" href={stepHref(next, o.tender.id)}>{T.go(stepNo(next), T.name[next])}<Icon name="arrow" /></a></div>
  );
}
