"use client";

import { useMemo, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { placesAlong, sharesAlong } from "@/lib/malawiPlaces";
import { routePoints, segmentBetween } from "@/lib/routeSegments";
import { MAX_STOPS, type StopInput } from "@/lib/routeStops";
import { BUS_ROUTE_TOWNS_BY_DISTRICT, canonicalBusTown, QUICK_PICK_ROUTES } from "@/lib/tripSearchData";
import type { OperatorRoute } from "./types";
import { buttonPrimary, buttonSecondary, Card, inputClass, labelClass, Notice } from "./ui";

const timeInput = inputClass.replace("w-full", "w-12 px-1 text-center");

type StopDraft = {
  key: number;
  /** The town the stop is in; "" on a pick-up spot. */
  place: string;
  /** The exact spot: "Jenda filling station". Follows the town until typed. */
  label: string;
  hours: string;
  minutes: string;
  price: string;
  /** People can get on here but not off, so it has no price. */
  pickupOnly: boolean;
};

let nextKey = 1;
const newStop = (patch: Partial<StopDraft> = {}): StopDraft => ({ key: nextKey++, place: "", label: "", hours: "", minutes: "", price: "", pickupOnly: false, ...patch });

function splitMinutes(total: number | null | undefined): { hours: string; minutes: string } {
  if (!total) return { hours: "", minutes: "" };
  return { hours: String(Math.floor(total / 60)), minutes: String(total % 60) };
}

function toMinutes(hours: string, minutes: string): number {
  return (Number(hours) || 0) * 60 + (Number(minutes) || 0);
}

const digits = (value: string) => Number(value.replace(/[^0-9]/g, ""));

function draftsFrom(stops: StopInput[]): StopDraft[] {
  return stops.map((stop, index) =>
    newStop({
      place: stop.place ?? "",
      label: index > 0 && stop.label === stop.place ? "" : stop.label,
      ...splitMinutes(stop.minutesAfterStart),
      price: stop.fareFromStart === null ? "" : String(stop.fareFromStart),
      pickupOnly: index > 0 && stop.fareFromStart === null,
    })
  );
}

/**
 * Creates or edits a route: start and end town, the full fare, how long it
 * takes, and the stops on the way with one price each. The price between two
 * stops is worked out from those, and shown before the operator sends it.
 * Operators save a draft or send it to Travel with Hawkins for review. On a
 * route that is on sale the towns stay fixed, and the current stops and
 * prices keep selling until the change is approved.
 */
export type RoutePrefill = { origin: string; destination: string; fare: number };

/** Every town and trading centre a bus can use, grouped by district. */
function PlaceOptions({ taken }: { taken: string }) {
  return BUS_ROUTE_TOWNS_BY_DISTRICT.map(({ district, places }) => (
    <optgroup key={district} label={district}>
      {places.map((place) => <option key={place} value={place} disabled={place === taken}>{place}</option>)}
    </optgroup>
  ));
}

export default function RouteEditor({
  route,
  prefill = null,
  onDone,
  onCancel,
}: {
  route: OperatorRoute | null;
  prefill?: RoutePrefill | null;
  onDone: (message: string, saved?: RoutePrefill) => void;
  onCancel: () => void;
}) {
  // Towns come from the same list travellers search. An older route typed by
  // hand that isn't on the list shows blank until the operator picks a town.
  const live = Boolean(route?.live && route.reviewStatus === "approved");
  const current = route?.pendingStops ?? (route ? { fare: route.fare, arrivalMinutes: route.arrivalMinutes, stops: route.stops } : null);
  const [origin, setOrigin] = useState(canonicalBusTown(route?.origin ?? prefill?.origin) ?? "");
  const [destination, setDestination] = useState(canonicalBusTown(route?.destination ?? prefill?.destination) ?? "");
  const [fare, setFare] = useState(current ? String(current.fare) : prefill ? String(prefill.fare) : "");
  const [stops, setStops] = useState<StopDraft[]>(() => (current?.stops.length ? draftsFrom(current.stops) : [newStop()]));
  const arrival = splitMinutes(current?.arrivalMinutes);
  const [arrivalHours, setArrivalHours] = useState(arrival.hours);
  const [arrivalMins, setArrivalMins] = useState(arrival.minutes);
  const [saving, setSaving] = useState<"draft" | "submit" | null>(null);
  const [error, setError] = useState("");
  const [showTrips, setShowTrips] = useState(false);

  // The first stop is where the bus leaves from, so it follows the start town
  // until the operator renames it.
  const firstStopLabel = stops[0]?.label || origin;
  const fullFare = digits(fare);
  const totalMinutes = toMinutes(arrivalHours, arrivalMins);
  const readyToPrice = Boolean(origin && destination && origin !== destination && fullFare > 0 && totalMinutes > 0);

  const road = useMemo(() => placesAlong(origin, destination), [origin, destination]);
  const used = new Set(stops.map((stop) => stop.place));
  const suggested = road.slice(1, -1).filter((place) => !used.has(place));
  const full = stops.length >= MAX_STOPS;

  const updateStop = (key: number, patch: Partial<StopDraft>) => setStops((all) => all.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const removeStop = (key: number) => setStops((all) => all.filter((s) => s.key !== key));
  const moveStop = (index: number, by: -1 | 1) =>
    setStops((all) => {
      const target = index + by;
      if (index === 0 || target <= 0 || target >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });

  // A town on the road goes in where the bus passes it, with a time and price
  // worked out from the distance for the operator to correct.
  const suggestion = (place: string): Pick<StopDraft, "hours" | "minutes" | "price"> => {
    const share = sharesAlong(road)[road.indexOf(place)];
    if (!readyToPrice || !share) return { hours: "", minutes: "", price: "" };
    const time = splitMinutes(Math.max(5, Math.round((totalMinutes * share) / 5) * 5));
    return { ...time, price: String(Math.min(fullFare - 500, Math.max(500, Math.round((fullFare * share) / 500) * 500))) };
  };
  const addTown = (place: string) => {
    if (!place || used.has(place) || full) return;
    const position = road.indexOf(place);
    setStops((all) => {
      const next = position < 0 ? -1 : all.findIndex((stop, index) => index > 0 && road.indexOf(stop.place) > position);
      const stop = newStop({ place, label: "", ...suggestion(place) });
      return next < 0 ? [...all, stop] : [...all.slice(0, next), stop, ...all.slice(next)];
    });
  };

  const stopLabel = (stop: StopDraft, index: number) => (index === 0 ? firstStopLabel : stop.label.trim() || stop.place);
  const stopsToSend: StopInput[] = stops.map((stop, index) => ({
    label: stopLabel(stop, index),
    place: index === 0 ? origin : stop.place || null,
    minutesAfterStart: index === 0 ? 0 : toMinutes(stop.hours, stop.minutes),
    fareFromStart: index === 0 || stop.pickupOnly || !stop.price ? null : digits(stop.price),
  }));

  // Every trip the prices make, exactly as travellers will see them.
  const points = origin && destination && fullFare > 0
    ? routePoints({ origin, destination, fare: fullFare, arrivalMinutes: totalMinutes }, stopsToSend.map((stop, index) => ({ ...stop, id: String(index) })))
    : [];
  const trips = points.flatMap((from, a) => points.slice(a + 1).flatMap((to) => {
    const segment = segmentBetween(points, from.place, to.place);
    return segment ? [{ from: from.place, to: to.place, fare: segment.fare }] : [];
  }));

  const save = async (submit: boolean) => {
    setError("");
    const unpriced = stops.find((stop, index) => index > 0 && !stop.pickupOnly && !digits(stop.price));
    if (unpriced) return setError(`Enter the price from ${origin || "the start"} to ${unpriced.label || unpriced.place || "each stop"}, or mark it as pick-up only.`);
    setSaving(submit ? "submit" : "draft");
    const body = { origin, destination, fare: fullFare, stops: stopsToSend, arrivalMinutes: totalMinutes, submit };
    try {
      const response = await authFetch(route ? `/api/operators/routes/${route.id}` : "/api/operators/routes", {
        method: route ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!result.success) {
        setError(result.error || "Couldn't save the route");
        return;
      }
      const message = live
        ? "Sent for review. Your current stops and prices keep selling until it's approved."
        : submit ? `${origin} → ${destination} was sent for review. We'll email you when it's checked.` : "Draft saved.";
      onDone(message, route ? undefined : { origin, destination, fare: body.fare });
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-5">
      {route?.reviewStatus === "changes_requested" && route.reviewNote && (
        <Notice tone="info">
          <span className="font-semibold">What to change: </span>
          {route.reviewNote}
        </Notice>
      )}

      <Card title="Route">
        {!route && !prefill && (
          <div className="mb-4">
            <p className="mb-2 text-sm text-slate-600">Main routes. Tap one, or choose any two towns below.</p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PICK_ROUTES.map(([from, to]) => {
                const chosen = origin === from && destination === to;
                return (
                  <button
                    key={`${from}-${to}`}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => { setOrigin(from); setDestination(to); }}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${chosen ? "border-navy bg-navy text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy"}`}
                  >
                    {from} → {to}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr_1fr] sm:items-end">
          <div>
            <label className={labelClass} htmlFor="route-origin">From</label>
            <select id="route-origin" className={inputClass} disabled={live} value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="">Choose a town</option>
              <PlaceOptions taken={destination} />
            </select>
          </div>
          <button
            type="button"
            onClick={() => { setOrigin(destination); setDestination(origin); }}
            disabled={live || (!origin && !destination)}
            aria-label="Swap the towns"
            title="Swap the towns"
            className="hidden h-11 w-11 items-center justify-center rounded-lg border border-slate-300 text-lg text-navy hover:border-navy disabled:opacity-40 sm:flex"
          >
            ⇄
          </button>
          <div>
            <label className={labelClass} htmlFor="route-destination">To</label>
            <select id="route-destination" className={inputClass} disabled={live} value={destination} onChange={(e) => setDestination(e.target.value)}>
              <option value="">Choose a town</option>
              <PlaceOptions taken={origin} />
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="route-fare">Full fare per seat (MWK)</label>
            <input id="route-fare" className={inputClass} inputMode="numeric" value={fare} onChange={(e) => setFare(e.target.value)} placeholder="45000" />
          </div>
        </div>
      </Card>

      <Card title="Where do you stop?">
        <p className="-mt-2 mb-4 text-sm text-slate-600">People can get on or off at each town. Set one price for each: from {origin || "the start"} to that town.</p>

        {suggested.length > 0 && !full && (
          <div className="mb-4">
            <p className="mb-2 text-sm font-semibold text-slate-700">Towns on this road</p>
            <div className="flex flex-wrap gap-2">
              {suggested.map((place) => (
                <button key={place} type="button" onClick={() => addTown(place)} className="min-h-10 rounded-lg border border-dashed border-orange bg-orange-soft px-3 text-sm font-semibold text-orange-text transition hover:bg-orange/15">
                  + {place}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {readyToPrice ? "We suggest a time and price from the distance. Check each one." : "Enter the full fare and the journey time first, and we'll suggest a time and price for each town."}
            </p>
          </div>
        )}

        <ol>
          {stops.map((stop, index) => {
            const offRoad = !road.includes(stop.place);
            return (
              <li key={stop.key} className="relative pb-5 pl-8">
                <span className="absolute left-[7px] top-4 h-full w-1 bg-orange" aria-hidden="true" />
                <span className={`absolute left-0 top-2.5 h-[18px] w-[18px] rounded-full border-[3.5px] bg-white ${index === 0 ? "border-navy" : stop.pickupOnly ? "border-slate-400" : "border-orange"}`} aria-hidden="true" />
                {index === 0 ? (
                  <div>
                    <p className="pt-2 text-base font-semibold leading-tight text-slate-900">{origin || "Start"}</p>
                    <label className="mt-2 block text-xs text-slate-600">
                      Exact place the bus leaves from
                      <input className={`${inputClass} mt-1`} value={firstStopLabel} onChange={(e) => updateStop(stop.key, { label: e.target.value })} placeholder="e.g. Karonga bus depot" maxLength={80} />
                    </label>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 pt-1 text-base font-semibold leading-tight text-slate-900">
                        {stop.pickupOnly ? stop.label || "Pick-up spot" : stop.place || "Choose a town"}
                        {stop.pickupOnly && <span className="ml-2 text-xs font-medium text-slate-500">Pick-up only</span>}
                      </p>
                      <span className="flex flex-none gap-1">
                        {offRoad && (
                          <>
                            <button type="button" onClick={() => moveStop(index, -1)} disabled={index === 1} className="h-10 w-10 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move stop ${index + 1} up`}>↑</button>
                            <button type="button" onClick={() => moveStop(index, 1)} disabled={index === stops.length - 1} className="h-10 w-10 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move stop ${index + 1} down`}>↓</button>
                          </>
                        )}
                        <button type="button" onClick={() => removeStop(stop.key)} className="h-10 w-10 rounded-lg text-xl leading-none text-red-700 hover:bg-red-50" aria-label={`Remove ${stopLabel(stop, index) || `stop ${index + 1}`}`}>×</button>
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-end gap-x-4 gap-y-2">
                      <fieldset>
                        <legend className="mb-1 text-xs text-slate-600">After leaving</legend>
                        <span className="flex items-center gap-1 text-sm text-slate-500">
                          <input aria-label="Hours" className={timeInput} inputMode="numeric" value={stop.hours} onChange={(e) => updateStop(stop.key, { hours: e.target.value })} placeholder="0" /> h
                          <input aria-label="Minutes" className={timeInput} inputMode="numeric" value={stop.minutes} onChange={(e) => updateStop(stop.key, { minutes: e.target.value })} placeholder="40" /> min
                        </span>
                      </fieldset>
                      {!stop.pickupOnly && (
                        <label className="text-xs text-slate-600">
                          Price (MWK)
                          <span className="mt-1 block">
                            <input aria-label={`Price from ${origin || "the start"} to ${stop.place || "this stop"} in MWK`} className={`${inputClass.replace("w-full", "w-24")} font-semibold`} inputMode="numeric" value={stop.price} onChange={(e) => updateStop(stop.key, { price: e.target.value })} placeholder="15000" />
                          </span>
                        </label>
                      )}
                      <label className="min-w-[180px] flex-1 text-xs text-slate-600">
                        {stop.pickupOnly ? "Place" : "Exact place (optional)"}
                        <input className={`${inputClass} mt-1`} value={stop.label} onChange={(e) => updateStop(stop.key, { label: e.target.value })} placeholder={stop.pickupOnly ? "e.g. Luwinga market" : stop.place ? `e.g. ${stop.place} filling station` : ""} maxLength={80} />
                      </label>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
          <li className="relative pl-8">
            <span className="absolute left-0 top-1 h-[18px] w-[18px] rounded-full border-[3.5px] border-navy bg-white" aria-hidden="true" />
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
              <p className="text-base font-semibold leading-tight text-slate-900">{destination || "End"}</p>
              {fullFare > 0 && <p className="text-base font-bold text-slate-900">{formatMwk(fullFare)}</p>}
            </div>
            <fieldset className="mt-1.5">
              <legend className="mb-1 text-xs text-slate-600">Whole journey takes</legend>
              <span className="flex items-center gap-1 text-sm text-slate-500">
                <input aria-label="Journey hours" className={timeInput} inputMode="numeric" value={arrivalHours} onChange={(e) => setArrivalHours(e.target.value)} placeholder="4" /> h
                <input aria-label="Journey minutes" className={timeInput} inputMode="numeric" value={arrivalMins} onChange={(e) => setArrivalMins(e.target.value)} placeholder="30" /> min
              </span>
            </fieldset>
          </li>
        </ol>

        {!full && origin && destination && (
          <div className="mt-5 grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-2 sm:items-end">
            <label className="text-xs text-slate-600">
              Another town
              <select className={`${inputClass} mt-1`} value="" onChange={(e) => addTown(e.target.value)}>
                <option value="">Choose a town</option>
                <PlaceOptions taken={destination} />
              </select>
            </label>
            <button type="button" onClick={() => setStops((all) => [...all, newStop({ pickupOnly: true })])} className={buttonSecondary}>
              Add a pick-up only spot
            </button>
          </div>
        )}
      </Card>

      {trips.length > 1 && (
        <Card title={`You sell ${trips.length} trips`}>
          <p className="-mt-2 mb-3 text-sm text-slate-600">We work out each price from your stops.</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {(showTrips ? trips : trips.slice(0, 6)).map((trip) => (
              <li key={`${trip.from}-${trip.to}`} className="flex justify-between gap-3 py-2.5">
                <span className="text-slate-700">{trip.from} to {trip.to}</span>
                <span className="whitespace-nowrap font-bold text-slate-900">{formatMwk(trip.fare)}</span>
              </li>
            ))}
          </ul>
          {trips.length > 6 && (
            <button type="button" onClick={() => setShowTrips(!showTrips)} className="mt-2 min-h-10 text-sm font-semibold text-navy underline underline-offset-2">
              {showTrips ? "Show fewer" : `Show all ${trips.length}`}
            </button>
          )}
        </Card>
      )}

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save(true)} disabled={saving !== null} className={buttonPrimary}>
          {saving === "submit" ? "Sending…" : "Send for review"}
        </button>
        {!live && (
          <button type="button" onClick={() => void save(false)} disabled={saving !== null} className={buttonSecondary}>
            {saving === "draft" ? "Saving…" : "Save draft"}
          </button>
        )}
        <button type="button" onClick={onCancel} disabled={saving !== null} className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-slate-600 hover:text-navy">
          Cancel
        </button>
      </div>
    </div>
  );
}
