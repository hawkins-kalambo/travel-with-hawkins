"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { Notice, Pill } from "@/app/operator/_components/portal/ui";
import RecordPayout from "./RecordPayout";

type Row = { id: string; name: string; status: string; due: number; earned: number; paidOut: number; lastPayoutAt: string | null };

/**
 * Admin: what each operator is owed from fares paid online, and recording
 * the payments made to them.
 */
export default function PayoutsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/admin/payouts")).json();
      if (result.success) setRows(result.operators);
      else setError(result.error || "Couldn't load payouts");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const owed = (rows ?? []).filter((r) => r.due > 0).sort((a, b) => b.due - a.due);
  const owing = (rows ?? []).filter((r) => r.due < 0);
  const settled = (rows ?? []).filter((r) => r.due === 0 && r.earned !== 0);
  const total = owed.reduce((a, r) => a + r.due, 0);

  const section = (title: string, list: Row[], empty: string) => (
    <section className="space-y-3">
      <h2 className="text-xs font-semibold uppercase tracking-[0.15em] text-slate-500">{title}</h2>
      {list.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{empty}</p>
      ) : (
        <ul className="space-y-3">
          {list.map((r) => (
            <li key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/admin/operators/${r.id}#earnings`} className="text-base font-semibold text-slate-900 hover:text-navy hover:underline">{r.name}</Link>
                  <p className="text-xs text-slate-500">
                    {r.earned < 0 ? `Commission on cash fares ${formatMwk(-r.earned)}` : `Earned ${formatMwk(r.earned)}`} · paid {formatMwk(r.paidOut)}
                    {r.lastPayoutAt ? ` · last paid ${new Date(r.lastPayoutAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Blantyre" })}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {r.due < 0 ? <Pill tone="orange">Owes us {formatMwk(-r.due)}</Pill> : <span className="text-lg font-bold text-slate-900">{formatMwk(r.due)}</span>}
                  {r.due > 0 && open !== r.id && (
                    <button type="button" onClick={() => { setOpen(r.id); setMessage(""); }} className="min-h-10 rounded-xl bg-navy px-4 text-sm font-semibold text-white">Record payout</button>
                  )}
                </div>
              </div>
              {open === r.id && (
                <div className="mt-4">
                  <RecordPayout
                    operatorId={r.id}
                    operatorName={r.name}
                    due={r.due}
                    onCancel={() => setOpen(null)}
                    onDone={(text) => { setOpen(null); setMessage(text); void load(); }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payouts</h1>
        <p className="mt-1 text-sm text-slate-600">
          Fares paid online come into Travel with Hawkins&apos; PayChangu account. Pay each operator their share, then record it here.
          {rows && total > 0 ? ` ${formatMwk(total)} is due to operators now.` : ""}
        </p>
      </div>
      {message && <Notice tone="success">{message}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {rows === null ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          {section("To pay", owed, "No operator is owed anything right now. When customers pay fares online, the operator's share shows here.")}
          {owing.length > 0 && section("Owe Travel with Hawkins (commission on cash fares)", owing, "")}
          {settled.length > 0 && section("Settled", settled, "")}
        </>
      )}
    </div>
  );
}
