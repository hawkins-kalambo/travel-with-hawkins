"use client";

import type { ReactNode } from "react";
import { BarChart3, CalendarDays, CheckSquare, ChevronRight, FileText, Home, MessageSquareText } from "lucide-react";
import JourneyBand from "@/app/components/booking/JourneyBand";
import PortalShell, { type PortalLink } from "@/app/components/portal/PortalShell";
import { panel } from "@/app/components/booking/styles";
import type { BoardPaper } from "@/lib/board";
import { useBoard } from "./BoardProvider";

export type BoardPage = "home" | "numbers" | "reports" | "advice" | "votes" | "meetings";

export function BoardShell({ active, title, subtitle, children, plan = false }: { active: BoardPage; title: string; subtitle?: ReactNode; children: ReactNode; plan?: boolean }) {
  const { board, signOut } = useBoard();
  const openVotes = board.votes.filter((vote) => vote.open && !vote.myChoice).length;
  const links: PortalLink[] = [
    { key: "home", label: "Home", href: "/board", icon: Home },
    { key: "numbers", label: "Numbers", href: "/board/numbers", icon: BarChart3 },
    { key: "reports", label: "Reports", href: "/board/reports", icon: FileText, badge: board.newReport ? 1 : 0 },
    { key: "advice", label: "Advice", href: "/board/advice", icon: MessageSquareText },
    { key: "votes", label: "Votes", href: "/board/votes", icon: CheckSquare, badge: openVotes },
    { key: "meetings", label: "Meetings", href: "/board/meetings", icon: CalendarDays },
  ];
  const steps = plan && board.update && board.update.planSteps.length > 1 ? board.update.planSteps : null;
  return (
    <PortalShell
      area="Board of Advisors"
      home="/board"
      links={links}
      active={active}
      person={{ name: board.advisor.name }}
      onSignOut={signOut}
      band={<JourneyBand title={title} subtitle={subtitle} {...(steps ? { step: Math.min(board.update!.planAt, steps.length), steps, stepsLabel: "Where our plan is", caption: "Where our plan is" } : {})} />}
    >
      {children}
    </PortalShell>
  );
}

export function Columns({ children }: { children: [ReactNode, ReactNode] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] lg:gap-6 print:block">
      <div className="grid min-w-0 content-start gap-4 lg:gap-6 print:block">{children[0]}</div>
      <div className="grid min-w-0 content-start gap-4 lg:gap-6 print:block">{children[1]}</div>
    </div>
  );
}

const TONES = { good: "bg-[#e6f4ec] text-[#0f6b38]", wait: "bg-orange-soft text-orange-text", plain: "bg-[#e4ecf7] text-navy", bad: "bg-red-100 text-red-800" };
export function Pill({ tone = "plain", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return <span className={`inline-block flex-none whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-bold leading-tight ${TONES[tone]}`}>{children}</span>;
}

export function BoardNotice({ tone, children }: { tone: "good" | "bad"; children: ReactNode }) {
  return <p role={tone === "bad" ? "alert" : "status"} className={`rounded-xl px-4 py-3 text-[15px] font-semibold ${tone === "bad" ? "bg-red-100 text-red-800" : "bg-[#e6f4ec] text-[#0f6b38]"}`}>{children}</p>;
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={panel}>
      <h2 className="text-lg font-extrabold leading-tight text-navy">{title}</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">{children}</p>
    </section>
  );
}

export function PaperLink({ paper }: { paper: BoardPaper }) {
  return (
    <a href={`/api/board/papers/${paper.id}`} target="_blank" rel="noreferrer" className="flex min-h-14 items-center gap-3 rounded-xl bg-[#eef3fa] px-4 py-2.5 transition hover:bg-[#e2eaf5] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
      <FileText size={22} aria-hidden="true" className="flex-none text-navy" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{paper.title}</span>
        <span className="block text-sm text-slate-text">PDF</span>
      </span>
      {paper.read ? <Pill tone="good">Read</Pill> : <Pill tone="wait">New</Pill>}
      <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#8da2c2]" />
    </a>
  );
}

/** Seats booked each month, with the paid part filled in. */
export function SeatColumns({ months }: { months: { label: string; booked: number; paid: number; now: boolean }[] }) {
  const most = Math.max(1, ...months.map((m) => m.booked));
  const tall = 150;
  return (
    <figure className="mt-5">
      <div className="flex items-end gap-2 sm:gap-3">
        {months.map((m) => (
          <div key={m.label} className="flex min-w-0 max-w-24 flex-1 flex-col items-center text-sm" title={`${m.label}: ${m.booked} booked, ${m.paid} paid`}>
            <span className="mb-1 font-semibold text-[#43566a]">{m.booked}</span>
            <div className="flex w-full max-w-12 flex-col gap-0.5">
              {m.booked > m.paid && <span className="block w-full rounded-t bg-[#c3cfe1]" style={{ height: Math.max(3, ((m.booked - m.paid) / most) * tall) }} />}
              {m.paid > 0 && (
                <span className={`grid w-full place-items-center bg-navy font-bold text-white ${m.booked > m.paid ? "" : "rounded-t"}`} style={{ height: Math.max(3, (m.paid / most) * tall) }}>
                  {(m.paid / most) * tall >= 22 ? m.paid : ""}
                </span>
              )}
              {m.booked === 0 && <span className="block h-0.5 w-full bg-[#c3cfe1]" />}
            </div>
            <span className={`mt-1.5 truncate ${m.now ? "font-bold text-navy-midnight" : "text-slate-text"}`}>{m.label}</span>
          </div>
        ))}
      </div>
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-text">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-navy" />Paid</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded-sm bg-[#c3cfe1]" />Booked, not paid</span>
        <span>All booked on top</span>
      </figcaption>
      <table className="sr-only">
        <caption>Seats booked and paid each month</caption>
        <thead><tr><th>Month</th><th>Booked</th><th>Paid</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.label}><td>{m.label}</td><td>{m.booked}</td><td>{m.paid}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}

export function Facts({ rows }: { rows: { label: string; value: ReactNode; pill?: ReactNode }[] }) {
  return (
    <dl className="mt-2 divide-y divide-[#e6ebf3]">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-[15px] leading-snug text-[#43566a]">{row.label}</dt>
          <dd className="flex flex-wrap items-center justify-end gap-2 text-right text-base font-bold">{row.value}{row.pill}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "12 more than November", or that nothing changed. */
export function change(now: number, before: number | undefined, than: string): string {
  if (before === undefined) return "";
  if (now === before) return `The same as ${than}`;
  return `${Math.abs(now - before).toLocaleString("en-US")} ${now > before ? "more" : "fewer"} than ${than}`;
}
