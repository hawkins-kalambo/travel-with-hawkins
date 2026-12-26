"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { formatDuration } from "@/lib/routeStops";
import { setupSteps } from "@/app/operator/_components/portal/setupSteps";
import { Composer, MessageList, sendMessage, type ThreadMessage } from "@/app/operator/_components/portal/MessageThread";
import type { OperatorRoute, Overview } from "@/app/operator/_components/portal/types";
import { buttonPrimary, buttonSecondary, Card, inputClass, Notice, Pill, routeStatus } from "@/app/operator/_components/portal/ui";
import DocumentsTab from "./DocumentsTab";
import EarningsView, { type EarningsData } from "@/app/operator/_components/portal/EarningsView";
import RecordPayout from "../../payouts/RecordPayout";
import FleetTab from "./FleetTab";
import ReviewsTab from "./ReviewsTab";

type Operator = {
  id: string;
  display_name: string;
  legal_name: string | null;
  is_individual: boolean | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  status: string;
  application_status: string;
  commission_percent: number | null;
  created_at: string;
  approved_at: string | null;
  suspended_at: string | null;
  suspension_reason: string | null;
  paychangu_connect_status: string | null;
  notes: string | null;
  logoUrl: string | null;
  logo_status: string | null;
  show_on_homepage: boolean | null;
};
type Service = { id: string; service_type: string; status: string; notes: string | null };
type Booking = { booking_id: string; name: string; phone: string; destination: string; travel_date: string; seats: number; status: string; booking_fee_status: string; fare: number | null; pickup: string | null; created_at: string };
type TeamMember = { id: string; role: string; status: string; name: string | null; email: string | null; phone: string | null };
type Data = {
  operator: Operator;
  services: Service[];
  overview: Overview | null;
  routes: (OperatorRoute & { routeType: string })[];
  bookings: Booking[];
  team: TeamMember[];
  unreadMessages: number;
};
type Tab = "overview" | "routes" | "fleet" | "timetable" | "bookings" | "earnings" | "reviews" | "documents" | "messages" | "team";

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "messages", label: "Messages" },
  { key: "routes", label: "Routes" },
  { key: "fleet", label: "Buses & drivers" },
  { key: "timetable", label: "Timetable" },
  { key: "bookings", label: "Bookings" },
  { key: "earnings", label: "Earnings" },
  { key: "reviews", label: "Ratings" },
  { key: "documents", label: "Documents" },
  { key: "team", label: "Team" },
];
const SERVICE = { intercity: "Bus", taxi: "Airport & taxi", car_hire: "Car hire" } as Record<string, string>;

