"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { fieldInput, fieldLabel, primaryButton } from "@/app/components/booking/styles";
import { formatDuration, operatorCanEditRoute } from "@/lib/routeStops";
import { askAbout } from "./ask";
import { takePortalIntent } from "./intent";
import { Ask, Panel, Say, smallNavy, smallPlain, Tag, Waiting, type Tone } from "./look";
import RouteEditor, { type RoutePrefill } from "./RouteEditor";
import type { OperatorRoute } from "./types";

/** Where a route is on its way to being sold, in plain words. */
function state(route: OperatorRoute): { text: string; tone: Tone } {
  if (route.reviewStatus === "changes_requested") return { text: "Please change something", tone: "wait" };
  if (route.reviewStatus === "submitted") return { text: "We are checking it", tone: "plain" };
  if (route.reviewStatus === "draft") return { text: "Not sent to us yet", tone: "plain" };
  if (route.live) return { text: "On sale", tone: "good" };
  return { text: "Approved, not on sale yet", tone: "plain" };
}

/** The stops as a line on a map, each with its time and price from the start. */
function RouteLine({ route }: { route: OperatorRoute }) {
  const [first, ...rest] = route.stops;
  const points = [
    { key: "start", name: route.origin, place: first && first.label !== route.origin ? first.label : "", time: "", price: null as number | null, end: true },
    ...rest.map((stop) => ({ key: stop.id, name: stop.place ?? stop.label, place: stop.place && stop.label !== stop.place ? stop.label : "", time: formatDuration(stop.minutesAfterStart), price: stop.fareFromStart, end: false })),
    { key: "end", name: route.destination, place: "", time: route.arrivalMinutes ? formatDuration(route.arrivalMinutes) : "", price: route.fare, end: true },
  ];
  return (
    <ol className="mt-4">
      {points.map((point, index) => (
        <li key={point.key} className="relative flex gap-4 pb-3.5 last:pb-0">
          {index < points.length - 1 && <span aria-hidden="true" className="absolute left-[7px] top-3 h-full w-[3px] bg-orange" />}
          <span aria-hidden="true" className={`relative mt-1 h-[17px] w-[17px] flex-none rounded-full border-[3.5px] bg-white ${point.end ? "border-navy" : "border-orange"}`} />
          <span className="min-w-0 flex-1 text-base leading-snug">
            <span className={point.end ? "font-bold" : ""}>{point.name}</span>
            {(point.place || point.time) && <span className="block text-sm text-slate-text">{[point.place, point.time && `after ${point.time}`].filter(Boolean).join(", ")}</span>}
          </span>
          <span className="flex-none text-base font-bold tabular-nums">{point.price ? formatMwk(point.price) : index === 0 ? "" : <span className="text-sm font-normal text-slate-text">Get on only</span>}</span>
        </li>
      ))}
    </ol>
  );
}

