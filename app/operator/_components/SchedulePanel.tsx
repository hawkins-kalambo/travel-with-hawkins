"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/auth";

type RouteOption = { id: string; label: string; fare: number | null };
type VehicleOption = { id: string; registrationNumber: string; displayName: string | null; capacity: number };
type Departure = {
  id: string;
  routeLabel: string;
  travelDate: string;
  departureTime: string | null;
  capacity: number;
  status: string;
  seatsHeld: number;
  vehicle: { registrationNumber: string; displayName: string | null } | null;
};

const STATUS_COPY: Record<string, { label: string; tone: string }> = {
  published: { label: "Open for booking", tone: "bg-green-50 text-green-800" },
  closed: { label: "Sales stopped", tone: "bg-orange-50 text-orange-800" },
  cancelled: { label: "Cancelled", tone: "bg-red-50 text-red-800" },
  completed: { label: "Completed", tone: "bg-slate-100 text-slate-700" },
  draft: { label: "Draft", tone: "bg-slate-100 text-slate-700" },
};

const ACTIONS: Record<string, { label: string; action: "stop" | "reopen" | "cancel" }[]> = {
  published: [
    { label: "Stop sales", action: "stop" },
    { label: "Cancel trip", action: "cancel" },
  ],
  closed: [
    { label: "Reopen sales", action: "reopen" },
    { label: "Cancel trip", action: "cancel" },
  ],
};

const emptyForm = { routeId: "", vehicleId: "", travelDate: "", departureTime: "" };

// Bus choice part 2 (D9/D10): schedule your buses on your routes, and stop
// sales or cancel a trip. Each scheduled bus becomes a bookable trip with
// the bus's seat count.
export default function SchedulePanel() {
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const response = await authFetch("/api/operators/departures");
    const result = await response.json();
    if (!result.success) {
      setError(result.error || "Failed to load schedule");
    } else {
      setRoutes(result.routes);
      setVehicles(result.vehicles);
      setDepartures(result.departures);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const schedule = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await authFetch("/api/operators/departures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Failed to schedule trip");
        return;
      }
      setMessage("Trip scheduled — travellers can now book this bus.");
      setForm({ ...emptyForm, routeId: form.routeId, vehicleId: form.vehicleId });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const act = async (departure: Departure, action: "stop" | "reopen" | "cancel") => {
    if (action === "cancel" && !window.confirm(`Cancel the ${departure.departureTime?.slice(0, 5) ?? ""} trip on ${departure.travelDate}?`)) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const response = await authFetch(`/api/operators/departures/${departure.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Action failed");
        return;
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h2 className="text-lg font-bold text-slate-900">Schedule your buses</h2>
      <p className="mt-1 text-sm text-slate-600">
        Pick a route, a bus, a date and a time. Travellers will see the bus (with its approved photos and your logo) and can book a seat on it.
      </p>

      {error && <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {message && <p className="mt-3 rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700">{message}</p>}

      {loaded && (routes.length === 0 || vehicles.length === 0) ? (
        <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {routes.length === 0
            ? "You have no active routes yet — Travel with Hawkins sets these up with you."
            : "You need at least one approved (active) intercity bus with a seat count before you can schedule trips."}
        </p>
      ) : (
        <form onSubmit={schedule} className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <select className="input-field" required value={form.routeId} onChange={(e) => setForm({ ...form, routeId: e.target.value })}>
            <option value="">Route…</option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.label}
              </option>
            ))}
          </select>
          <select className="input-field" required value={form.vehicleId} onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
            <option value="">Bus…</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.registrationNumber}
                {vehicle.displayName ? ` · ${vehicle.displayName}` : ""} · {vehicle.capacity} seats
              </option>
            ))}
          </select>
          <input className="input-field" type="date" required value={form.travelDate} onChange={(e) => setForm({ ...form, travelDate: e.target.value })} />
          <input className="input-field" type="time" required value={form.departureTime} onChange={(e) => setForm({ ...form, departureTime: e.target.value })} />
          <button type="submit" disabled={busy} className="btn-primary disabled:opacity-50">
            {busy ? "Saving…" : "Schedule trip"}
          </button>
        </form>
      )}

      <div className="mt-6 space-y-2">
        {loaded && departures.length === 0 && <p className="text-sm text-slate-500">No upcoming trips.</p>}
        {departures.map((departure) => {
          const status = STATUS_COPY[departure.status] ?? { label: departure.status, tone: "bg-slate-100 text-slate-700" };
          return (
            <div key={departure.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {departure.travelDate} · {departure.departureTime ? departure.departureTime.slice(0, 5) : "No set time"} · {departure.routeLabel}
                </p>
                <p className="text-xs text-slate-500">
                  {departure.vehicle
                    ? `${departure.vehicle.registrationNumber}${departure.vehicle.displayName ? ` · ${departure.vehicle.displayName}` : ""}`
                    : "No bus assigned (created by a web booking)"}{" "}
                  · {departure.seatsHeld}/{departure.capacity} seats booked
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status.tone}`}>{status.label}</span>
                {(ACTIONS[departure.status] ?? []).map((item) => (
                  <button
                    key={item.action}
                    onClick={() => void act(departure, item.action)}
                    disabled={busy}
                    className={`btn-secondary px-3 py-1 text-xs disabled:opacity-50 ${item.action === "cancel" ? "text-red-700" : ""}`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
