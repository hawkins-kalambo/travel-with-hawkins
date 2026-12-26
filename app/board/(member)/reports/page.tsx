"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronRight, FileSpreadsheet, FileText } from "lucide-react";
import { panel, panelTitle, primaryButton } from "@/app/components/booking/styles";
import { BOARD_COUNTS_FROM, fullDay, shortDay } from "@/lib/board";
import { dueMonth, fullMonth, sendDay, type ReportSummary } from "@/lib/boardReport";
import { useBoard } from "../../_components/BoardProvider";
import { BoardNotice, BoardShell, Columns, Pill } from "../../_components/pieces";
import ReportCover from "../../_components/ReportCover";

type SentReport = ReportSummary & { sentAt: string; read: boolean };
type State = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; reports: SentReport[] };

const file = (month: string, name: string) => `/api/board/reports/${month}/${name}`;
const EXCEL = [
  { file: "financial.xlsx", title: "Financial report", note: "Money in, money out and what is left" },
  { file: "progress.xlsx", title: "Progress report", note: "Seats, buses, service, advice and votes" },
];

export default function ReportsPage() {
  const { reload } = useBoard();
  const [state, setState] = useState<State>({ status: "loading" });
  const load = useCallback(async () => {
    const data = await fetch("/api/board/reports", { cache: "no-store" }).then((res) => res.json()).catch(() => null);
    setState(data?.success ? { status: "ready", reports: data.reports } : { status: "error", error: String(data?.error ?? "We could not load the reports. Check your connection.") });
  }, []);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(first);
  }, [load]);

  const [now] = useState(() => Date.now());
  const reports = state.status === "ready" ? state.reports : [];
  const [latest, ...older] = reports;
  const due = dueMonth(now);
  // The next one to come: last month's if it has not been sent yet, or this month's.
  const next = !due ? BOARD_COUNTS_FROM.slice(0, 7) : latest?.month === due ? sendDay(due).slice(0, 7) : due;
  const comes = Date.parse(`${sendDay(next)}T10:00:00Z`) > now ? `It comes on ${fullDay(`${sendDay(next)}T10:00:00Z`)}, and you get an email.` : "The team is still checking it. You get an email when it is ready.";
  const opened = (month: string) => {
    setState((old) => (old.status === "ready" ? { ...old, reports: old.reports.map((r) => (r.month === month ? { ...r, read: true } : r)) } : old));
    // The menu's badge goes once the server has noted that it was opened.
    window.setTimeout(() => void reload(), 4000);
  };

  return (
    <BoardShell active="reports" title="Reports" subtitle="A new report every month">
      {state.status === "loading" && <div role="status" aria-label="Loading the reports" className="h-[480px] animate-pulse rounded-[20px] bg-[#dfe7f2]" />}
      {state.status === "error" && <BoardNotice tone="bad">{state.error}</BoardNotice>}
      {state.status === "ready" && (
        <Columns>
          {[
            latest ? (
              <article key="latest" aria-label={`Report for ${fullMonth(latest.month)}`} className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
                <ReportCover report={latest} />
                <div className="grid gap-3 p-5 sm:p-7">
                  <a href={file(latest.month, "report.pdf")} target="_blank" rel="noreferrer" onClick={() => opened(latest.month)} className={`${primaryButton} w-full`}>
                    <FileText size={20} aria-hidden="true" />Open the full report
                  </a>
                  <div className="grid gap-2 sm:grid-cols-2">{EXCEL.map((item) => <ExcelLink key={item.file} href={file(latest.month, item.file)} title={item.title} note={item.note} />)}</div>
                  <p className="text-sm text-slate-text">The full report is a PDF of 5 pages. The other two open in Excel. Sent {shortDay(latest.sentAt)}.</p>
                </div>
              </article>
            ) : (
              <section key="none" className={panel}>
                <h2 className={panelTitle}>The first report is for {fullMonth(next)}</h2>
                <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">{comes} It shows the seats, the money, the buses and what we agreed to do, as a PDF and for Excel.</p>
              </section>
            ),
            <div key="side" className="contents">
              {latest?.comment && (
                <section className="rounded-[20px] bg-navy p-5 text-white sm:p-7">
                  <h2 className="text-lg font-extrabold leading-tight">From the founders</h2>
                  <p className="mt-2 whitespace-pre-line text-base leading-relaxed text-white/90 [overflow-wrap:anywhere]">{latest.comment.body}</p>
                  <p className="mt-3 text-sm text-white/75">{latest.comment.author}</p>
                </section>
              )}
              {older.length > 0 && (
                <section className={panel}>
                  <h2 className={panelTitle}>Earlier reports</h2>
                  <ul className="mt-1 divide-y divide-[#e6ebf3]">
                    {older.map((report) => (
                      <li key={report.month} className="py-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-base font-bold leading-snug">{fullMonth(report.month)}</p>
                            <p className="text-sm leading-snug text-slate-text">{report.headline}</p>
                          </div>
                          {!report.read && <Pill tone="wait">New</Pill>}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <a href={file(report.month, "report.pdf")} target="_blank" rel="noreferrer" onClick={() => opened(report.month)} aria-label={`Full report, ${fullMonth(report.month)}`} className={smallLink}>PDF</a>
                          {EXCEL.map((item) => <a key={item.file} href={file(report.month, item.file)} aria-label={`${item.title}, ${fullMonth(report.month)}, for Excel`} className={smallLink}>{item.title.replace(" report", "")}</a>)}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {latest && (
                <section className={panel}>
                  <h2 className={panelTitle}>Next: {fullMonth(next)}</h2>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">{comes}</p>
                </section>
              )}
            </div>,
          ]}
        </Columns>
      )}
    </BoardShell>
  );
}

const smallLink = "inline-flex min-h-11 items-center rounded-xl border-[1.5px] border-navy px-3.5 text-[15px] font-bold text-navy transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40";

function ExcelLink({ href, title, note }: { href: string; title: string; note: string }) {
  return (
    <a href={href} className="flex min-h-16 items-center gap-3 rounded-xl bg-[#eef3fa] px-4 py-2.5 transition hover:bg-[#e2eaf5] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
      <FileSpreadsheet size={22} aria-hidden="true" className="flex-none text-[#0f6b38]" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold leading-snug">{title}<span className="sr-only">, for Excel</span></span>
        <span className="block text-sm leading-snug text-slate-text">{note}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#8da2c2]" />
    </a>
  );
}
