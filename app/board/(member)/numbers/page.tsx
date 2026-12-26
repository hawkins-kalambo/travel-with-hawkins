"use client";

import { useState } from "react";
import { Lock, Printer } from "lucide-react";
import { panel, panelTitle } from "@/app/components/booking/styles";
import { addMonths, BOARD_COUNTS_FROM, fullDay, malawiDay, monthName } from "@/lib/board";
import { waitText, type BoardNumbers } from "@/lib/boardNumbers";
import { BoardNotice, BoardShell, change, Columns, Empty, Facts, Pill, SeatColumns } from "../../_components/pieces";
import { useNumbers } from "../../_components/useNumbers";

const money = (value: number) => `MWK ${value.toLocaleString("en-US")}`;
const FIRST = BOARD_COUNTS_FROM.slice(0, 7);
const SPANS = [{ value: 1, label: "Month" }, { value: 3, label: "3 months" }, { value: 12, label: "Year" }];

const withYear = (month: string) => `${monthName(month)} ${month.slice(0, 4)}`;
const range = (from: string, to: string) => (from === to ? withYear(from) : `${monthName(from)} to ${withYear(to)}`);

export default function BoardNumbersPage() {
  const [current] = useState(() => malawiDay(Date.now()).slice(0, 7));
  const [month, setMonth] = useState(current);
  const [span, setSpan] = useState(1);
  const state = useNumbers(month, span);
  const months: string[] = [];
  for (let m = current; m >= FIRST && months.length < 24; m = addMonths(m, -1)) months.push(m);
  const chip = (on: boolean) => `inline-flex min-h-12 items-center gap-2 rounded-xl px-4 text-[15px] font-bold transition ${on ? "bg-navy text-white" : "bg-white text-navy shadow-[0_2px_8px_rgba(11,25,49,0.07)] hover:bg-[#eef3fa]"}`;

  const n = state.status === "ready" ? state.numbers : null;
  return (
    <BoardShell active="numbers" title="Numbers" subtitle={n ? `${range(n.from, n.to)}${n.previous ? `, compared with ${range(n.previous.from, n.previous.to)}` : ""}` : "How the business is doing"}>
      {state.status !== "waiting" && (
        <div className="mb-4 flex flex-wrap gap-2 print:hidden lg:mb-6">
          <div role="group" aria-label="Period" className="flex gap-2">
            {SPANS.map((item) => (
              <button key={item.value} type="button" aria-pressed={span === item.value} onClick={() => setSpan(item.value)} className={chip(span === item.value)}>{item.label}</button>
            ))}
          </div>
          {months.length > 1 && (
            <select aria-label="Up to which month" value={month} onChange={(event) => setMonth(event.target.value)} className="min-h-12 rounded-xl border-0 bg-white px-3 text-base font-bold text-navy shadow-[0_2px_8px_rgba(11,25,49,0.07)] outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
              {months.map((m) => <option key={m} value={m}>{withYear(m)}</option>)}
            </select>
          )}
          <button type="button" onClick={() => window.print()} disabled={!n} className={`${chip(false)} disabled:opacity-60 sm:ml-auto`}><Printer size={18} aria-hidden="true" />Save as PDF</button>
        </div>
      )}
      {state.status === "loading" && <div role="status" aria-label="Loading the numbers" className="h-96 animate-pulse rounded-[20px] bg-[#dfe7f2]" />}
      {state.status === "error" && <BoardNotice tone="bad">{state.error}</BoardNotice>}
      {state.status === "waiting" && <Empty title={`Counting starts on ${fullDay(`${state.startsOn}T10:00:00Z`)}`}>Bookings before that day were mostly tests, so we leave them out.</Empty>}
      {n && <Numbers n={n} />}
    </BoardShell>
  );
}

