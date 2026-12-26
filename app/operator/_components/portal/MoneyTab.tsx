"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { PAYOUT_METHODS, type EarningsData } from "./EarningsView";
import { count, Panel, Say, Waiting } from "./look";

const short = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Blantyre" });
const money = (n: number) => (n ? formatMwk(n) : "0");

type Week = EarningsData["weeks"][number];
const weekName = (week: Week, index: number) => (index === 0 ? "This week" : index === 1 ? "Last week" : `${short(week.weekStart)} to ${short(week.weekEnd)}`);

/** What the company earned, what is still due to it, and every payment made. */
export default function MoneyTab() {
  const [data, setData] = useState<EarningsData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const id = window.setTimeout(async () => {
      try {
        const result = await (await authFetch("/api/operators/earnings")).json();
        if (result.success) setData(result);
        else setError(result.error || "We could not load your money");
      } catch {
        setError("We could not reach the server. Check your connection.");
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  if (error) return <Say tone="bad">{error}</Say>;
  if (!data) return <Panel><Waiting>Loading your money</Waiting></Panel>;

  const owes = data.due < 0;
  const commission = data.totals.commission > 0;
  // Weeks before the first trip or fare say nothing, so they stay out.
  const lastBusy = data.weeks.reduce((last, week, index) => (week.tripsRun || week.seatsSold || week.faresOnline || week.faresCash || week.paidOut ? index : last), 0);
  const weeks = data.weeks.slice(0, lastBusy + 1);
  const rows = (week: Week): [string, string][] => [
    ["Trips", String(week.tripsRun)],
    ["Seats", String(week.seatsSold)],
    ["Fares paid online", money(week.faresOnline)],
    ["Fares paid in cash", money(week.faresCash)],
    ...(commission ? ([["Commission", money(week.commission)]] as [string, string][]) : []),
    ["Paid to you", money(week.paidOut)],
  ];

  return (
    <div className="grid gap-4 lg:gap-6">
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-6">
        <section className="rounded-[20px] bg-navy p-5 text-white shadow-[0_4px_14px_rgba(11,25,49,0.16)] sm:p-7">
          <h2 className="text-base font-bold">{owes ? "You owe Travel with Hawkins" : "We will pay you"}</h2>
          <p className="mt-1.5 whitespace-nowrap text-[36px] font-extrabold leading-none tracking-[-0.03em] tabular-nums sm:text-[42px]">{formatMwk(Math.abs(data.due))}</p>
          <p className="mt-3 text-[15px] leading-snug text-[#dbe4f2]">{data.lastPayout ? `Last payment: ${formatMwk(data.lastPayout.amount)} on ${when(data.lastPayout.paid_at)}` : "No payments yet"}</p>
          <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-white/20 pt-4">
            <div><dt className="text-sm leading-snug text-[#c3cfe1]">Paid online, so we hold it for you</dt><dd className="mt-0.5 text-lg font-extrabold tabular-nums">{formatMwk(data.totals.faresOnline)}</dd></div>
            <div><dt className="text-sm leading-snug text-[#c3cfe1]">Paid in cash, so you have it already</dt><dd className="mt-0.5 text-lg font-extrabold tabular-nums">{formatMwk(data.totals.faresCash)}</dd></div>
          </dl>
        </section>

        <Panel title="Payments to you">
          {data.payouts.length === 0 ? (
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">None yet. Each payment shows here with its reference.</p>
          ) : (
            <ul className="mt-2 divide-y divide-[#e6ebf3]">
              {data.payouts.map((payout) => (
                <li key={payout.id} className="py-3 last:pb-0">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="text-lg font-extrabold tabular-nums">{formatMwk(payout.amount)}</span><span className="text-[15px] text-slate-text">{when(payout.paid_at)}</span></p>
                  <p className="text-[15px] leading-snug text-[#43566a] [overflow-wrap:anywhere]">{PAYOUT_METHODS[payout.method] ?? payout.method}, reference {payout.reference}</p>
                  {payout.note && <p className="text-sm text-slate-text">{payout.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:gap-6">
        <Panel title="Week by week">
          {/* Phone: one block a week. */}
          <ul className="mt-2 divide-y divide-[#e6ebf3] lg:hidden">
            {weeks.map((week, index) => (
              <li key={week.weekStart}>
                <details open={index === 0} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
                    <span><span className="block text-base font-bold">{weekName(week, index)}</span><span className="block text-sm text-slate-text">{count(week.tripsRun, "trip")}, {count(week.seatsSold, "seat")}</span></span>
                    <span className="text-lg font-extrabold tabular-nums">{formatMwk(week.faresOnline + week.faresCash - week.commission)}</span>
                  </summary>
                  <dl className="grid gap-1.5 pb-4">
                    {rows(week).slice(2).map(([label, value]) => <div key={label} className="flex justify-between gap-4 text-[15px]"><dt className="text-[#43566a]">{label}</dt><dd className="font-bold tabular-nums">{value}</dd></div>)}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
          {/* Computer: a statement to read across. */}
          <table className="mt-4 hidden w-full text-left text-[15px] tabular-nums lg:table">
            <thead>
              <tr className="border-b-2 border-navy align-bottom text-sm text-[#43566a]">
                <th className="pb-2 pr-3 font-semibold">Week</th>
                {rows(weeks[0]).map(([label]) => <th key={label} className="pb-2 pl-3 text-right font-semibold">{label}</th>)}
                <th className="pb-2 pl-3 text-right font-semibold">You earned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e6ebf3]">
              {weeks.map((week, index) => (
                <tr key={week.weekStart}>
                  <th className="whitespace-nowrap py-3 pr-3 font-bold">{weekName(week, index)}</th>
                  {rows(week).map(([label, value]) => <td key={label} className="whitespace-nowrap py-3 pl-3 text-right">{value.replace("MWK ", "")}</td>)}
                  <td className="whitespace-nowrap py-3 pl-3 text-right font-extrabold">{money(week.faresOnline + week.faresCash - week.commission).replace("MWK ", "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 hidden text-sm text-slate-text lg:block">Money is in Malawi kwacha (MWK).</p>
        </Panel>

        <Panel title="How your money works">
          <ul className="mt-2.5 grid gap-2.5 text-[15px] leading-relaxed text-[#27394d]">
            <li><span className="font-bold">Bus tickets:</span> the whole fare is yours. We only keep the booking fee, which the passenger pays on top.</li>
            <li><span className="font-bold">Airport trips and car hire:</span> we keep the commission you agreed with us.</li>
            <li><span className="font-bold">Paid online:</span> the money comes to us first, and we send you your share.</li>
            <li><span className="font-bold">Paid in cash:</span> you keep it. If there is commission on it, we take it from your next payment.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
