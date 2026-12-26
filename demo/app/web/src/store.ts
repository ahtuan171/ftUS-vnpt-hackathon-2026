import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, type Activity, type AiStatus, type Answer, type Company, type Portfolio, type Reuse, type Run, type Staff, type StoredFile, type TaskSummary, type Tender } from "./api";
import { byPriority, toOpportunity, type Opportunity } from "./decision";
import { TEXT } from "./text";
import { useLoad } from "./ui";

export const RENEWED_UNTIL = "2027-11-30"; // hạn của bản chứng chỉ mới trong kịch bản giả lập
export const APPROVER = "Bid Manager (NV1)";

const hasTasks = (tasks: TaskSummary, t: Tender) => tasks.tasks.some((x) => x.tender_ids.includes(t.id));

async function loadAll() {
  const [tenders, staff, tasks, company, files, runs, activity, ai, reuse] = await Promise.all([
    api.tenders(), api.staff(), api.tasks(), api.company(), api.files(), api.runs(), api.activity(), api.ai(), api.reuse(),
  ]);
  const checks = await Promise.all(tenders.map((t) => Promise.all([api.assessment(t.id), api.compliance(t.id)])));
  return { tenders, staff, tasks, company, files, runs, activity, ai, reuse, checks };
}

export interface Message { from: "user" | "bot"; text: string; answer?: Answer }

export interface Workspace {
  chats: Record<string, Message[]>; // theo gói, còn nguyên khi chuyển trang
  addMessage: (tenderId: string, m: Message) => void;
  clearChat: (tenderId: string) => void;
  notify: (text: string) => void;
  tenders: Tender[];
  staff: Staff[];
  tasks: TaskSummary;
  company: Company;
  ai: AiStatus;
  reuse: Reuse | null;
  files: StoredFile[];
  runs: Run[]; // mới nhất trước
  activity: Activity[];
  planned: Tender[]; // các gói đã có danh sách việc, tức là bộ tối ưu xét được
  reload: () => void;
  opportunities: Opportunity[]; // đã xếp theo khuyến nghị rồi độ ưu tiên
  hours: Record<string, number>;
  setHours: (id: string, hours: number) => void;
  restoreHours: () => void;
  pins: Record<string, string>; // mã đầu việc -> người bạn chọn, máy xếp phần còn lại
  setPin: (jobId: string, staffId: string | null) => void;
  clearPins: () => void;
  sharing: boolean;
  setSharing: (on: boolean) => void;
  plans: { shared: Portfolio; separate: Portfolio } | null;
  plan: Portfolio | null; // phương án đang áp dụng
  computing: boolean;
  planError: string | null;
  busy: boolean;
  run: (action: () => Promise<unknown>, done?: string) => Promise<string | null>; // trả thông báo lỗi nếu có
}

/** Trạng thái chung của mọi trang: đổi giờ ở bước 5 thì việc cần làm của mọi gói đổi theo. */
export function useWorkspaceState() {
  const { data, error, reload } = useLoad(loadAll, []);
  const [edited, setEdited] = useState<Record<string, number>>({});
  const [pins, setPins] = useState<Record<string, string>>({});
  const [sharing, setSharing] = useState(true);
  const [solved, setSolved] = useState<{ key: string; plans: Workspace["plans"] } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chats, setChats] = useState<Record<string, Message[]>>({});
  const [toast, setToast] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const hours = data && Object.fromEntries(data.staff.map((s) => [s.id, edited[s.id] ?? s.hours]));
  const key = hours && data ? JSON.stringify([hours, pins, data.tasks.tasks]) : null; // đổi việc dùng chung cũng phải tính lại

  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(() => {
      const [body, chosen] = JSON.parse(key);
      Promise.all([api.optimize(true, body, chosen), api.optimize(false, body, chosen)]).then(
        ([shared, separate]) => { if (current) { setSolved({ key, plans: { shared, separate } }); setPlanError(null); } },
        (e: Error) => { if (current) { setSolved(null); setPlanError(e.message); } },
      );
    }, 150); // gộp các lần kéo thanh trượt liên tiếp
    return () => { current = false; clearTimeout(timer); };
  }, [key, data]);

  const plans = solved?.plans ?? null;
  const plan = plans && (sharing ? plans.shared : plans.separate);
  const opportunities = useMemo(
    () => (data ? data.tenders.map((t, i) => toOpportunity(t, ...data.checks[i], plan, hasTasks(data.tasks, t))).sort(byPriority) : []),
    [data, plan],
  );

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await action();
      reload();
      if (done) setToast({ text: done });
      return null;
    } catch (e) {
      return (e as Error).message;
    } finally {
      setBusy(false);
    }
  }

  const reset = () => run(async () => { await api.reset(); setEdited({}); setPins({}); setSharing(true); setChats({}); }, TEXT.resetDone);

  const workspace: Workspace | null = data && hours && {
    ...data, chats, notify: (text) => setToast({ text }),
    addMessage: (id, m) => setChats((c) => ({ ...c, [id]: [...(c[id] ?? []), m] })),
    clearChat: (id) => setChats((c) => ({ ...c, [id]: [] })),
    reload, planned: data.tenders.filter((t) => hasTasks(data.tasks, t)), opportunities, hours, sharing, setSharing, plans, plan, planError, busy, run,
    setHours: (id, h) => setEdited((e) => ({ ...e, [id]: h })),
    restoreHours: () => setEdited({}),
    pins, clearPins: () => setPins({}),
    setPin: (job, person) => setPins(({ [job]: _, ...rest }) => (person ? { ...rest, [job]: person } : rest)),
    computing: !planError && solved?.key !== key,
  };
  return { workspace, error, reload, reset, toast };
}

export const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const w = useContext(WorkspaceContext);
  if (!w) throw new Error("Thiếu WorkspaceContext");
  return w;
}
