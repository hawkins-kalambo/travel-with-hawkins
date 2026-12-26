"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { bookingFigures, type Figures } from "@/lib/bookingFigures";
import type { BookingRecord } from "@/lib/bookingTypes";
import { formatMwk } from "@/lib/currency";
import { count, Panel, Say, Waiting } from "@/app/components/portal/look";

/** Every booking and payment since the start, without test companies. */
export default function BookingOverview() {
  const [figures, setFigures] = useState<Figures | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const result = (await (await authFetch("/api/admin/bookings", { cache: "no-store" })).json()) as { success?: boolean; error?: string; bookings?: BookingRecord[]; testOperators?: string[] };
        if (cancelled) return;
        if (!result.success) return setError(result.error || "We could not load the figures.");
        const test = new Set(result.testOperators ?? []);
        setFigures(bookingFigures((result.bookings ?? []).filter((booking) => !test.has(booking.operatorId ?? ""))));
      } catch {
        if (!cancelled) setError("We could not reach the server.");
      }
    };
    const id = window.setTimeout(() => void load(), 0);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, []);

  if (error) return <Say tone="bad">{error}</Say>;
  if (!figures) return <Panel title="All figures"><Waiting>Adding everything up</Waiting></Panel>;
  const facts: [string, number][] = [["Bookings", figures.bookings], ["Seats", figures.seats], ["Travellers", figures.travellers], ["Finished", figures.finished], ["Cancelled", figures.cancelled], ["Not paid in time", figures.notPaidInTime]];
  return (
    <Panel title="All figures" note="Since the first booking. Test companies are left out.">
      <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
        {facts.map(([label, value]) => <div key={label}><dt className="text-[15px] leading-snug text-slate-text">{label}</dt><dd className="text-2xl font-extrabold tracking-[-0.02em] tabular-nums text-navy">{value.toLocaleString("en-US")}</dd></div>)}
      </dl>
      <div className="mt-5 grid gap-5 border-t border-[#e6ebf3] pt-5 lg:grid-cols-2 lg:gap-10">
        {([["Money we have", figures.collected, figures.fees.paid, figures.fares.paid], ["Money still to come", figures.toCollect, figures.fees.waiting, figures.fares.waiting]] as const).map(([title, total, fees, fares]) => (
          <section key={title}>
            <h3 className="text-[15px] font-semibold text-slate-text">{title}</h3>
            <p className="mt-0.5 text-[30px] font-extrabold leading-tight tracking-[-0.03em] tabular-nums text-navy">{formatMwk(total)}</p>
            <dl className="mt-2 grid gap-1.5 text-[15px]">
              {([["Booking fees", fees], ["Fares", fares]] as const).map(([label, part]) => <div key={label} className="flex justify-between gap-4"><dt className="text-[#43566a]">{label}, {count(part.bookings, "booking")}</dt><dd className="whitespace-nowrap font-bold tabular-nums">{formatMwk(part.money)}</dd></div>)}
            </dl>
          </section>
        ))}
      </div>
      {figures.fees.look.bookings + figures.fares.look.bookings > 0 && <p className="mt-5 border-t border-[#e6ebf3] pt-4 text-[15px] leading-relaxed text-[#43566a]">Paid back or failed: {count(figures.fees.look.bookings, "booking fee")} ({formatMwk(figures.fees.look.money)}) and {count(figures.fares.look.bookings, "fare")} ({formatMwk(figures.fares.look.money)}).</p>}
    </Panel>
  );
}