function day(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function statusTone(status: string): "green" | "orange" | "red" | "grey" | "blue" {
  if (status === "active" || status === "approved") return "green";
  if (status === "paused" || status === "submitted" || status === "under_review" || status === "pending" || status === "changes_required") return "orange";
  if (status === "suspended" || status === "rejected" || status === "closed") return "red";
  return "grey";
}

async function patchOperator(body: Record<string, unknown>): Promise<string | null> {
  const response = await authFetch("/api/admin/operators", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  return result.success ? null : result.error || "Couldn't save the change";
}

function StatusActions({ operator, onDone }: { operator: Operator; onDone: (message: string) => void }) {
  const [mode, setMode] = useState<"suspend" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (body: Record<string, unknown>, message: string) => {
    setBusy(true);
    setError("");
    const problem = await patchOperator({ operatorId: operator.id, ...body });
    setBusy(false);
    if (problem) setError(problem);
    else {
      setMode(null);
      setReason("");
      onDone(message);
    }
  };
  const pending = ["submitted", "under_review", "changes_required"].includes(operator.application_status);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {pending && (
          <>
            <button type="button" disabled={busy} onClick={() => void run({ applicationStatus: "approved" }, "Application approved. The operator can now add buses and routes.")} className={buttonPrimary}>
              Approve application
            </button>
            <button type="button" disabled={busy} onClick={() => void run({ applicationStatus: "changes_required" }, "Marked as needing changes. Tell the operator what to change under Messages.")} className={buttonSecondary}>
              Ask for changes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => window.confirm(`Refuse ${operator.display_name}'s application? They won't be able to sell trips.`) && void run({ applicationStatus: "rejected" }, "Application refused.")}
              className="inline-flex min-h-11 items-center rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
            >
              Refuse
            </button>
          </>
        )}
        {operator.status === "active" && (
          <>
            <button type="button" disabled={busy} onClick={() => void run({ status: "paused" }, "Paused. Their trips can't be booked until you reactivate them.")} className={buttonSecondary}>
              Pause
            </button>
            <button type="button" disabled={busy} onClick={() => setMode("suspend")} className="inline-flex min-h-11 items-center rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50">
              Suspend
            </button>
          </>
        )}
        {(operator.status === "paused" || operator.status === "suspended") && (
          <button type="button" disabled={busy} onClick={() => void run({ status: "active" }, "Active again.")} className={buttonPrimary}>
            Reactivate
          </button>
        )}
      </div>
      {mode === "suspend" && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-red-50 p-3">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-semibold text-red-900" htmlFor="suspend-reason">Reason (the operator is told)</label>
            <input id="suspend-reason" className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Insurance has expired" />
          </div>
          <button type="button" disabled={busy || reason.trim().length < 5} onClick={() => void run({ status: "suspended", suspensionReason: reason.trim() }, "Suspended.")} className="min-h-11 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
            Suspend operator
          </button>
          <button type="button" onClick={() => setMode(null)} className="min-h-11 px-2 text-sm font-semibold text-slate-600">Cancel</button>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function HomePageListing({ operator, onDone, onOpenLogo }: { operator: Operator; onDone: (message: string) => void; onOpenLogo: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = Boolean(operator.show_on_homepage);
  const canShow = Boolean(operator.logoUrl) && operator.status === "active";
  const toggle = async () => {
    setBusy(true);
    setError("");
    const problem = await patchOperator({ operatorId: operator.id, showOnHomepage: !on });
    setBusy(false);
    if (problem) setError(problem);
    else onDone(on ? "Taken off the home page." : "Now shown on the home page under “On the road with our partners”. It can take up to 15 minutes to appear.");
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        {operator.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
          <img src={operator.logoUrl} alt={`${operator.display_name} logo`} className="h-20 w-36 rounded-xl border border-slate-200 bg-white object-contain p-2" />
        ) : (
          <div className="flex h-20 w-36 items-center justify-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">No approved logo</div>
        )}
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-slate-900">{on ? "Shown on the home page" : "Not on the home page"}</p>
          <p className="text-slate-600">
            {canShow
              ? "Partners appear as a strip of logos on the public home page."
              : !operator.logoUrl
                ? operator.logo_status === "pending" ? "Their logo is waiting for your approval." : "They haven't uploaded a logo yet."
                : "Only active operators can be shown."}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(on || canShow) && (
          <button type="button" disabled={busy} onClick={() => void toggle()} className={on ? buttonSecondary : buttonPrimary}>
            {busy ? "Saving…" : on ? "Remove from home page" : "Show on home page"}
          </button>
        )}
        {!operator.logoUrl && (
          <button type="button" onClick={onOpenLogo} className={buttonSecondary}>{operator.logo_status === "pending" ? "Review logo" : "Upload a logo for them"}</button>
        )}
      </div>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function Commission({ operator, onDone }: { operator: Operator; onDone: (message: string) => void }) {
  const [value, setValue] = useState(String(operator.commission_percent ?? 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    const problem = await patchOperator({ operatorId: operator.id, commissionPercent: Number(value) });
    setBusy(false);
    if (problem) setError(problem);
    else onDone(`Commission set to ${Number(value)}%.`);
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="mb-1 block text-xs font-semibold text-slate-600" htmlFor="commission">Commission on car hire and transfers (%)</label>
        <input id="commission" className={inputClass.replace("w-full", "w-28")} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </div>
      <button type="button" disabled={busy || value === String(operator.commission_percent ?? 10)} onClick={() => void save()} className={buttonSecondary}>
        {busy ? "Saving…" : "Save"}
      </button>
      {error && <p className="w-full text-sm text-red-700">{error}</p>}
    </div>
  );
}

function Services({ services, onDone }: { services: Service[]; onDone: (message: string) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (id: string, status: string) => {
    setBusy(id);
    await authFetch("/api/admin/operators/service-approvals", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serviceApprovalId: id, status }),
    });
    setBusy(null);
    onDone("Service updated.");
  };
  if (!services.length) return <p className="text-sm text-slate-600">No services applied for.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {services.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
          <span className="text-sm font-semibold text-slate-900">{SERVICE[s.service_type] ?? s.service_type}</span>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={statusTone(s.status)}>{s.status}</Pill>
            {s.status === "pending" && (
              <>
                <button type="button" disabled={busy !== null} onClick={() => void decide(s.id, "approved")} className="min-h-9 rounded-lg bg-navy px-3 text-sm font-semibold text-white">Approve</button>
                <button type="button" disabled={busy !== null} onClick={() => void decide(s.id, "rejected")} className="min-h-9 rounded-lg border border-red-200 px-3 text-sm font-semibold text-red-700">Refuse</button>
              </>
            )}
            {s.status === "approved" && (
              <button type="button" disabled={busy !== null} onClick={() => void decide(s.id, "suspended")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-red-700">Suspend</button>
            )}
            {s.status === "suspended" && (
              <button type="button" disabled={busy !== null} onClick={() => void decide(s.id, "approved")} className="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-navy">Reinstate</button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function EarningsPanel({ operatorId, name }: { operatorId: string; name: string }) {
  const [data, setData] = useState<EarningsData | null>(null);
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const result = await (await authFetch(`/api/admin/payouts?operatorId=${operatorId}`)).json().catch(() => ({}));
    if (result.success) setData(result);
  }, [operatorId]);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-5">
      {message && <Notice tone="success">{message}</Notice>}
      {recording ? (
        <RecordPayout operatorId={operatorId} operatorName={name} due={data.due} onCancel={() => setRecording(false)} onDone={(text) => { setRecording(false); setMessage(text); void load(); }} />
      ) : (
        <button type="button" onClick={() => { setRecording(true); setMessage(""); }} className={buttonPrimary}>Record a payout</button>
      )}
      <EarningsView data={data} audience="admin" />
    </div>
  );
}

function MessagesPanel({ operatorId, name }: { operatorId: string; name: string }) {
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const load = useCallback(async () => {
    const result = await (await authFetch(`/api/admin/operator-messages/${operatorId}`)).json().catch(() => ({}));
    if (result.success) {
      setMessages(result.messages);
      window.dispatchEvent(new Event("twh:operator-messages-read"));
    }
  }, [operatorId]);
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), 15_000);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load]);
  return (
    <section className="flex h-[calc(100dvh-16rem)] min-h-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFC]">
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5">
        {messages === null ? <p className="py-10 text-center text-sm text-slate-500">Loading…</p> : <MessageList messages={messages} own="admin" emptyText={`No messages with ${name} yet.`} />}
      </div>
      <Composer
        subject={null}
        onClearSubject={() => undefined}
        placeholder="Write a message"
        onSend={async (body, file) => {
          const problem = await sendMessage(authFetch, `/api/admin/operator-messages/${operatorId}`, body, file, null);
          if (!problem) await load();
          return problem;
        }}
      />
    </section>
  );
}

/**
 * Admin: everything about one operator on tabs, with the same setup
 * checklist the operator sees, and Pause / Suspend / Reactivate.
 */
export default function AdminOperatorPage({ params }: { params: Promise<{ operatorId: string }> }) {
  const { operatorId } = use(params);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState<Tab>("overview");

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch(`/api/admin/operators/${operatorId}`)).json();
      if (result.success) {
        setData(result);
        setError("");
      } else setError(result.error || "Couldn't load the operator");
    } catch {
      setError("Couldn't reach the server.");
    }
  }, [operatorId]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      const hash = window.location.hash.replace("#", "") as Tab;
      if (TABS.some((t) => t.key === hash)) setTab(hash);
      void load();
    }, 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const go = (next: Tab) => {
    setTab(next);
    window.history.replaceState(null, "", next === "overview" ? window.location.pathname : `#${next}`);
  };
  const done = (text: string) => {
    setMessage(text);
    void load();
  };

  if (error && !data) return <Notice tone="error">{error}</Notice>;
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  const { operator, overview } = data;
  const steps = overview ? setupSteps(overview, data.services.some((s) => s.service_type === "intercity")) : [];
  const generalRoutes = data.routes.filter((r) => r.routeType === "general");

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <Link href="/admin/operators" className="text-sm font-semibold text-navy hover:underline">← Operators</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {operator.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed link from storage
            <img src={operator.logoUrl} alt="" className="h-11 w-11 rounded-xl border border-slate-200 bg-white object-contain p-0.5" />
          )}
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{operator.display_name}</h1>
          <Pill tone={statusTone(operator.status)}>{operator.status}</Pill>
          {operator.show_on_homepage && <Pill tone="blue">On home page</Pill>}
          {operator.application_status !== "approved" && <Pill tone={statusTone(operator.application_status)}>Application {operator.application_status.replace(/_/g, " ")}</Pill>}
        </div>
        <p className="mt-1 text-sm text-slate-600">{[operator.contact_name, operator.contact_phone, operator.contact_email].filter(Boolean).join(" · ")}</p>
      </div>

      <nav aria-label="Operator sections" className="-mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => go(t.key)}
            aria-current={tab === t.key ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap ${tab === t.key ? "border-orange font-semibold text-navy" : "border-transparent text-slate-600 hover:text-navy"}`}
          >
            {t.label}
            {t.key === "messages" && data.unreadMessages > 0 && <span className="rounded-full bg-orange px-1.5 py-0.5 text-[10px] font-bold text-navy">{data.unreadMessages}</span>}
          </button>
        ))}
      </nav>

      {message && <Notice tone="success">{message}</Notice>}

      {tab === "overview" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="Status">
            {operator.status === "suspended" && operator.suspension_reason && (
              <p className="mb-3 text-sm text-red-800">Suspended{operator.suspended_at ? ` on ${day(operator.suspended_at)}` : ""}: {operator.suspension_reason}</p>
            )}
            <StatusActions operator={operator} onDone={done} />
          </Card>
          <Card title="Setup (what the operator sees)" action={<span className="text-sm font-semibold text-slate-600">{steps.filter((s) => s.done).length} of {steps.length} done</span>}>
            <ol className="space-y-2.5">
              {steps.map((s) => (
                <li key={s.text} className="flex items-start gap-3 text-sm">
                  <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${s.done ? "bg-green-600 text-white" : s.waiting ? "bg-blue-100 text-blue-800" : "border-2 border-orange"}`} aria-hidden>
                    {s.done ? "✓" : s.waiting ? "…" : ""}
                  </span>
                  <div>
                    <p className={s.done ? "text-slate-600" : "font-semibold text-slate-900"}>{s.text}</p>
                    {!s.done && s.todo && <p className="text-slate-600">{s.waiting ? `Waiting on us: ${s.todo}` : `Waiting on them: ${s.todo}`}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
          <Card title="Company">
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-500">Legal name</dt><dd className="font-semibold text-slate-900">{operator.legal_name || "—"}</dd></div>
              <div><dt className="text-slate-500">Type</dt><dd className="font-semibold text-slate-900">{operator.is_individual ? "Individual" : "Company"}</dd></div>
              <div><dt className="text-slate-500">Joined</dt><dd className="font-semibold text-slate-900">{day(operator.created_at)}</dd></div>
              <div><dt className="text-slate-500">Payouts (PayChangu)</dt><dd className="font-semibold capitalize text-slate-900">{(operator.paychangu_connect_status ?? "not connected").replace(/_/g, " ")}</dd></div>
            </dl>
            <div className="mt-4 border-t border-slate-100 pt-4"><Commission operator={operator} onDone={done} /></div>
          </Card>
          <Card title="Services">
            <Services services={data.services} onDone={done} />
          </Card>
          <Card title="Logo and home page" className="lg:col-span-2">
            <HomePageListing operator={operator} onDone={done} onOpenLogo={() => go("fleet")} />
          </Card>
        </div>
      )}

      {tab === "messages" && <MessagesPanel operatorId={operator.id} name={operator.display_name} />}

      {tab === "routes" && (
        <Card title="Routes" action={<Link href="/admin/route-reviews" className="text-sm font-semibold text-navy hover:underline">Route reviews</Link>}>
          {generalRoutes.length === 0 ? (
            <p className="text-sm text-slate-600">No routes yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {generalRoutes.map((r) => {
                const s = routeStatus(r);
                return (
                  <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{r.origin} → {r.destination}</p>
                        <p className="text-xs text-slate-500">{formatMwk(r.fare)} per seat{r.arrivalMinutes ? ` · ${formatDuration(r.arrivalMinutes)}` : ""}{r.pendingFare !== null ? ` · new fare ${formatMwk(r.pendingFare)} waiting` : ""}{r.pendingStops ? " · new stops and prices waiting" : ""}</p>
                      </div>
                      <Pill tone={s.tone}>{s.label}</Pill>
                    </div>
                    {r.stops.length > 0 && <p className="mt-1.5 text-xs text-slate-600">{r.stops.some((st) => st.fareFromStart !== null) ? "Stops: " : "Boards at: "}{r.stops.map((st, i) => (i === 0 ? st.label : `${st.label} (+${formatDuration(st.minutesAfterStart)}${st.fareFromStart !== null ? `, ${formatMwk(st.fareFromStart)}` : ""})`)).join(" · ")}</p>}
                    {r.reviewNote && <p className="mt-1.5 text-xs text-slate-600">Last note: {r.reviewNote}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === "fleet" && <FleetTab operatorId={operator.id} />}

      {tab === "timetable" && (
        <Card title="Next trips on sale">
          {!overview || overview.upcoming.length === 0 ? (
            <p className="text-sm text-slate-600">No trips on sale.</p>
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {overview.upcoming.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-sm">
                    <span className="font-semibold text-slate-900">{t.label}</span>
                    <span className="text-slate-600">{day(t.travelDate)}{t.departureTime ? ` · ${t.departureTime}` : ""} · {t.seatsSold} of {t.capacity} seats</span>
                  </li>
                ))}
              </ul>
              {overview.checklist.upcomingTrips > overview.upcoming.length && (
                <p className="mt-3 text-xs text-slate-500">Showing the next {overview.upcoming.length} of {overview.checklist.upcomingTrips} trips. All trips are under Trips.</p>
              )}
            </>
          )}
        </Card>
      )}

      {tab === "bookings" && (
        <Card title="Latest bookings" action={<Link href={`/admin/bookings?operator=${operator.id}`} className="text-sm font-semibold text-navy hover:underline">All bookings</Link>}>
          {data.bookings.length === 0 ? (
            <p className="text-sm text-slate-600">No bookings yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="pb-2 pr-4">Booking</th><th className="pb-2 pr-4">Traveller</th><th className="pb-2 pr-4">Trip</th><th className="pb-2 pr-4">Seats</th><th className="pb-2 pr-4">Status</th><th className="pb-2">Booking fee</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.bookings.map((b) => (
                    <tr key={b.booking_id}>
                      <td className="py-2.5 pr-4 font-mono text-xs">{b.booking_id}</td>
                      <td className="py-2.5 pr-4"><span className="font-semibold text-slate-900">{b.name}</span><span className="block text-xs text-slate-500">{b.phone}</span></td>
                      <td className="py-2.5 pr-4">{b.destination}<span className="block text-xs text-slate-500">{day(b.travel_date)}{b.pickup ? ` · ${b.pickup}` : ""}</span></td>
                      <td className="py-2.5 pr-4">{b.seats}</td>
                      <td className="py-2.5 pr-4">{b.status}</td>
                      <td className="py-2.5"><Pill tone={b.booking_fee_status === "paid" ? "green" : "orange"}>{b.booking_fee_status}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "earnings" && <EarningsPanel operatorId={operator.id} name={operator.display_name} />}

      {tab === "reviews" && <ReviewsTab operatorId={operator.id} />}

      {tab === "documents" && <DocumentsTab operatorId={operator.id} />}

      {tab === "team" && (
        <Card title="Team">
          {data.team.length === 0 ? (
            <p className="text-sm text-slate-600">No staff accounts.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.team.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{m.name || m.email || "Staff member"}</p>
                    <p className="text-xs text-slate-500">{[m.email, m.phone].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs capitalize text-slate-600">{m.role.replace(/_/g, " ")}</span>
                    <Pill tone={m.status === "active" ? "green" : "grey"}>{m.status}</Pill>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
