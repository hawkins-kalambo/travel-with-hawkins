"use client";

import { MessageCircle, Phone } from "lucide-react";
import { formatMwk } from "@/lib/currency";
import { amountOf, firstNameOf, lostReason, plainPlace, roadOf, stageOf, whatsAppLink, type Referral, type Stage } from "@/lib/ambassadorEarnings";
import { shortDay, Tag, today, type Tone } from "@/app/components/portal/look";

const STAGE: Record<Exclude<Stage, "lost">, { tone: Tone; text: string }> = {
  unpaid: { tone: "wait", text: "Not paid yet" },
  checking: { tone: "plain", text: "We are checking" },
  ready: { tone: "good", text: "Earned" },
  paid: { tone: "good", text: "Paid to you" },
};
export const dayOf = (value: string | null | undefined) => (/^\d{4}-\d{2}-\d{2}/.test(String(value ?? "")) ? shortDay(String(value)) : "");

/** One person who booked with the code: where they go, and what it earns. */
export default function PersonRow({ row, me, origin, actions = false }: { row: Referral; me: string; origin: string; actions?: boolean }) {
  const stage = stageOf(row, today());
  const tag = stage === "lost" ? { tone: "bad" as const, text: lostReason(row) } : STAGE[stage];
  const amount = amountOf(row);
  const travels = dayOf(row.travel_date);
  const reminder = `Hello ${firstNameOf(row.customer_name)}, this is ${firstNameOf(me)}. You booked ${roadOf(row.route, plainPlace)}${travels ? ` for ${travels}` : ""} with my code. Your seat is confirmed when you pay the booking fee. You can pay here: ${origin}/payment?bookingId=${encodeURIComponent(row.booking_id ?? "")}`;
  return (
    <li className="py-3.5 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold leading-snug [overflow-wrap:anywhere]">{row.customer_name || "Traveller"}</p>
          <p className="text-[15px] leading-snug text-slate-text">{roadOf(row.route)}{travels && <>, <span className="whitespace-nowrap">{travels}</span></>}</p>
        </div>
        <div className="flex-none text-right">
          <p className={`text-base font-extrabold tabular-nums ${stage === "lost" ? "font-semibold text-slate-text line-through" : "text-navy"}`}>{amount ? formatMwk(amount) : <span className="font-semibold text-slate-text">No commission</span>}</p>
          <p className="mt-1.5"><Tag tone={tag.tone}>{tag.text}</Tag></p>
        </div>
      </div>
      {actions && row.customer_phone && stage !== "lost" && stage !== "paid" && (
        <div className="flex flex-wrap items-center gap-x-5">
          {stage === "unpaid" && <a href={whatsAppLink(reminder, row.customer_phone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><MessageCircle size={17} aria-hidden="true" /> Remind on WhatsApp</a>}
          <a href={`tel:${row.customer_phone}`} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><Phone size={17} aria-hidden="true" /> Call</a>
        </div>
      )}
    </li>
  );
}
