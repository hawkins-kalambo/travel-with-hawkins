"use client";

import { useState } from "react";
import { count, dayName } from "@/app/components/portal/look";

/** Seats booked on each of the last 14 days: paid at the bottom, not paid on top. */
export default function SeatDays({ days }: { days: { date: string; paid: number; unpaid: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(4, ...days.map((day) => day.paid + day.unpaid));
  const total = days.reduce((sum, day) => ({ paid: sum.paid + day.paid, unpaid: sum.unpaid + day.unpaid }), { paid: 0, unpaid: 0 });
  const now = at === null ? null : days[at];
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[15px]" aria-live="polite">
        <span className="w-full font-semibold text-slate-text">{now ? dayName(now.date, true) : "The last 14 days"}</span>
        <span className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[#2a5bb8]" /><span className="font-bold">{count((now ?? total).paid, "seat")} paid</span></span>
        <span className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-orange" /><span className="font-bold">{(now ?? total).unpaid} not paid</span></span>
      </figcaption>
      <div className="mt-3 grid h-[124px] items-end border-b border-[#c2cedf]" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }} onMouseLeave={() => setAt(null)}>
        {days.map((day, index) => (
          <button
            key={day.date}
            type="button"
            onMouseEnter={() => setAt(index)}
            onFocus={() => setAt(index)}
            onBlur={() => setAt(null)}
            onClick={() => setAt(index)}
            aria-label={`${dayName(day.date, true)}: ${count(day.paid, "seat")} paid, ${day.unpaid} not paid`}
            className={`flex h-full flex-col justify-end gap-[2px] rounded-t-md px-[2px] pt-1 outline-none sm:px-1 ${at === index ? "bg-[#eef3fa]" : ""}`}
          >
            {day.unpaid > 0 && <span className="w-full rounded-t-[4px] bg-orange" style={{ height: `${(day.unpaid / top) * 100}%` }} />}
            {day.paid > 0 && <span className={`w-full bg-[#2a5bb8] ${day.unpaid ? "" : "rounded-t-[4px]"}`} style={{ height: `${(day.paid / top) * 100}%` }} />}
          </button>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-[13px] text-slate-text"><span>{dayName(days[0].date)}</span><span>{dayName(days[days.length - 1].date)}</span></div>
    </figure>
  );
}