function RouteCard({ route, canManage, onEdit, onSent }: { route: OperatorRoute; canManage: boolean; onEdit: () => void; onSent: (message: string) => void }) {
  const [asking, setAsking] = useState<"price" | "delete" | null>(null);
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = state(route);
  const name = `${route.origin} to ${route.destination}`;
  const newPrice = Number(price.replace(/[^0-9]/g, ""));
  const selling = route.reviewStatus === "approved" && route.live;

  const send = async (method: "PATCH" | "DELETE", body: unknown, done: string) => {
    setBusy(true);
    setError("");
    try {
      const response = await authFetch(`/api/operators/routes/${route.id}`, method === "DELETE" ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (result.success) onSent(done);
      else setError(result.error || "That did not work");
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  return (
    <Panel className="flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h2 className="min-w-0 text-xl font-extrabold leading-tight tracking-[-0.01em] text-navy">{name}</h2>
        <Tag tone={now.tone}>{now.text}</Tag>
      </div>
      <RouteLine route={route} />

      <div className="mt-4 grid gap-3 empty:hidden">
        {route.reviewStatus === "changes_requested" && route.reviewNote && <Say tone="wait">{route.reviewNote}</Say>}
        {route.reviewStatus === "approved" && route.reviewNote && route.pendingFare === null && !route.pendingStops && <p className="text-[15px] leading-relaxed text-[#43566a]">Our note: {route.reviewNote}</p>}
        {route.reviewStatus === "approved" && !route.live && <p className="text-[15px] leading-relaxed text-[#43566a]">{route.stops.length === 0 ? "Add where people get on, and send it to us." : "We put it on sale when everything is ready."}</p>}
        {route.pendingFare !== null && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-[#eef3fa] px-4 py-2">
            <p className="text-[15px]">We are checking your new price, <span className="font-bold">{formatMwk(route.pendingFare)}</span></p>
            {canManage && <button type="button" disabled={busy} onClick={() => void send("PATCH", { pendingFare: null }, "We stopped the price change. The old price stays.")} className="min-h-11 text-[15px] font-bold text-navy">Take it back</button>}
          </div>
        )}
        {route.pendingStops && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-[#eef3fa] px-4 py-2">
            <p className="text-[15px]">We are checking your new stops and prices</p>
            {canManage && <button type="button" disabled={busy} onClick={() => void send("PATCH", { pendingStops: null }, "We stopped the change. The old stops and prices stay.")} className="min-h-11 text-[15px] font-bold text-navy">Take it back</button>}
          </div>
        )}
        {error && <Say tone="bad">{error}</Say>}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        {canManage && operatorCanEditRoute(route.reviewStatus, route.live) && (
          <button type="button" onClick={onEdit} className={route.reviewStatus === "approved" ? smallPlain : smallNavy}>{route.reviewStatus === "changes_requested" ? "Change it and send again" : route.reviewStatus === "approved" ? "Change it" : "Finish it"}</button>
        )}
        {canManage && selling && !route.pendingStops && <button type="button" onClick={onEdit} className={smallPlain}>{route.stops.some((stop) => stop.fareFromStart !== null) ? "Change stops and prices" : "Add stops and prices"}</button>}
        {canManage && selling && !route.pendingStops && route.pendingFare === null && <button type="button" onClick={() => setAsking("price")} className={smallPlain}>Change only the full price</button>}
        {canManage && route.reviewStatus === "draft" && <button type="button" onClick={() => setAsking("delete")} className="min-h-11 px-2 text-[15px] font-bold text-red-700">Delete</button>}
        <button type="button" onClick={() => askAbout({ kind: "route", id: route.id, label: name })} className="min-h-11 px-2 text-[15px] font-bold text-navy">Ask us</button>
      </div>

      {asking === "price" && (
        <Ask title={`New price, ${name}`} yes="Send it to us" ready={newPrice > 0 && newPrice !== route.fare} onYes={() => send("PATCH", { pendingFare: newPrice }, "Sent to us. The old price stays until we approve the new one.")} onClose={() => setAsking(null)}>
          <p>Now {formatMwk(route.fare)} for one seat, the whole way. The old price stays until we approve the new one.</p>
          <label className="mt-2 block">
            <span className={fieldLabel}>New price for one seat (MWK)</span>
            <input autoFocus inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} className={`${fieldInput} text-lg font-bold placeholder:font-normal`} />
          </label>
        </Ask>
      )}
      {asking === "delete" && <Ask title={`Delete ${name}?`} yes="Delete it" danger onYes={() => send("DELETE", null, "Deleted.")} onClose={() => setAsking(null)}><p>You have not sent this route to us yet. Nobody can book it.</p></Ask>}
    </Panel>
  );
}

/**
 * The company's routes. `open` comes from the address ("new" or a route's
 * id), so the phone's back button leaves the form and not the portal.
 */
export default function RoutesTab({ canManage, open, onOpen, onChanged }: { canManage: boolean; open: string | null; onOpen: (id: string | null) => void; onChanged: () => void }) {
  const [routes, setRoutes] = useState<OperatorRoute[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [prefill, setPrefill] = useState<RoutePrefill | null>(null);
  // After a new route is saved, offer to set up the same journey the other way.
  const [returnTrip, setReturnTrip] = useState<RoutePrefill | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/operators/routes")).json();
      if (!result.success) return setError(result.error || "We could not load your routes");
      setRoutes(result.routes);
      setError("");
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load();
      // Opened from the setup guide's "Add a route" button.
      if (canManage && takePortalIntent("new-route")) onOpen("new");
    }, 0);
    return () => window.clearTimeout(id);
  }, [load, canManage, onOpen]);

  const done = (text: string, saved?: RoutePrefill) => {
    setMessage(text);
    const reverse = saved ? { origin: saved.destination, destination: saved.origin, fare: saved.fare } : null;
    const exists = reverse && routes?.some((route) => route.origin === reverse.origin && route.destination === reverse.destination);
    setReturnTrip(reverse && !exists ? reverse : null);
    setPrefill(null);
    if (open) onOpen(null);
    void load();
    onChanged();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const start = (from: RoutePrefill | null) => {
    setMessage("");
    setReturnTrip(null);
    setPrefill(from);
    onOpen("new");
  };

  if (error && !routes) return <Say tone="bad">{error}</Say>;
  if (!routes) return <Panel><Waiting>Loading your routes</Waiting></Panel>;

  const existing = open && open !== "new" ? routes.find((route) => route.id === open) ?? null : null;
  if (canManage && (open === "new" || existing)) {
    return (
      <div>
        <button type="button" onClick={() => onOpen(null)} className="-mt-2 inline-flex min-h-11 items-center gap-1.5 text-[15px] font-bold text-navy"><ArrowLeft size={18} aria-hidden="true" /> All routes</button>
        <h2 className="mb-4 mt-1 text-2xl font-extrabold leading-tight tracking-[-0.02em] text-navy lg:text-[28px]">{existing ? `${existing.origin} to ${existing.destination}` : prefill ? "The way back" : "New route"}</h2>
        <RouteEditor key={existing?.id ?? "new"} route={existing} prefill={existing ? null : prefill} onDone={done} onCancel={() => onOpen(null)} />
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:gap-6">
      {message && <Say tone="good">{message}</Say>}
      {error && <Say tone="bad">{error}</Say>}
      {returnTrip && canManage && (
        <Panel title="Does the bus also come back?" note={`${returnTrip.origin} to ${returnTrip.destination}, for the same price.`}>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => start(returnTrip)} className={smallNavy}>Add the way back</button>
            <button type="button" onClick={() => setReturnTrip(null)} className={smallPlain}>Not now</button>
          </div>
        </Panel>
      )}
      {routes.length === 0 ? (
        <Panel title="Add your first route" note="Choose the two towns, where you stop, and your prices. We check it before it goes on sale.">
          {canManage && <button type="button" onClick={() => start(null)} className={`${primaryButton} mt-5 w-full sm:w-auto`}><Plus size={20} aria-hidden="true" /> Add a route</button>}
        </Panel>
      ) : (
        <>
          {canManage && <button type="button" onClick={() => start(null)} className={`${primaryButton} w-full sm:w-auto sm:justify-self-end`}><Plus size={20} aria-hidden="true" /> Add a route</button>}
          <ul className="grid gap-4 lg:grid-cols-2 lg:gap-6">
            {routes.map((route) => <li key={route.id} className="grid"><RouteCard route={route} canManage={canManage} onEdit={() => { setMessage(""); onOpen(route.id); }} onSent={done} /></li>)}
          </ul>
        </>
      )}
    </div>
  );
}
