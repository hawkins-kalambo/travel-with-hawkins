"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { formatDuration, operatorCanEditRoute } from "@/lib/routeStops";
import RouteEditor, { type RoutePrefill } from "./RouteEditor";
import { takePortalIntent } from "./intent";
import { askAbout, askButtonClass } from "./ask";
import type { OperatorRoute } from "./types";
import { buttonPrimary, buttonSecondary, Card, inputClass, Notice, PageHeading, Pill, routeStatus } from "./ui";


function FareChange({ route, onDone }: { route: OperatorRoute; onDone: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = async (pendingFare: number | null) => {
    setBusy(true);
    setError("");
    try {
      const response = await authFetch(`/api/operators/routes/${route.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingFare }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Couldn't send the new fare");
        return;
      }
      setOpen(false);
      onDone(pendingFare === null ? "Fare change withdrawn." : "New fare sent for review. The current fare stays until it's approved.");
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (route.pendingFare !== null) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span>New fare {formatMwk(route.pendingFare)} in review</span>
        <button type="button" onClick={() => void send(null)} disabled={busy} className="font-semibold text-navy underline-offset-2 hover:underline disabled:opacity-50">
          {busy ? "Withdrawing…" : "Withdraw"}
        </button>
        {error && <span className="text-red-700">{error}</span>}
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-navy underline-offset-2 hover:underline">
        Change fare
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor={`fare-${route.id}`}>New fare per seat</label>
      <input id={`fare-${route.id}`} className={inputClass.replace("w-full", "w-40")} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} placeholder="New fare, MWK" />
      <button type="button" onClick={() => void send(Number(value.replace(/[^0-9]/g, "")))} disabled={busy || !value} className={buttonPrimary}>
        {busy ? "Sending…" : "Send"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className={buttonSecondary}>Cancel</button>
      {error && <span className="w-full text-sm text-red-700">{error}</span>}
    </div>
  );
}

/** New stops and prices on a live route, waiting for approval. */
function StopsInReview({ route, onDone }: { route: OperatorRoute; onDone: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const withdraw = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await authFetch(`/api/operators/routes/${route.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pendingStops: null }),
      });
      const result = await response.json();
      if (result.success) onDone("Change withdrawn.");
      else setError(result.error || "Couldn't withdraw the change");
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <span>New stops and prices in review</span>
      <button type="button" onClick={() => void withdraw()} disabled={busy} className="font-semibold text-navy underline-offset-2 hover:underline disabled:opacity-50">
        {busy ? "Withdrawing…" : "Withdraw"}
      </button>
      {error && <span className="text-red-700">{error}</span>}
    </div>
  );
}