function Numbers({ n }: { n: BoardNumbers }) {
  const before = n.previous;
  const than = before ? range(before.from, before.to) : "";
  const most = Math.max(1, n.bookings.bookedSeats);
  const steps = [
    { label: "seats booked", value: n.bookings.bookedSeats, tone: "bg-[#c3cfe1]" },
    { label: "paid", value: n.bookings.paidSeats, tone: "bg-[#3a5487]" },
    { label: "travelled", value: n.bookings.travelledSeats, tone: "bg-navy" },
  ];
  const roadMost = Math.max(1, ...n.bookings.roads.map((r) => r.seats));
  const paidMost = Math.max(1, ...n.months.map((m) => m.received));
  return (
    <Columns>
      {[
        <div key="main" className="contents print:block">
          <section className={panel}>
            <h2 className={panelTitle}>Money</h2>
            <p className="mt-2 text-[34px] font-extrabold leading-none tracking-[-0.03em] text-navy sm:text-[40px]">{money(n.money.received)}</p>
            <p className="mt-2 text-base leading-snug text-[#43566a]">Booking fees received. {before ? `${change(n.money.received, before.received, than).replace("fewer", "less")}.` : "This is the first period we count."}</p>
            {n.months.length > 1 && (
              <figure className="mt-5">
                <div className="flex items-end gap-2 sm:gap-3">
                  {n.months.map((m) => (
                    <div key={m.month} className="flex min-w-0 max-w-24 flex-1 flex-col items-center text-sm" title={`${withYear(m.month)}: ${money(m.received)}`}>
                      <span className="mb-1 font-bold">{Math.round(m.received / 1000).toLocaleString("en-US")}</span>
                      <span className="block w-full max-w-12 rounded-t bg-navy" style={{ height: Math.max(3, (m.received / paidMost) * 110) }} />
                      <span className={`mt-1.5 ${m.month === n.to ? "font-bold" : "text-slate-text"}`}>{monthName(m.month, "short")}</span>
                    </div>
                  ))}
                </div>
                <figcaption className="mt-2 text-sm text-slate-text">Thousands of MWK</figcaption>
              </figure>
            )}
            <Facts rows={[{ label: "Refunds paid", value: money(n.money.refunds) }, { label: "Ambassador commission", value: money(n.money.commission) }, { label: "Left after both", value: money(n.money.left) }]} />
          </section>
          <section className={panel}>
            <h2 className={panelTitle}>Bookings</h2>
            <ul className="mt-4 grid gap-3">
              {steps.map((step) => (
                <li key={step.label}>
                  <p className="flex items-baseline gap-1.5 text-base"><b className="text-lg font-extrabold">{step.value.toLocaleString("en-US")}</b>{step.label}</p>
                  <div className="mt-1 h-3.5 overflow-hidden rounded-r bg-[#eef3fa]"><div className={`h-full rounded-r ${step.tone}`} style={{ width: `${(step.value / most) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
            {n.months.length > 1 && <SeatColumns months={n.months.map((m) => ({ label: monthName(m.month, "short"), booked: m.bookedSeats, paid: m.paidSeats, now: m.month === n.to }))} />}
            {n.bookings.roads.length > 0 && (
              <>
                <h3 className="mt-6 text-base font-extrabold">Paid seats by road</h3>
                <ul className="mt-3 grid gap-2.5">
                  {n.bookings.roads.slice(0, 5).map((road) => (
                    <li key={road.road} className="grid grid-cols-[1fr_2.5rem] items-center gap-x-3">
                      <span className="col-span-2 text-[15px] text-[#43566a]">{road.road}</span>
                      <span className="block h-3.5 rounded-r bg-navy" style={{ width: `${(road.seats / roadMost) * 100}%` }} />
                      <b className="text-right">{road.seats}</b>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>,
        <div key="side" className="contents print:block">
          <section className={panel}>
            <h2 className={panelTitle}>Bus companies and safety</h2>
            <Facts
              rows={[
                { label: "Active companies", value: n.companies.active },
                { label: "Buses with valid papers", value: `${n.companies.busesWithPapers} of ${n.companies.buses}`, pill: n.companies.endingSoon.length ? <Pill tone="wait">{n.companies.endingSoon.length} ending soon</Pill> : null },
                { label: "Incidents", value: n.companies.incidents, pill: n.companies.incidentsOpen ? <Pill tone="wait">{n.companies.incidentsOpen} open</Pill> : n.companies.incidents ? <Pill tone="good">All closed</Pill> : null },
                { label: "Traveller rating", value: n.companies.rating === null ? "No ratings yet" : `${n.companies.rating} out of 5`, pill: n.companies.ratings ? <span className="text-sm font-normal text-slate-text">from {n.companies.ratings}</span> : null },
              ]}
            />
          </section>
          <section className={panel}>
            <h2 className={panelTitle}>Customer service</h2>
            <Facts
              rows={[
                { label: "Usual time to reply", value: waitText(n.service.replyMinutes) },
                { label: "Complaints solved", value: n.service.ticketsSolved },
                { label: "Complaints open", value: n.service.ticketsOpen },
                { label: "Taxi, car and tour requests", value: n.service.requests, pill: n.service.requestsWaiting ? <Pill tone="wait">{n.service.requestsWaiting} waiting</Pill> : null },
              ]}
            />
          </section>
          <section className={panel}>
            <h2 className={panelTitle}>Ambassadors and marketing</h2>
            <Facts rows={[{ label: "Active ambassadors", value: n.ambassadors.active }, { label: "Paid seats they brought", value: n.ambassadors.paidSeats }, { label: "First-time travellers", value: n.ambassadors.firstTimers }]} />
          </section>
          <p className="flex gap-3 px-1 text-[15px] leading-snug text-[#43566a]"><Lock size={18} aria-hidden="true" className="mt-0.5 flex-none" />These are totals only. Names, phone numbers and single payments are never shown here. Tests are left out.</p>
        </div>,
      ]}
    </Columns>
  );
}
