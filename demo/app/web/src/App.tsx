import { useState } from "react";
import { api } from "./api";
import { ErrorNote, useLoad } from "./ui";
import Requirements from "./tabs/Requirements";
import BidExpand from "./tabs/BidExpand";
import BidScale from "./tabs/BidScale";
import BidWin from "./tabs/BidWin";

const TABS = [
  ["Yêu cầu", Requirements],
  ["BidExpand", BidExpand],
  ["BidScale", BidScale],
  ["BidWin", BidWin],
] as const;

export default function App() {
  const [tab, setTab] = useState(0);
  const [session, setSession] = useState(0); // đổi sau khi reset để mọi tab tải lại
  const [resetError, setResetError] = useState<string | null>(null);
  const { data: tenders, error } = useLoad(api.tenders, [session, tab]);
  const Tab = TABS[tab][1];

  const reset = () =>
    api.reset().then(
      () => { setResetError(null); setSession((s) => s + 1); },
      (e: Error) => setResetError(e.message),
    );

  return (
    <>
      <header>
        <strong className="brand">BidScale AI</strong>
        <nav aria-label="Các bước">
          {TABS.map(([name], i) => (
            <button key={name} aria-current={i === tab ? "page" : undefined} onClick={() => setTab(i)}>
              {i + 1}. {name}
            </button>
          ))}
        </nav>
        <span className="prototype">Prototype · Dữ liệu công ty giả lập</span>
        <button className="quiet" onClick={reset}>Đặt lại</button>
      </header>
      <main>
        <ErrorNote message={error ?? resetError} />
        {tenders ? <Tab key={`${tab}-${session}`} tenders={tenders} /> : !error && <p>Đang tải…</p>}
      </main>
    </>
  );
}
