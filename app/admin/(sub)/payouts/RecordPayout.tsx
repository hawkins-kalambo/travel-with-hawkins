"use client";

import { useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { PAYOUT_METHODS } from "@/app/operator/_components/portal/EarningsView";
import { buttonPrimary, buttonSecondary, inputClass, labelClass, Notice } from "@/app/operator/_components/portal/ui";

function todayInMalawi(): string {
  return new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Records a payment the admin made to an operator outside the system (mobile
 * money or bank). The operator is told in Messages and, if away, by SMS.
 */
export default function RecordPayout({ operatorId, operatorName, due, onDone, onCancel }: { operatorId: string; operatorName: string; due: number; onDone: (message: string) => void; onCancel?: () => void }) {
  const [amount, setAmount] = useState(due > 0 ? String(due) : "");
  const [method, setMethod] = useState("airtel_money");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(todayInMalawi);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const value = Number(amount.replace(/[^0-9]/g, ""));
  const save = async () => {
    if (!window.confirm(`Record ${formatMwk(value)} paid to ${operatorName} by ${PAYOUT_METHODS[method]}, reference ${reference.trim()}? ${operatorName} will be told.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await authFetch("/api/admin/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Midday Malawi time on the chosen day.
        body: JSON.stringify({ operatorId, amount: value, method, reference, paidAt: date === todayInMalawi() ? undefined : `${date}T10:00:00Z`, note }),
      });
      const result = await response.json().catch(() => ({}));
      if (!result.success) {
        setError(result.error || "Couldn't save the payout");
        return;
      }
      onDone(`Recorded ${formatMwk(value)} paid to ${operatorName}. They've been told.`);
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm text-slate-700">Pay {operatorName} by mobile money or bank first, then record it here with the transaction reference.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={labelClass} htmlFor={`amount-${operatorId}`}>Amount paid (MWK)</label>
          <input id={`amount-${operatorId}`} className={inputClass} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor={`method-${operatorId}`}>Paid by</label>
          <select id={`method-${operatorId}`} className={inputClass} value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(PAYOUT_METHODS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor={`ref-${operatorId}`}>Transaction reference</label>
          <input id={`ref-${operatorId}`} className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. CI231221.1430.A12345" maxLength={120} />
        </div>
        <div>
          <label className={labelClass} htmlFor={`date-${operatorId}`}>Date paid</label>
          <input id={`date-${operatorId}`} type="date" className={inputClass} value={date} max={todayInMalawi()} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label className={labelClass} htmlFor={`note-${operatorId}`}>Note (optional, the operator sees it)</label>
        <input id={`note-${operatorId}`} className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Fares for 14–20 Dec" maxLength={500} />
      </div>
      {due > 0 && value > due && <Notice tone="info">That&apos;s more than the {formatMwk(due)} currently due.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save()} disabled={busy || !(value > 0) || reference.trim().length < 2} className={buttonPrimary}>
          {busy ? "Saving…" : "Record payout"}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className={buttonSecondary}>Cancel</button>}
      </div>
    </div>
  );
}
