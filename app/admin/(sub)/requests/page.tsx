"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { displayPhone, requestSummary, SERVICE_LABEL, type RequestStatus, type ServiceKind } from "@/lib/serviceRequests";
import { buttonPrimary, buttonSecondary, inputClass, Notice, Pill } from "@/app/operator/_components/portal/ui";

type Row = {
  id: string;
  reference: string;
  service: ServiceKind;
  source: "web" | "whatsapp";
  name: string | null;
  phone: string | null;
  email: string | null;
  pickup: string | null;
  destination: string | null;
  travel_date: string | null;
  travel_time: string | null;
  as_soon_as_possible: boolean;
  passengers: number | null;
  bags: number | null;
  flight_number: string | null;
  days: number | null;
  with_driver: boolean | null;
  details: string | null;
  whatsapp_conversation_id: string | null;
  status: RequestStatus;
  admin_note: string | null;
  handled_at: string | null;
  created_at: string;
};

const FILTERS: { key: string; label: string }[] = [
  { key: "open", label: "To follow up" },
  { key: "booked", label: "Booked" },
  { key: "closed", label: "Closed" },
  { key: "all", label: "All" },
];

const STATUS_TONE: Record<RequestStatus, "orange" | "blue" | "green" | "grey"> = { new: "orange", contacted: "blue", booked: "green", closed: "grey" };
const STATUS_LABEL: Record<RequestStatus, string> = { new: "New, call back", contacted: "Contacted", booked: "Booked", closed: "Closed" };

function ago(iso: string) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Blantyre" });
}

function RequestCard({ row, highlight, onChanged }: { row: Row; highlight: boolean; onChanged: () => void }) {
  const [note, setNote] = useState(row.admin_note ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const summary = requestSummary({
    service: row.service,
    pickup: row.pickup,
    destination: row.destination,
    travelDate: row.travel_date,
    travelTime: row.travel_time,
    asSoonAsPossible: row.as_soon_as_possible,
    passengers: row.passengers,
    bags: row.bags,
    flightNumber: row.flight_number,
    days: row.days,
    withDriver: row.with_driver,
  });
  const phoneDigits = (row.phone ?? "").replace(/\D/g, "");

  const update = async (patch: { status?: RequestStatus; note?: string }, key: string) => {
    setBusy(key);
    setError("");
    try {
      const res = await authFetch("/api/admin/service-requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, ...patch }) });
      const result = await res.json();
      if (!result?.success) setError(result?.error || "Couldn't update");
      else onChanged();
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <li id={`request-${row.id}`} className={`rounded-2xl border bg-white p-5 ${highlight ? "border-orange ring-2 ring-orange/30" : row.status === "new" ? "border-orange/50" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {SERVICE_LABEL[row.service]} · {row.reference} · {row.source === "whatsapp" ? "WhatsApp" : "Website"} · {ago(row.created_at)}
          </p>
          <h2 className="mt-1 text-base font-semibold text-slate-900">{row.name || "Customer"}</h2>
          {summary && <p className="mt-0.5 text-sm text-slate-700">{summary}</p>}
          {row.details && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">“{row.details}”</p>}
          {row.email && <p className="mt-1 text-xs text-slate-500">{row.email}</p>}
        </div>
        <Pill tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Pill>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {row.phone && (
          <a href={`tel:${row.phone}`} className={buttonPrimary}>
            Call {displayPhone(row.phone)}
          </a>
        )}
        {phoneDigits && (
          <a href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noopener noreferrer" className={buttonSecondary}>
            WhatsApp
          </a>
        )}
        {row.whatsapp_conversation_id && (
          <a href={`/admin/communication?tab=whatsapp&conversation=${row.whatsapp_conversation_id}`} className={buttonSecondary}>
            Open the chat
          </a>
        )}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
        <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the team, e.g. quoted MWK 25,000, driver Chikondi" aria-label="Note" />
        <button type="button" disabled={busy !== null || note === (row.admin_note ?? "")} onClick={() => update({ note }, "note")} className={buttonSecondary}>
          Save note
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {row.status === "new" && (
          <button type="button" disabled={busy !== null} onClick={() => update({ status: "contacted" }, "contacted")} className={buttonPrimary}>
            {busy === "contacted" ? "Saving…" : "I've contacted them"}
          </button>
        )}
        {row.status !== "booked" && (
          <button type="button" disabled={busy !== null} onClick={() => update({ status: "booked" }, "booked")} className={buttonSecondary}>
            Booked
          </button>
        )}
        {row.status !== "closed" && (
          <button type="button" disabled={busy !== null} onClick={() => update({ status: "closed" }, "closed")} className={buttonSecondary}>
            Close (not needed)
          </button>
        )}
        {(row.status === "closed" || row.status === "booked") && (
          <button type="button" disabled={busy !== null} onClick={() => update({ status: "new" }, "new")} className="text-sm font-semibold text-navy underline-offset-2 hover:underline">
            Reopen
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </li>
  );
}

export default function RequestsPage() {
  const [filter, setFilter] = useState("open");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<{ new: number; contacted: number }>({ new: 0, contacted: 0 });
  const [error, setError] = useState("");
  const [highlight, setHighlight] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`/api/admin/service-requests?status=${filter}`);
      const result = await res.json();
      if (!result?.success) {
        setError(result?.error || "Couldn't load requests");
        return;
      }
      setRows(result.requests);
      setCounts(result.counts);
      setError("");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, [filter]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load();
      const wanted = new URLSearchParams(window.location.search).get("id");
      if (wanted) setHighlight(wanted);
    }, 0);
    // New requests arrive by SMS and email too; the list refreshes every 30 s.
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearTimeout(id);
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (highlight && rows?.some((r) => r.id === highlight)) document.getElementById(`request-${highlight}`)?.scrollIntoView({ block: "center" });
  }, [highlight, rows]);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-navy">Customer requests</h1>
        <p className="mt-1 text-sm text-slate-600">
          Taxi, airport, car hire and tour requests from the website and WhatsApp. Each one also comes to you by SMS and email. Call the customer back, then mark it.
        </p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`min-h-10 rounded-full px-4 text-sm font-semibold ${filter === f.key ? "bg-navy text-white" : "border border-slate-300 bg-white text-slate-700"}`}
          >
            {f.label}
            {f.key === "open" && counts.new + counts.contacted > 0 ? ` (${counts.new + counts.contacted})` : ""}
          </button>
        ))}
      </div>

      {counts.new > 0 && filter === "open" && <Notice tone="info">{counts.new} new request{counts.new === 1 ? "" : "s"} waiting for a call back.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {!rows ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">{filter === "open" ? "Nothing to follow up. New requests show here and come to you by SMS and email." : "No requests here."}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => (
            <RequestCard key={`${row.id}-${row.status}-${row.admin_note ?? ""}`} row={row} highlight={row.id === highlight} onChanged={() => void load()} />
          ))}
        </ul>
      )}
    </div>
  );
}
