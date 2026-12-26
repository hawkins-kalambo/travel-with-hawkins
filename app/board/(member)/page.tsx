"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, CheckSquare, ChevronRight, FileText, TriangleAlert, type LucideIcon } from "lucide-react";
import { panel, panelTitle } from "@/app/components/booking/styles";
import { clock, fullDay, monthName, shortDay } from "@/lib/board";
import { waitText, type BoardNumbers } from "@/lib/boardNumbers";
import { useBoard } from "../_components/BoardProvider";
import { BoardNotice, BoardShell, change, Columns, SeatColumns } from "../_components/pieces";
import { useNumbers, type NumbersState } from "../_components/useNumbers";

const money = (value: number) => `MWK ${value.toLocaleString("en-US")}`;
const actionClass = "inline-flex min-h-11 flex-none items-center rounded-xl border-[1.5px] border-navy px-4 text-[15px] font-bold text-navy transition hover:bg-[#eef3fa]";

export default function BoardHome() {
  const { board } = useBoard();
  const state = useNumbers();
  // Hour in Malawi (UTC+2), for the greeting; the lists below use the same moment.
  const [now] = useState(() => Date.now());
  const hour = new Date(now + 2 * 3600_000).getUTCHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const report = board.newReport;
  const waiting: { key: string; icon: LucideIcon; title: string; note: string; action: string; href: string; newTab?: boolean }[] = [
    ...(report ? [{ key: "report", icon: FileText, title: `The ${monthName(report.month)} report`, note: `Sent ${shortDay(report.sentAt)}`, action: "Read", href: "/board/reports" }] : []),
    ...board.votes.filter((v) => v.open && !v.myChoice).map((v) => ({ key: v.id, icon: CheckSquare, title: v.question, note: `Vote closes ${shortDay(v.closesAt)}, ${clock(v.closesAt)}`, action: "Vote", href: "/board/votes" })),
    ...board.meetings.filter((m) => !m.cancelled && m.myReply === null && Date.parse(m.startsAt) > now).map((m) => ({ key: m.id, icon: CalendarDays, title: `${m.title}, ${shortDay(m.startsAt)}`, note: `${clock(m.startsAt)} to ${clock(m.endsAt)}`, action: "Reply", href: "/board/meetings" })),
    ...board.papers.filter((p) => !p.read).slice(0, 4).map((p) => ({ key: p.id, icon: FileText, title: p.title, note: `Added ${shortDay(p.createdAt)}`, action: "Read", href: `/api/board/papers/${p.id}`, newTab: true })),
  ];

  return (
    <BoardShell active="home" plan title={`${greeting}, ${board.advisor.name}`} subtitle={state.status === "ready" ? `${monthName(state.numbers.to)} so far` : "Your report on Travel with Hawkins"}>
      <Columns>
        {[
          <Headline key="numbers" state={state} />,
          <div key="side" className="contents">
            <section className={panel}>
              <h2 className={panelTitle}>Waiting for you</h2>
              {waiting.length === 0 ? (
                <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Nothing right now. Thank you.</p>
              ) : (
                <ul className="mt-1 divide-y divide-[#e6ebf3]">
                  {waiting.map(({ key, icon: Icon, title, note, action, href, newTab }) => (
                    <li key={key} className="flex items-center gap-3 py-3">
                      <span aria-hidden="true" className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-[#e4ecf7] text-navy"><Icon size={21} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{title}</p>
                        <p className="text-sm leading-snug text-slate-text">{note}</p>
                      </div>
                      {newTab ? <a href={href} target="_blank" rel="noreferrer" aria-label={`${action}: ${title}`} className={actionClass}>{action}</a> : <Link href={href} aria-label={`${action}: ${title}`} className={actionClass}>{action}</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {state.status === "ready" && <Care numbers={state.numbers} />}
            {board.update && (
              <section className="rounded-[20px] bg-navy p-5 text-white sm:p-7">
                <h2 className="text-lg font-extrabold leading-tight">From the founders</h2>
                <p className="mt-2 whitespace-pre-line text-base leading-relaxed text-white/90">{board.update.body}</p>
                <p className="mt-3 text-sm text-white/75">{board.update.author}, {shortDay(board.update.createdAt)}</p>
              </section>
            )}
          </div>,
        ]}
      </Columns>
    </BoardShell>
  );
}

function Headline({ state }: { state: NumbersState }) {
  if (state.status === "loading") return <div role="status" aria-label="Loading the numbers" className="h-80 animate-pulse rounded-[20px] bg-[#dfe7f2]" />;
  if (state.status === "error") return <BoardNotice tone="bad">{state.error}</BoardNotice>;
  if (state.status === "waiting") {
    return (
      <section className={panel}>
        <h2 className={panelTitle}>Counting starts on {fullDay(`${state.startsOn}T10:00:00Z`)}</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Bookings before that day were mostly tests, so we leave them out. From the first day you see seats booked, seats paid, money and service here.</p>
      </section>
    );
  }
  const { numbers: n } = state;
  const before = n.previous;
  const than = before ? monthName(before.to) : "";
  const unpaid = n.bookings.bookedSeats - n.bookings.paidSeats;
  const rows: { area: string; value: string; note: string }[] = [
    { area: "Bookings", value: `${n.bookings.paidSeats.toLocaleString("en-US")} paid ${n.bookings.paidSeats === 1 ? "seat" : "seats"}`, note: before ? change(n.bookings.paidSeats, before.paidSeats, than) : "First month" },
    { area: "Money", value: money(n.money.received), note: before ? change(n.money.received, before.received, than).replace("fewer", "less") : "First month" },
    { area: "Bus companies", value: `${n.companies.active} active`, note: n.companies.endingSoon.length ? `${n.companies.endingSoon.length} ${n.companies.endingSoon.length === 1 ? "paper ends" : "papers end"} soon` : "" },
    { area: "Customer service", value: waitText(n.service.replyMinutes), note: n.service.replyMinutes !== null ? "usual time to reply" : "" },
    { area: "Ambassadors", value: `${n.ambassadors.active} active`, note: n.ambassadors.paidSeats ? `brought ${n.ambassadors.paidSeats} paid ${n.ambassadors.paidSeats === 1 ? "seat" : "seats"}` : "" },
  ];
  return (
    <>
      <section className={panel}>
        <h2 className="text-[22px] font-extrabold leading-tight tracking-[-0.01em] text-navy">{n.bookings.paidSeats.toLocaleString("en-US")} {n.bookings.paidSeats === 1 ? "seat" : "seats"} paid in {monthName(n.to)}</h2>
        <p className="mt-1 text-base leading-snug text-[#43566a]">
          {[before ? `${change(n.bookings.paidSeats, before.paidSeats, `the whole of ${than}`)}.` : "This is the first month we count.", n.bookings.bookedSeats ? `${unpaid} of ${n.bookings.bookedSeats} booked seats ${unpaid === 1 ? "is" : "are"} not paid.` : ""].filter(Boolean).join(" ")}
        </p>
        <SeatColumns months={n.months.map((m) => ({ label: monthName(m.month, "short"), booked: m.bookedSeats, paid: m.paidSeats, now: m.month === n.to }))} />
      </section>
      <section className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
        <h2 className={`${panelTitle} px-5 pb-1 pt-5 sm:px-7`}>The five areas</h2>
        <ul className="divide-y divide-[#e6ebf3]">
          {rows.map((row) => (
            <li key={row.area}>
              <Link href="/board/numbers" className="flex min-h-16 items-center gap-3 px-5 py-2.5 transition hover:bg-[#f4f8fd] sm:px-7">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-snug text-slate-text">{row.area}</span>
                  <span className="block text-lg font-extrabold leading-tight">{row.value}</span>
                </span>
                <span className="max-w-[45%] text-right text-sm leading-snug text-[#43566a]">{row.note}</span>
                <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#8da2c2]" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Care({ numbers: n }: { numbers: BoardNumbers }) {
  const items: { title: string; note: string }[] = [
    ...n.companies.endingSoon.slice(0, 3).map((p) => ({ title: `${p.what} ends ${p.days === 0 ? "today" : p.days === 1 ? "tomorrow" : `in ${p.days} days`}`, note: p.what.startsWith("A bus") ? "A bus with an expired paper is taken off sale." : "The company needs to send a new one." })),
    ...(n.companies.incidentsOpen ? [{ title: `${n.companies.incidentsOpen} ${n.companies.incidentsOpen === 1 ? "incident is" : "incidents are"} still open`, note: "The team is working on it." }] : []),
    ...(n.service.ticketsOld ? [{ title: `${n.service.ticketsOld} ${n.service.ticketsOld === 1 ? "complaint is" : "complaints are"} older than 2 days`, note: "Waiting for the team's answer." }] : []),
    ...(n.service.requestsWaiting ? [{ title: `${n.service.requestsWaiting} ${n.service.requestsWaiting === 1 ? "request" : "requests"} for a taxi, car or tour not answered`, note: "Waiting for the team's answer." }] : []),
  ];
  if (!items.length) return null;
  return (
    <section className={panel}>
      <h2 className={panelTitle}>Needs care</h2>
      <ul className="mt-3 grid gap-3">
        {items.map((item) => (
          <li key={item.title} className="flex gap-3">
            <TriangleAlert size={21} aria-hidden="true" className="mt-0.5 flex-none text-orange-text" />
            <div>
              <p className="text-base font-bold leading-snug">{item.title}</p>
              <p className="text-sm leading-snug text-slate-text">{item.note}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