export default function RoutesTab({ canManage, onChanged }: { canManage: boolean; onChanged: () => void }) {
  const [routes, setRoutes] = useState<OperatorRoute[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<OperatorRoute | "new" | RoutePrefill | null>(null);
  // After a new route is saved, offer to set up the same journey the other way.
  const [returnTrip, setReturnTrip] = useState<RoutePrefill | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await authFetch("/api/operators/routes");
      const result = await response.json();
      if (!result.success) setError(result.error || "Couldn't load your routes");
      else {
        setRoutes(result.routes);
        setError("");
      }
    } catch {
      setError("Couldn't reach the server. Check your connection.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load();
      // Opened from the setup guide's "Add a route" button.
      if (canManage && takePortalIntent("new-route")) setEditing("new");
    }, 0);
    return () => window.clearTimeout(id);
  }, [load, canManage]);

  const done = (text: string, saved?: RoutePrefill) => {
    setEditing(null);
    setMessage(text);
    const reverse = saved ? { origin: saved.destination, destination: saved.origin, fare: saved.fare } : null;
    const exists = reverse && routes.some((r) => r.origin === reverse.origin && r.destination === reverse.destination);
    setReturnTrip(reverse && !exists ? reverse : null);
    void load();
    onChanged();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const remove = async (route: OperatorRoute) => {
    if (deleting) return;
    setDeleting(route.id);
    setMessage("");
    try {
      const response = await authFetch(`/api/operators/routes/${route.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!result.success) setError(result.error || "Couldn't delete the draft");
      else done("Draft deleted.");
    } finally {
      setDeleting(null);
    }
  };

  if (editing) {
    const existing = editing !== "new" && "id" in editing ? editing : null;
    const prefill = editing !== "new" && !("id" in editing) ? editing : null;
    return (
      <div className="space-y-5">
        <PageHeading
          title={existing ? `${existing.origin} → ${existing.destination}` : prefill ? "Return trip" : "New route"}
          subtitle={existing ? existing.live ? "Your current stops and prices keep selling until we approve the change." : "Changes go back to Travel with Hawkins for review." : "Choose the towns, your stops and the prices. We check every new route before it goes on sale, usually within a day."}
        />
        <RouteEditor route={existing} prefill={prefill} onDone={done} onCancel={() => setEditing(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeading
        title="Routes"
        subtitle="The journeys you run. Once a route is approved you can add trips to it in Timetable."
        actions={canManage && <button type="button" onClick={() => { setMessage(""); setEditing("new"); }} className={buttonPrimary}>New route</button>}
      />
      {message && <Notice tone="success">{message}</Notice>}
      {returnTrip && canManage && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm text-slate-700">
            Does the bus also run <span className="font-semibold text-navy">{returnTrip.origin} → {returnTrip.destination}</span>?
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setReturnTrip(null)} className={buttonSecondary}>Not now</button>
            <button type="button" onClick={() => { setMessage(""); setEditing(returnTrip); setReturnTrip(null); }} className={buttonPrimary}>Add the return trip</button>
          </div>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}

      {!loaded ? (
        <Card><p className="text-sm text-slate-500">Loading routes…</p></Card>
      ) : routes.length === 0 ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">No routes yet</h2>
          <p className="mt-1 text-sm text-slate-600">Add the first journey you run, for example Karonga to Mzuzu City, with the places where passengers board.</p>
          {canManage && <button type="button" onClick={() => setEditing("new")} className={`${buttonPrimary} mt-4`}>Add your first route</button>}
        </Card>
      ) : (
        <ul className="space-y-3">
          {routes.map((route) => {
            const status = routeStatus(route);
            const editable = canManage && operatorCanEditRoute(route.reviewStatus, route.live);
            return (
              <li key={route.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900">{route.origin} → {route.destination}</h2>
                      <p className="mt-1 text-sm text-slate-600">
                        {formatMwk(route.fare)} per seat
                        {route.arrivalMinutes ? ` · ${formatDuration(route.arrivalMinutes)}` : ""}
                      </p>
                    </div>
                    <Pill tone={status.tone}>{status.label}</Pill>
                  </div>

                  {route.stops.length > 0 && (
                    <p className="mt-3 text-sm text-slate-700">
                      <span className="font-semibold">{route.stops.some((s) => s.fareFromStart !== null) ? "Stops: " : "Boards at: "}</span>
                      {route.stops.map((s, i) => (i === 0 ? s.label : `${s.label} (${[`+${formatDuration(s.minutesAfterStart)}`, s.fareFromStart !== null && formatMwk(s.fareFromStart)].filter(Boolean).join(", ")})`)).join(" · ")}
                    </p>
                  )}

                  {route.reviewStatus === "changes_requested" && route.reviewNote && (
                    <div className="mt-3"><Notice tone="info"><span className="font-semibold">What to change: </span>{route.reviewNote}</Notice></div>
                  )}
                  {route.reviewStatus === "approved" && route.reviewNote && route.pendingFare === null && (
                    <p className="mt-3 text-sm text-slate-600"><span className="font-semibold">Note from Travel with Hawkins: </span>{route.reviewNote}</p>
                  )}
                  {route.reviewStatus === "approved" && !route.live && (
                    <p className="mt-3 text-sm text-slate-600">Not on sale yet. {route.stops.length === 0 ? "Add where passengers board and send it for review; " : ""}Travel with Hawkins puts it on sale when it&apos;s approved.</p>
                  )}

                  {(
                    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                      {editable && (
                        <button type="button" onClick={() => { setMessage(""); setEditing(route); }} className={buttonSecondary}>
                          {route.reviewStatus === "changes_requested" ? "Fix and resend" : route.reviewStatus === "approved" ? "Add stops or edit" : "Edit"}
                        </button>
                      )}
                      {canManage && route.reviewStatus === "draft" && (
                        <button type="button" onClick={() => void remove(route)} disabled={deleting !== null} className="text-sm font-semibold text-red-700 hover:underline disabled:opacity-50">
                          {deleting === route.id ? "Deleting…" : "Delete draft"}
                        </button>
                      )}
                      {canManage && route.reviewStatus === "approved" && route.live && (
                        route.pendingStops ? (
                          <StopsInReview route={route} onDone={done} />
                        ) : (
                          <>
                            <button type="button" onClick={() => { setMessage(""); setEditing(route); }} className={buttonSecondary}>
                              {route.stops.some((s) => s.fareFromStart !== null) ? "Change stops and prices" : "Add stops and prices"}
                            </button>
                            <FareChange route={route} onDone={done} />
                          </>
                        )
                      )}
                      <button type="button" onClick={() => askAbout({ kind: "route", id: route.id, label: `${route.origin} → ${route.destination}` })} className={`${askButtonClass} ml-auto`}>
                        Ask about this
                      </button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
