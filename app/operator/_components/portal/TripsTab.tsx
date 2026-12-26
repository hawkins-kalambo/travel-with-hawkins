"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { authFetch } from "@/lib/auth";
import { fieldInput, fieldLabel, primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { count, dayName, Panel, Say, Tag, toWords, Waiting } from "./look";
import type { PortalTab } from "./types";

type Trip = {
  id: string;
  routeId: string;
  routeLabel: string;
  travelDate: string;
  departureTime: string | null;
  capacity: number;
  status: string;
  seatsHeld: number;
  officeSold?: number;
  officeKept?: number;
  vehicle: { registrationNumber: string; displayName: string | null } | null;
};

const DAYS_AT_ONCE = 10;

/** Every coming trip, day by day. Tapping one opens its passengers and actions. */
export default function TripsTab({ onGo, onOpenTrip, mayAdd = true }: { onGo: (tab: PortalTab) => void; onOpenTrip: (id: string) => void; /** False for staff who only sell seats. */ mayAdd?: boolean }) {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [canAdd, setCanAdd] = useState({ route: true, bus: true });
  const [error, setError] = useState("");
  const [route, setRoute] = useState("");
  const [showDays, setShowDays] = useState(DAYS_AT_ONCE);

  const load = useCallback(async () => {
    try {
      const result = await (await authFetch("/api/operators/departures")).json();
      if (!result.success) return setError(result.error || "We could not load your trips");
      setTrips(result.departures);
      setCanAdd({ route: result.routes.length > 0, bus: result.vehicles.length > 0 });
    } catch {
      setError("We could not reach the server. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const routes = useMemo(() => [...new Map((trips ?? []).map((trip) => [trip.routeId, trip.routeLabel])).entries()], [trips]);
  const shown = (trips ?? []).filter((trip) => !route || trip.routeId === route);
  const days = [...new Set(shown.map((trip) => trip.travelDate))];

  if (error) return <Say tone="bad">{error}</Say>;
  if (!trips) return <Panel><Waiting>Loading your trips</Waiting></Panel>;

  if (mayAdd && (!canAdd.route || !canAdd.bus)) {
    return (
      <Panel title="Almost ready for trips" note="Before you can sell seats, you need:">
        <ul className="mt-3 grid gap-3">
          {!canAdd.route && <li className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6ebf3] pt-3"><span className="text-base font-bold">A route we have approved</span><button type="button" onClick={() => onGo("routes")} className={secondaryButton}>Open routes</button></li>}
          {!canAdd.bus && <li className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e6ebf3] pt-3"><span className="text-base font-bold">A bus we have approved, with its seats</span><button type="button" onClick={() => onGo("buses")} className={secondaryButton}>Open buses</button></li>}
        </ul>
      </Panel>
    );
  }

  return (
    <div className="grid gap-4 lg:gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        {routes.length > 1 ? (
          <label className="min-w-0 flex-1 sm:max-w-md">
            <span className={fieldLabel}>Route</span>
            <select value={route} onChange={(event) => { setRoute(event.target.value); setShowDays(DAYS_AT_ONCE); }} className={fieldInput}>
              <option value="">All routes</option>
              {routes.map(([id, label]) => <option key={id} value={id}>{toWords(label)}</option>)}
            </select>
          </label>
        ) : (
          <p className="text-base font-bold">{count(shown.length, "trip")} coming</p>
        )}
        {mayAdd && <button type="button" onClick={() => onGo("add-trips")} className={`${primaryButton} w-full sm:w-auto`}><Plus size={20} aria-hidden="true" /> Add trips</button>}
      </div>

      {days.length === 0 && <Panel title="No trips yet" note={mayAdd ? "Add the days and time your bus runs. Travellers can book as soon as you do." : "Trips show here when your manager adds them."} />}

      {days.slice(0, showDays).map((day) => (
        <section key={day} aria-label={dayName(day, true)}>
          <h2 className="mb-2 px-1 text-lg font-extrabold tracking-[-0.01em] text-navy">{dayName(day, true)}</h2>
          <ul className="overflow-hidden rounded-[20px] bg-white shadow-[0_4px_14px_rgba(11,25,49,0.07)]">
            {shown.filter((trip) => trip.travelDate === day).map((trip) => {
              const gone = trip.status === "cancelled";
              const taken = trip.seatsHeld + (trip.officeSold ?? 0);
              const share = trip.capacity > 0 ? Math.min(1, taken / trip.capacity) : 0;
              return (
                <li key={trip.id} className="border-t border-[#e6ebf3] first:border-0">
                  <button type="button" onClick={() => onOpenTrip(trip.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-[#f4f8fd] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange sm:gap-5 sm:px-6">
                    <span className={`w-[70px] flex-none text-[24px] font-extrabold leading-none tracking-[-0.03em] tabular-nums ${gone ? "text-slate-text line-through" : "text-navy"}`}>{trip.departureTime ? trip.departureTime.slice(0, 5) : "--:--"}</span>
                    <span className="grid min-w-0 flex-1 gap-1 sm:grid-cols-[1.4fr_1fr] sm:items-center sm:gap-5">
                      <span className="min-w-0">
                        <span className="block text-base font-bold leading-snug [overflow-wrap:anywhere]">{toWords(trip.routeLabel)}</span>
                        <span className="block text-sm leading-snug text-slate-text">{trip.status === "closed" && <span className="font-bold text-orange-text">Sales stopped. </span>}{trip.vehicle ? trip.vehicle.displayName || trip.vehicle.registrationNumber : "No bus chosen"}</span>
                      </span>
                      {gone ? (
                        <span><Tag tone="bad">Cancelled</Tag></span>
                      ) : (
                        <span className="flex items-center gap-3">
                          <span aria-hidden="true" className="h-2 max-w-32 flex-1 overflow-hidden rounded-full bg-[#dfe7f2]"><span className="block h-full rounded-full bg-orange" style={{ width: `${share * 100}%` }} /></span>
                          <span className="text-[15px] font-bold tabular-nums">{taken} of {trip.capacity}{trip.officeKept ? <span className="block text-sm font-normal leading-snug text-slate-text">{trip.officeKept} kept for you</span> : null}</span>
                        </span>
                      )}
                    </span>
                    <ChevronRight size={20} aria-hidden="true" className="flex-none text-[#8da2c2]" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {days.length > showDays && <button type="button" onClick={() => setShowDays((n) => n + DAYS_AT_ONCE)} className={`${secondaryButton} justify-self-center`}>Show later days</button>}
    </div>
  );
}
