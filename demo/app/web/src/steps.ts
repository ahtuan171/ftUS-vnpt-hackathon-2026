/** Sáu bước của một gói thầu. Mọi nơi (trang đầu, danh sách, thanh bước) hỏi file này để biết gói đang ở đâu. */
import { daysLeft, viewOf, type Opportunity } from "./decision";
import { TEXT } from "./text";

export type StepKey = "find" | "upload" | "confirm" | "fix" | "resources" | "decide";
export type StepState = "done" | "next" | "todo" | "skipped"; // next: việc cần làm ngay
export const STEPS: StepKey[] = ["find", "upload", "confirm", "fix", "resources", "decide"];
const ROUTE: Record<StepKey, string> = { find: "discover", upload: "new", confirm: "confirm", fix: "fix", resources: "resources", decide: "decide" };

export const stepNo = (key: StepKey) => STEPS.indexOf(key) + 1;
export const stepHref = (key: StepKey, id: string) => (key === "find" ? "#/discover" : `#/${ROUTE[key]}/${id}`);
export const waitingOf = (o: Opportunity) => o.rows.filter((r) => r.requirement.needs_review);

function isDone(o: Opportunity, key: StepKey): boolean {
  switch (key) {
    case "find": return true;
    case "upload": return o.rows.length > 0;
    case "confirm": return o.rows.length > 0 && waitingOf(o).length === 0;
    case "fix": return o.rows.length > 0 && o.blockers.length === 0 && o.criticalCount === 0;
    case "resources": return o.feasible === true;
    case "decide": return o.pack.status === "APPROVED";
  }
}

/** Gói chưa có danh sách việc thì phải lập ở bước 5. Bộ tối ưu chưa tính xong thì không chặn các bước sau. */
export function nextStep(o: Opportunity): StepKey | null {
  if (o.pack.status === "APPROVED") return null;
  return STEPS.find((key) => !isDone(o, key) && !(key === "resources" && o.planned && o.feasible === null)) ?? null;
}

export function stepStates(o: Opportunity): Record<StepKey, StepState> {
  const next = nextStep(o);
  return Object.fromEntries(STEPS.map((key) => [key,
    isDone(o, key) ? "done" : key === next ? "next" : key === "resources" && !o.planned ? "skipped" : "todo"])) as Record<StepKey, StepState>;
}

/** Đúng một việc cần làm tiếp cho gói. */
export function nextAction(o: Opportunity, hours: (minutes: number) => string): { step: StepKey; text: string; button: string } {
  const T = TEXT.steps;
  const step = nextStep(o) ?? "decide";
  const must = o.issues.filter((i) => i.severity === "CRITICAL");
  // Cách xử lý chung chung ("Bổ sung minh chứng") thì nói rõ là cho điều kiện nào.
  const row = o.rows.find((r) => r.requirement.id === must[0]?.requirement_id);
  const about = row && viewOf(row) !== "NOT_MET" ? TEXT.attribute[row.requirement.attribute] ?? row.requirement.text : null;
  const first = must[0] ? `${must[0].fix}${about ? `: ${about}` : ""}` : T.name.fix;
  const text = step === "confirm" ? T.action.confirm(waitingOf(o).length)
    : step === "fix" ? T.action.fix(first, Math.max(0, must.length - 1))
      : step === "resources" && !o.planned ? T.action.plan
      : step === "resources" && o.shortage ? TEXT.why.shortage(o.shortage, hours)
        : step === "decide" ? (o.pack.status === "APPROVED" ? T.action.approved : T.action.decide)
          : T.action.upload;
  return { step, text, button: o.pack.status === "APPROVED" ? T.button.approved : step === "resources" && !o.planned ? T.button.plan : T.button[step] };
}

export const byDeadline = (a: Opportunity, b: Opportunity) =>
  Number(daysLeft(a.tender.deadline) < 0) - Number(daysLeft(b.tender.deadline) < 0)
  || a.tender.deadline.localeCompare(b.tender.deadline) || b.tender.priority - a.tender.priority;
