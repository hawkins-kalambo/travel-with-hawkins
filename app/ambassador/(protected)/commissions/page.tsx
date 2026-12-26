"use client";

import { formatMwk } from "@/lib/currency";
import { stageOf, type Stage } from "@/lib/ambassadorEarnings";
import { nextPayDay, payWords } from "@/lib/ambassadorPay";
import { count, longDay, Panel, today } from "@/app/components/portal/look";
import { useAmbassador } from "../../_components/AmbassadorProvider";
import HowItWorks from "../../_components/HowItWorks";
import PersonRow from "../../_components/PersonRow";

const ROAD: { stage: Exclude<Stage, "lost">; name: string; note: string; dot: string }[] = [
  { stage: "unpaid", name: "Not paid yet", note: "The traveller booked, but has not paid for the seat.", dot: "border-[4px] border-orange bg-white" },
  { stage: "checking", name: "We are checking", note: "The traveller paid. Our team looks at the booking.", dot: "border-[4px] border-navy bg-white" },
  { stage: "ready", name: "Earned", note: "This is yours. We pay it to you next.", dot: "bg-[#168c4b]" },
  { stage: "paid", name: "Paid to you", note: "Money you already got from us.", dot: "bg-navy" },
];
const monthOf = (value: string | null | undefined) => (/^\d{4}-\d{2}/.test(String(value ?? "")) ? new Date(`${String(value).slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) : "Earlier");

export default function AmbassadorMoneyPage() {
  const { me, origin, people, totals, pay } = useAmbassador();
  const now = today();
  const rows = people.filter((row) => stageOf(row, now) !== "lost");
  const months = [...new Set(rows.map((row) => monthOf(row.created_at)))];
  const payDay = nextPayDay(pay, now);
  const earned = totals.ready.money + totals.paid.money;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-6">
      <section className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
        <div className="bg-navy px-5 py-6 text-white sm:px-7">
          <h2 className="text-[15px] font-semibold text-[#dbe4f2]">Everything you earned</h2>
          <p className="mt-1 text-[40px] font-extrabold leading-none tracking-[-0.03em] tabular-nums sm:text-[48px]">{formatMwk(earned)}</p>
          <p className="mt-2 text-[15px] leading-snug text-[#dbe4f2]">From {count(totals.ready.people + totals.paid.people, "booking")}</p>
        </div>
        <ul className="divide-y divide-[#e6ebf3] px-5 sm:px-7">
          {ROAD.map(({ stage, name, note, dot }) => (
            <li key={stage} className="flex items-start gap-3.5 py-4">
              <span aria-hidden="true" className={`mt-1 h-[18px] w-[18px] flex-none rounded-full ${dot}`} />
              <div className="min-w-0 flex-1"><p className="text-base font-bold leading-snug">{name}</p><p className="text-[15px] leading-snug text-slate-text">{note}</p></div>
              <p className="flex-none text-right text-base font-extrabold tabular-nums text-navy">{formatMwk(totals[stage].money)}<span className="block text-sm font-normal text-slate-text">{count(totals[stage].people, "booking")}</span></p>
            </li>
          ))}
        </ul>
        <p className="border-t border-[#e6ebf3] bg-[#f4f8fd] px-5 py-4 text-[15px] leading-relaxed text-[#27394d] sm:px-7"><span className="font-bold">When we pay:</span> {payWords(pay).replace(/^E/, "e")}{payDay && <> Next pay day: <span className="font-bold">{payDay === now ? "today" : longDay(payDay)}</span>.</>}</p>
      </section>
      {rows.length === 0 ? (
        <HowItWorks pay={pay} />
      ) : (
        <Panel title="Each booking">
          {months.map((month) => (
            <div key={month} className="mt-4 first-of-type:mt-3">
              <h3 className="rounded-lg bg-[#eef3fa] px-3 py-2 text-[15px] font-bold text-navy">{month}</h3>
              <ul className="divide-y divide-[#e6ebf3]">{rows.filter((row) => monthOf(row.created_at) === month).map((row) => <PersonRow key={row.id} row={row} me={me.full_name ?? ""} origin={origin} />)}</ul>
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}
