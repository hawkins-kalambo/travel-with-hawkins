"use client";

import { useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import Badge, { type BadgeTone } from "@/app/components/ui/Badge";
import type { StatusRow, Tone } from "@/lib/whatsapp/statusRows";

const TONE: Record<Tone, BadgeTone> = { good: "success", warn: "warning", bad: "danger", info: "neutral" };

/** Live WhatsApp number status from Meta, shown above the WhatsApp inbox. */
export default function WhatsAppStatusCard() {
  const [rows, setRows] = useState<StatusRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    authFetch("/api/admin/whatsapp/status")
      .then((r) => r.json())
      .then((j: { rows?: StatusRow[]; error?: string }) => {
        if (!alive) return;
        if (j.rows) setRows(j.rows);
        else setError(j.error ?? "Could not load the WhatsApp status.");
      })
      .catch(() => alive && setError("Could not load the WhatsApp status."));
    return () => {
      alive = false;
    };
  }, []);

  const summary = rows?.filter((r) => ["Display name", "Business verification", "Quality"].includes(r.label)) ?? [];

  return (
    <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full flex-wrap items-center gap-2 text-left" aria-expanded={open}>
        <span className="font-semibold">WhatsApp status</span>
        {!rows && !error && <span className="text-xs text-slate-500">Checking with Meta…</span>}
        {error && <Badge tone="warning">{error}</Badge>}
        {summary.map((r) => (
          <Badge key={r.label} tone={TONE[r.tone]}>
            {r.label}: {r.value}
          </Badge>
        ))}
        {rows && <span className="ml-auto text-xs text-slate-500">{open ? "Hide details" : "Details"}</span>}
      </button>
      {open && rows && (
        <dl className="mt-3 divide-y divide-slate-100">
          {rows.map((r) => (
            <div key={r.label} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2">
              <dt className="text-sm text-slate-500">{r.label}</dt>
              <dd className="text-right">
                <Badge tone={TONE[r.tone]}>{r.value}</Badge>
                {r.hint && <p className="mt-1 max-w-xs text-xs text-slate-500">{r.hint}</p>}
              </dd>
            </div>
          ))}
          <p className="pt-2 text-xs text-slate-500">
            Manage in{" "}
            <a className="font-semibold underline" href="https://business.facebook.com/latest/whatsapp_manager/phone_numbers" target="_blank" rel="noopener noreferrer">
              WhatsApp Manager
            </a>{" "}
            ·{" "}
            <a className="font-semibold underline" href="https://business.facebook.com/settings/security" target="_blank" rel="noopener noreferrer">
              Business verification
            </a>
          </p>
        </dl>
      )}
    </section>
  );
}
