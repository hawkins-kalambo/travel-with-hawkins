"use client";

import { useEffect, useMemo, useState } from "react";
import { authFetch } from "@/lib/auth";
import { fieldInput, fieldLabel, primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { expandWeeklyDates, MAX_TIMETABLE_WEEKS, MAX_TRIPS_PER_BATCH } from "@/lib/routeStops";
import { Choice, count, Panel, Say, shortDay, today, toWords, Waiting } from "./look";

type RouteOption = { id: string; label: string };
type BusOption = { id: string; registrationNumber: string; displayName: string | null; capacity: number; officeSeats?: number };

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LONG_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The weeks ahead, with the days the bus will run filled in. */
function Calendar({ dates }: { dates: string[] }) {
  const on = new Set(dates);
  const first = dates[0];
  const monday = addDays(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
  const weeks = Math.ceil((Date.parse(dates[dates.length - 1]) - Date.parse(monday) + 86_400_000) / (7 * 86_400_000));
  return (
    <div aria-hidden="true" className="mt-4 grid grid-cols-7 gap-1 text-center text-[13px]">
      {DAYS.map((day) => <span key={day} className="pb-0.5 text-slate-text">{day}</span>)}
      {Array.from({ length: Math.min(weeks, 5) * 7 }, (_, i) => {
        const date = addDays(monday, i);
        return <span key={date} className={`grid h-9 place-items-center rounded-lg font-bold tabular-nums ${on.has(date) ? "bg-orange text-navy-midnight" : "text-[#8193ac]"}`}>{Number(date.slice(8))}</span>;
      })}
      {weeks > 5 && <span className="col-span-7 pt-1 text-sm text-slate-text">and {count(weeks - 5, "more week")}</span>}
    </div>
  );
}

/**
 * Puts trips on sale: the days a bus runs every week, or one extra day. Days
 * that already have this trip, or where the bus is out, are skipped and named.
 */
export default function AddTrips({ onChanged, onDone }: { onChanged: () => void; onDone: () => void }) {
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [buses, setBuses] = useState<BusOption[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [how, setHow] = useState<"weekly" | "once">("weekly");
  const [routeId, setRouteId] = useState("");
  const [busId, setBusId] = useState("");
  const [time, setTime] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const [weeks, setWeeks] = useState(4);
  const [startDate, setStartDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");

  useEffect(() => {
    const id = window.setTimeout(async () => {
      try {
        const result = await (await authFetch("/api/operators/departures")).json();
        if (!result.success) return setError(result.error || "We could not load your routes and buses");
        setRoutes(result.routes);
        setBuses(result.vehicles);
        if (result.routes.length === 1) setRouteId(result.routes[0].id);
        if (result.vehicles.length === 1) setBusId(result.vehicles[0].id);
      } catch {
        setError("We could not reach the server. Check your connection.");
      } finally {
        setLoaded(true);
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const dates = useMemo(() => (how === "once" ? (startDate >= today() ? [startDate] : []) : expandWeeklyDates(startDate, days, weeks, today())), [how, startDate, days, weeks]);
  const tooMany = dates.length > MAX_TRIPS_PER_BATCH;
  const timeOk = /^\d{2}:\d{2}$/.test(time);
  const ready = Boolean(routeId && busId && timeOk && dates.length && !tooMany);
  const bus = buses.find((option) => option.id === busId);
  const route = routes.find((option) => option.id === routeId);

  const save = async () => {
    setBusy(true);
    setError("");
    setAdded("");
    try {
      const once = how === "once";
      const response = await authFetch(once ? "/api/operators/departures" : "/api/operators/departures/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(once ? { routeId, vehicleId: busId, travelDate: startDate, departureTime: time } : { routeId, vehicleId: busId, departureTime: time, days, weeks, startDate }),
      });
      const result = await response.json();
      if (!result.success) return setError(result.error || "We could not add the trips");
      if (once) {
        setAdded(`Added. The bus on ${shortDay(startDate)} at ${time} is on sale now.`);
      } else {
        const skipped: string[] = result.skipped ?? [];
        const named = `${skipped.slice(0, 6).map(shortDay).join(", ")}${skipped.length > 6 ? " and more" : ""}`;
        setAdded(
          result.created > 0
            ? `Added ${count(result.created, "trip")}, ${shortDay(result.first)} to ${shortDay(result.last)}. They are on sale now.${skipped.length ? ` We left out ${named}: this trip is already there, or the bus is out.` : ""}`
            : "No new trips. This trip is already there on each of those days, or the bus is out."
        );
      }
      onChanged();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  if (!loaded) return <Panel><Waiting /></Panel>;

  return (
    <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr] lg:gap-6">
      <div className="grid min-w-0 content-start gap-4">
        {added && (
          <div className="grid gap-3">
            <Say tone="good">{added}</Say>
            <button type="button" onClick={onDone} className={`${secondaryButton} justify-self-start`}>See all trips</button>
          </div>
        )}
        <Panel>
          <Choice label="How often" value={how} onChange={setHow} options={[{ value: "weekly", label: "Every week" }, { value: "once", label: "One day only" }]} />
          <div className="mt-5 grid gap-4">
            <label>
              <span className={fieldLabel}>Route</span>
              <select value={routeId} onChange={(event) => setRouteId(event.target.value)} className={fieldInput}>
                <option value="">Choose a route</option>
                {routes.map((option) => <option key={option.id} value={option.id}>{toWords(option.label)}</option>)}
              </select>
            </label>
            <label>
              <span className={fieldLabel}>Bus</span>
              <select value={busId} onChange={(event) => setBusId(event.target.value)} className={fieldInput}>
                <option value="">Choose a bus</option>
                {buses.map((option) => <option key={option.id} value={option.id}>{[option.displayName, option.registrationNumber, `${option.capacity} seats`].filter(Boolean).join(", ")}</option>)}
              </select>
            </label>
            {how === "weekly" && (
              <fieldset>
                <legend className={fieldLabel}>Days it runs</legend>
                <div className="grid grid-cols-7 gap-1.5">
                  {DAYS.map((label, day) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={days.includes(day)}
                      aria-label={LONG_DAYS[day]}
                      onClick={() => setDays((all) => (all.includes(day) ? all.filter((d) => d !== day) : [...all, day].sort()))}
                      className={`min-h-[50px] rounded-xl border-[1.5px] text-[15px] font-bold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${days.includes(day) ? "border-navy bg-navy text-white" : "border-[#b9c5d8] bg-white text-navy hover:border-navy"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className={fieldLabel}>Leaves at</span>
                <input type="time" value={time} onChange={(event) => setTime(event.target.value)} className={fieldInput} />
              </label>
              <label>
                <span className={fieldLabel}>{how === "weekly" ? "Starting" : "Day"}</span>
                <input type="date" value={startDate} min={today()} onChange={(event) => setStartDate(event.target.value)} className={fieldInput} />
              </label>
            </div>
            {how === "weekly" && (
              <label>
                <span className={fieldLabel}>For how long</span>
                <select value={weeks} onChange={(event) => setWeeks(Number(event.target.value))} className={fieldInput}>
                  {[1, 2, 4, 8, 12, MAX_TIMETABLE_WEEKS].map((n) => <option key={n} value={n}>{count(n, "week")}</option>)}
                </select>
              </label>
            )}
          </div>
        </Panel>
      </div>

      <Panel title="Before you add them" className="h-fit lg:sticky lg:top-6">
        <div aria-live="polite">
          {how === "weekly" && !days.length ? (
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Choose the days, and you see them here.</p>
          ) : !dates.length ? (
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Choose a day from today.</p>
          ) : (
            <>
              <p className="mt-1.5 text-base leading-relaxed text-[#27394d]">
                <span className="font-bold">{count(dates.length, "trip")}</span>
                {route ? `, ${toWords(route.label)}` : ""}
                {timeOk ? `, at ${time}` : ""}. {bus ? (bus.officeSeats ? `Each one sells ${bus.capacity - bus.officeSeats} seats online and keeps ${bus.officeSeats} for your office.` : `Each one sells ${bus.capacity} seats.`) : ""}
              </p>
              <Calendar dates={dates} />
              {tooMany && <div className="mt-3"><Say tone="wait">You can add up to {MAX_TRIPS_PER_BATCH} trips at a time. Choose fewer weeks.</Say></div>}
            </>
          )}
        </div>
        {error && <div className="mt-4"><Say tone="bad">{error}</Say></div>}
        <button type="button" onClick={() => void save()} disabled={!ready || busy} className={`${primaryButton} mt-5 w-full`}>{busy ? "Adding" : dates.length && !tooMany ? `Add ${count(dates.length, "trip")}` : "Add trips"}</button>
        <p className="mt-3 text-sm leading-relaxed text-slate-text">Travellers can book as soon as you add them.</p>
      </Panel>
    </div>
  );
}
