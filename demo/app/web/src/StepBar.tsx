import type { ReactNode } from "react";
import type { Opportunity } from "./decision";
import { nextStep, stepHref, stepNo, STEPS, stepStates, type StepKey } from "./steps";
import { TEXT } from "./text";
import { Deadline, Icon } from "./ui";

const T = TEXT.steps;

/** Đầu trang chung của mọi bước: đang ở gói nào, bước nào, còn bước nào. */
export function TenderBar({ o, viewing }: { o: Opportunity; viewing: StepKey | null }) {
  const { tender: t } = o;
  const states = stepStates(o);
  return (
    <section className="panel tender-bar no-print" aria-label={TEXT.tenderTitle(t.id, t.name)}>
      <div className="line">
        <div><p className="tender-name"><span className="id">{t.id}</span>{t.name}</p>
          <p className="meta"><Deadline o={o} />{t.is_synthetic && <span className="tag">{TEXT.synthetic}</span>}</p></div>
        <a className="button" href={`#/copilot/${t.id}`}><Icon name="spark" />{T.assistant}</a>
      </div>
      <ol className="steps" aria-label={T.label}>
        {STEPS.map((key) => (
          <li key={key} className={states[key]}>
            <a href={stepHref(key, t.id)} aria-current={key === viewing ? "step" : undefined}>
              <span className="step-no">{states[key] === "done" ? <Icon name="ok" size={20} /> : stepNo(key)}</span>
              <span>{T.name[key]}<span className="step-state">{T.state[states[key]]}</span></span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Thanh bước khi gói chưa được tạo: cho biết sau khi nhập tên còn phải làm gì. */
export const NewTenderBar = () => (
  <section className="panel tender-bar no-print">
    <p className="tender-name">{T.newTender}</p>
    <ol className="steps" aria-label={T.label}>
      {STEPS.map((key, i) => (
        <li key={key} className={i ? "todo" : "next"}>
          <a aria-current={i ? undefined : "step"}>
            <span className="step-no">{i + 1}</span>
            <span>{i ? T.name[key] : T.enter}<span className="step-state">{T.state[i ? "todo" : "next"]}</span></span>
          </a>
        </li>
      ))}
    </ol>
  </section>
);

/** Tiêu đề của một bước, kèm một câu nói phải làm gì. */
export const StepHead = ({ step, children }: { step: StepKey; children?: ReactNode }) => (
  <div className="page-head">
    <div><h1>{T.title(stepNo(step), T.name[step])}</h1><p className="muted">{T.guide[step]}</p></div>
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
