"use client";

import { useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/auth";
import { expandWeeklyDates, MAX_TIMETABLE_WEEKS, MAX_TRIPS_PER_BATCH } from "@/lib/routeStops";
import SchedulePanel from "../SchedulePanel";
import { buttonPrimary, Card, inputClass, labelClass, Notice, PageHeading } from "./ui";

type RouteOption = { id: string; label: string };
type VehicleOption = { id: string; registrationNumber: string; displayName: string | null; capacity: number };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Today's date in Malawi (UTC+2), as YYYY-MM-DD. */
function malawiToday(): string {
  return new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10);
}

function shortDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * Adds a regular timetable in one go: a route, a bus, a departure time and
 * the weekdays it runs, repeated for a number of weeks. Days that already
 * have this trip, or where the bus is already out, are skipped and listed.
 */
export default function TimetableTab({ onChanged }: { onChanged: () => void }) {
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [routeId, setRouteId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [time, setTime] = useState("05:00");
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [weeks, setWeeks] = useState(4);
  const [startDate, setStartDate] = useState(malawiToday);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [scheduleKey, setScheduleKey] = useState(0);

  useEffect(() => {
    const id = window.setTimeout(async () => {
      try {
        const response = await authFetch("/api/operators/departures");
        const result = await response.json();
        if (result.success) {
          setRoutes(result.routes);
          setVehicles(result.vehicles);
          if (result.routes.length === 1) setRouteId(result.routes[0].id);
          if (result.vehicles.length === 1) setVehicleId(result.vehicles[0].id);
        } else setError(result.error || "Couldn't load your routes and buses");
      } catch {
        setError("Couldn't reach the server. Check your connection.");
      } finally {
        setLoaded(true);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const dates = useMemo(() => expandWeeklyDates(startDate, days, weeks, malawiToday()), [startDate, days, weeks]);
  const tooMany = dates.length > MAX_TRIPS_PER_BATCH;

  const toggleDay = (day: number) => setDays((all) => (all.includes(day) ? all.filter((d) => d !== day) : [...all, day].sort()));

  const create = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await authFetch("/api/operators/departures/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ routeId, vehicleId, departureTime: time, days, weeks, startDate }),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Couldn't add the trips");
        return;
      }
      const skipped: string[] = result.skipped ?? [];
      setMessage(
        result.created > 0
          ? `Added ${result.created} ${result.created === 1 ? "trip" : "trips"}, ${shortDate(result.first)} to ${shortDate(result.last)}. They are on sale now.` +
              (skipped.length ? ` Skipped ${skipped.length} that already had this trip or this bus out: ${skipped.slice(0, 6).map(shortDate).join(", ")}${skipped.length > 6 ? "…" : ""}.` : "")
          : "No new trips: every one of those days already has this trip, or the bus is out."
      );
      setScheduleKey((k) => k + 1);
      onChanged();
    } catch {
      setError("Couldn't reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  const ready = routeId && vehicleId && /^\d{2}:\d{2}$/.test(time) && dates.length > 0 && !tooMany;

  return (
    <div className="space-y-5">
      <PageHeading title="Timetable" subtitle="Put trips on sale. Set your regular days once instead of adding each trip by hand." />

      {loaded && (routes.length === 0 || vehicles.length === 0) ? (
        <Card>
          <h2 className="text-base font-semibold text-slate-900">Not ready yet</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
            {routes.length === 0 && <li>You need a route that is approved and on sale. Add one under Routes.</li>}
            {vehicles.length === 0 && <li>You need an approved bus with its seat count. Add one under Buses.</li>}
          </ul>
        </Card>
      ) : (
        <Card title="Weekly trips">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="tt-route">Route</label>
              <select id="tt-route" className={inputClass} value={routeId} onChange={(e) => setRouteId(e.target.value)} disabled={!loaded}>
                <option value="">Choose a route</option>
                {routes.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="tt-bus">Bus</label>
              <select id="tt-bus" className={inputClass} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} disabled={!loaded}>
                <option value="">Choose a bus</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.displayName ? `${v.displayName} · ` : ""}{v.registrationNumber} · {v.capacity} seats</option>)}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="tt-time">Leaves at</label>
              <input id="tt-time" type="time" className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>

          <fieldset className="mt-5">
            <legend className={labelClass}>Runs on</legend>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((label, day) => {
                const on = days.includes(day);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDay(day)}
                    className={`h-11 min-w-14 rounded-xl border px-3 text-sm font-semibold transition ${on ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy/40"}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className={labelClass} htmlFor="tt-start">Starting</label>
              <input id="tt-start" type="date" className={inputClass} value={startDate} min={malawiToday()} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor="tt-weeks">For</label>
              <select id="tt-weeks" className={inputClass} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
                {[1, 2, 4, 8, 12, MAX_TIMETABLE_WEEKS].map((w) => <option key={w} value={w}>{w} {w === 1 ? "week" : "weeks"}</option>)}
              </select>
            </div>
          </div>

          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700" aria-live="polite">
            {dates.length === 0
              ? "Pick at least one day."
              : tooMany
                ? `That is ${dates.length} trips. Add at most ${MAX_TRIPS_PER_BATCH} at a time.`
                : `This adds ${dates.length} ${dates.length === 1 ? "trip" : "trips"} at ${time}, ${shortDate(dates[0])} to ${shortDate(dates[dates.length - 1])}.`}
          </div>

          {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
          {message && <div className="mt-4"><Notice tone="success">{message}</Notice></div>}

          <button type="button" onClick={() => void create()} disabled={!ready || busy} className={`${buttonPrimary} mt-5`}>
            {busy ? "Adding trips…" : dates.length && !tooMany ? `Create ${dates.length} ${dates.length === 1 ? "trip" : "trips"}` : "Create trips"}
          </button>
        </Card>
      )}

      <SchedulePanel key={scheduleKey} />
    </div>
  );
}
