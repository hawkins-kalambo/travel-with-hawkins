"use client";

import { formatMwk } from "@/lib/currency";
import { Card } from "./ui";

// An operator's account: what they're owed, weekly statements and payouts.
// The operator's Earnings tab and the admin's page for that operator both
// show it.

export type EarningsData = {
  due: number;
  totals: { faresOnline: number; faresCash: number; commission: number; earned: number; paidOut: number };
  weeks: { weekStart: string; weekEnd: string; tripsRun: number; seatsSold: number; faresOnline: number; faresCash: number; commission: number; earned: number; paidOut: number }[];
  payouts: { id: string; amount: number; method: string; reference: string; note: string | null; paid_at: string }[];
  lastPayout: { amount: number; paid_at: string } | null;
};

export const PAYOUT_METHODS: Record<string, string> = { airtel_money: "Airtel Money", tnm_mpamba: "TNM Mpamba", bank_transfer: "Bank transfer", cash: "Cash", other: "Other" };

function short(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function when(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Blantyre" });
}

export default function EarningsView({ data, audience }: { data: EarningsData; audience: "operator" | "admin" }) {
  const owes = data.due < 0;
  const you = audience === "operator";
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`rounded-2xl border p-5 sm:col-span-1 ${owes ? "border-orange-200 bg-orange-50" : "border-slate-200 bg-white"}`}>
          <p className="text-xs font-semibold text-slate-600">
            {owes ? (you ? "You owe Travel with Hawkins" : "Operator owes us") : you ? "Due to you" : "Due to the operator"}
          </p>
          <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{formatMwk(Math.abs(data.due))}</p>
          <p className="mt-1 text-xs text-slate-500">{data.lastPayout ? `Last payment ${formatMwk(data.lastPayout.amount)} on ${when(data.lastPayout.paid_at)}` : "No payments yet"}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-600">Fares paid online, all time</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatMwk(data.totals.faresOnline)}</p>
          <p className="mt-1 text-xs text-slate-500">Collected by Travel with Hawkins for {you ? "you" : "them"}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-semibold text-slate-600">Fares paid in cash, all time</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{formatMwk(data.totals.faresCash)}</p>
          <p className="mt-1 text-xs text-slate-500">Collected by {you ? "you" : "them"} on the bus</p>
        </div>
      </div>

      <Card title="Weekly statements">
        <div className="-mx-5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
          <table className="w-full min-w-[720px] whitespace-nowrap text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="pb-2 pr-4 font-semibold">Week</th>
                <th className="pb-2 pr-4 text-right font-semibold">Trips</th>
                <th className="pb-2 pr-4 text-right font-semibold">Seats</th>
                <th className="pb-2 pr-4 text-right font-semibold">Online</th>
                <th className="pb-2 pr-4 text-right font-semibold">Cash</th>
                <th className="pb-2 pr-4 text-right font-semibold">Commission</th>
                <th className="pb-2 pr-4 text-right font-semibold">{you ? "Your share" : "Their share"}</th>
                <th className="pb-2 text-right font-semibold">Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.weeks.map((w, i) => (
                <tr key={w.weekStart} className={i === 0 ? "font-semibold" : ""}>
                  <td className="py-2.5 pr-4 whitespace-nowrap">{i === 0 ? "This week" : `${short(w.weekStart)} – ${short(w.weekEnd)}`}</td>
                  <td className="py-2.5 pr-4 text-right">{w.tripsRun}</td>
                  <td className="py-2.5 pr-4 text-right">{w.seatsSold}</td>
                  <td className="py-2.5 pr-4 text-right">{w.faresOnline ? formatMwk(w.faresOnline) : "—"}</td>
                  <td className="py-2.5 pr-4 text-right">{w.faresCash ? formatMwk(w.faresCash) : "—"}</td>
                  <td className="py-2.5 pr-4 text-right">{w.commission ? formatMwk(w.commission) : "—"}</td>
                  <td className="py-2.5 pr-4 text-right">{w.earned ? formatMwk(w.earned) : "—"}</td>
                  <td className="py-2.5 text-right">{w.paidOut ? formatMwk(w.paidOut) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
          Bus tickets: {you ? "you get" : "the operator gets"} the whole fare; Travel with Hawkins earns only the booking fee the customer pays.
          Car hire and airport trips: Travel with Hawkins keeps its commission. Fares paid online are paid out to {you ? "you" : "the operator"};
          on fares paid in cash, any commission is taken from the next payment.
        </p>
      </Card>

      <Card title={you ? "Payments to you" : "Payments made"}>
        {data.payouts.length === 0 ? (
          <p className="text-sm text-slate-600">No payments yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {data.payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-sm">
                <span>
                  <span className="font-semibold text-slate-900">{formatMwk(p.amount)}</span>
                  <span className="text-slate-600"> · {PAYOUT_METHODS[p.method] ?? p.method} · ref {p.reference}</span>
                  {p.note && <span className="block text-xs text-slate-500">{p.note}</span>}
                </span>
                <span className="text-slate-500">{when(p.paid_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
