import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { api, type Activity, type AiStatus, type Answer, type Catalog, type Company, type Portfolio, type Reuse, type Run, type Staff, type StoredFile, type TaskSummary, type Author, type Tender } from "./api";
import { byPriority, toOpportunity, type Opportunity } from "./decision";
import type { Insight } from "./insights";
import { TEXT } from "./text";
import { useLoad } from "./ui";

export const RENEWED_UNTIL = "2027-11-30"; // hạn của bản chứng chỉ mới trong kịch bản giả lập
export const APPROVER = "Bid Manager (NV1)";

const hasTasks = (tasks: TaskSummary, t: Tender) => tasks.tasks.some((x) => x.tender_ids.includes(t.id));

async function loadAll() {
  const [tenders, staff, tasks, company, files, runs, activity, ai, reuse, catalog] = await Promise.all([
    api.tenders(), api.staff(), api.tasks(), api.company(), api.files(), api.runs(), api.activity(), api.ai(), api.reuse(), api.catalog(),
  ]);
  const checks = await Promise.all(tenders.map((t) => Promise.all([api.assessment(t.id), api.compliance(t.id)])));
  return { tenders, staff, tasks, company, files, runs, activity, ai, reuse, catalog, checks };
}

/** `about`: trang hoặc gói đang mở lúc hỏi, để hội thoại đọc lại vẫn rõ khi đã sang trang khác. */
export interface Message { from: "user" | "bot"; text: string; about?: string; by?: Author; answer?: Answer; insights?: Insight[]; requirementId?: string }

export interface Workspace {
  chat: Message[]; // một hội thoại cho cả phiên, còn nguyên khi chuyển trang
  addMessage: (m: Message) => void;
  clearChat: () => void;
  notify: (text: string) => void;
  tenders: Tender[];
  staff: Staff[];
  tasks: TaskSummary;
  company: Company;
  catalog: Catalog;
  ai: AiStatus;
  reuse: Reuse | null;
  files: StoredFile[];
  runs: Run[]; // mới nhất trước
  activity: Activity[];
  planned: Tender[]; // các gói đã có danh sách việc, tức là bộ tối ưu xét được
  who: string; // vai đang làm việc, chọn một lần ở góc menu; server vẫn kiểm tra quyền
  setWho: (id: string) => void;
  reload: () => void;
  opportunities: Opportunity[]; // đã xếp theo khuyến nghị rồi độ ưu tiên
  hours: Record<string, number>;
  setHours: (id: string, hours: number) => void;
  restoreHours: () => void;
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
  const [sharing, setSharing] = useState(true);
  const [solved, setSolved] = useState<{ key: string; plans: Workspace["plans"] } | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [who, setWho] = useState("NV1");
  const [chat, setChat] = useState<Message[]>([]);
  const [toast, setToast] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const hours = data && Object.fromEntries(data.staff.map((s) => [s.id, edited[s.id] ?? s.hours]));
  const key = hours && data ? JSON.stringify([hours, data.tasks.tasks]) : null; // đổi việc dùng chung cũng phải tính lại

  useEffect(() => {
    if (!key) return;
    let current = true;
    const timer = setTimeout(() => {
      const [body] = JSON.parse(key);
      Promise.all([api.optimize(true, body), api.optimize(false, body)]).then(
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

  const reset = () => run(async () => { await api.reset(); setEdited({}); setSharing(true); setChat([]); setWho("NV1"); }, TEXT.resetDone);

  const workspace: Workspace | null = data && hours && {
    ...data, who, setWho, chat, notify: (text) => setToast({ text }),
    addMessage: (m) => setChat((c) => [...c, m]),
    clearChat: () => setChat([]),
    reload, planned: data.tenders.filter((t) => hasTasks(data.tasks, t)), opportunities, hours, sharing, setSharing, plans, plan, planError, busy, run,
    setHours: (id, h) => setEdited((e) => ({ ...e, [id]: h })),
    restoreHours: () => setEdited({}),
    computing: !planError && solved?.key !== key,
  };
  return { workspace, error, reload, reset, toast };
}

/** Mở Copilot từ trong một trang; có câu hỏi thì hỏi luôn. */
export const OpenAssistContext = createContext<(question?: string) => void>(() => {});

/** Mở đoạn trích trong tài liệu gốc, tô sáng đúng chỗ. */
export interface SourceRef { kind: "requirement" | "evidence"; id: string }
export const OpenSourceContext = createContext<(ref: SourceRef) => void>(() => {});

export const WorkspaceContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  const w = useContext(WorkspaceContext);
  if (!w) throw new Error("Thiếu WorkspaceContext");
  return w;
}
