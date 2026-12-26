"use client";

import { useMemo, useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatMwk } from "@/lib/currency";
import { placesAlong, sharesAlong } from "@/lib/malawiPlaces";
import { routePoints, segmentBetween } from "@/lib/routeSegments";
import { formatDuration, MAX_STOPS, type StopInput } from "@/lib/routeStops";
import { BUS_ROUTE_TOWNS_BY_DISTRICT, canonicalBusTown, QUICK_PICK_ROUTES } from "@/lib/tripSearchData";
import type { OperatorRoute } from "./types";
import { ArrowDown, ArrowUp, ArrowUpDown, Plus, X } from "lucide-react";
import { fieldInput, fieldLabel, primaryButton, secondaryButton } from "@/app/components/booking/styles";
import { count, Panel, Say, smallPlain, textLink } from "./look";

const timeInput = fieldInput.replace("w-full", "w-14").replace("px-3.5", "px-1 text-center");
const iconButton = "grid h-11 w-11 flex-none place-items-center rounded-full transition hover:bg-[#eef3fa] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 disabled:opacity-30";

/** Hours and minutes, side by side. */
function TimeTaken({ hours, minutes, onHours, onMinutes, label }: { hours: string; minutes: string; onHours: (value: string) => void; onMinutes: (value: string) => void; label: string }) {
  return (
    <fieldset>
      <legend className={fieldLabel}>{label}</legend>
      <span className="flex items-center gap-1.5 text-[15px] text-slate-text">
        <input aria-label="Hours" className={timeInput} inputMode="numeric" value={hours} onChange={(event) => onHours(event.target.value)} placeholder="0" /> h
        <input aria-label="Minutes" className={timeInput} inputMode="numeric" value={minutes} onChange={(event) => onMinutes(event.target.value)} placeholder="40" /> min
      </span>
    </fieldset>
  );
}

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
    if (unpriced) return setError(`Enter the price from ${origin || "the start"} to ${unpriced.label || unpriced.place || "each stop"}, or remove it.`);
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
        setError(result.error || "We could not save the route");
        return;
      }
      const message = live
        ? "Sent to us. Your old stops and prices keep selling until we approve the new ones."
        : submit ? `${origin} to ${destination} is on its way to us. We email you when we have checked it.` : "Saved. Send it to us when you are ready.";
      onDone(message, route ? undefined : { origin, destination, fare: body.fare });
    } catch {
      setError("We could not reach the server. Check your connection.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-6">
      <div className="grid min-w-0 content-start gap-4 lg:gap-6">
        {route?.reviewStatus === "changes_requested" && route.reviewNote && <Say tone="wait">Please change this: {route.reviewNote}</Say>}

        <Panel title="Where the bus goes">
          {!route && !prefill && (
            <>
              <p className="mt-1.5 text-[15px] text-slate-text">Tap a main road, or choose any two towns.</p>
              <div className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
                {QUICK_PICK_ROUTES.map(([from, to]) => {
                  const chosen = origin === from && destination === to;
                  return (
                    <button key={`${from}-${to}`} type="button" aria-pressed={chosen} onClick={() => { setOrigin(from); setDestination(to); }} className={`min-h-11 flex-none whitespace-nowrap rounded-full border-[1.5px] px-4 text-[15px] font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40 ${chosen ? "border-navy bg-navy text-white" : "border-[#b9c5d8] bg-white text-navy hover:border-navy"}`}>
                      {from} to {to}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <label className="max-sm:col-span-1">
              <span className={fieldLabel}>From</span>
              <select className={fieldInput} disabled={live} value={origin} onChange={(event) => setOrigin(event.target.value)}>
                <option value="">Choose a town</option>
                <PlaceOptions taken={destination} />
              </select>
            </label>
            <button type="button" onClick={() => { setOrigin(destination); setDestination(origin); }} disabled={live || (!origin && !destination)} aria-label="Swap the two towns" className={`${iconButton} mb-[3px] border-[1.5px] border-[#b9c5d8] text-navy`}>
              <ArrowUpDown size={19} aria-hidden="true" className="sm:rotate-90" />
            </button>
            <label className="max-sm:col-span-2">
              <span className={fieldLabel}>To</span>
              <select className={fieldInput} disabled={live} value={destination} onChange={(event) => setDestination(event.target.value)}>
                <option value="">Choose a town</option>
                <PlaceOptions taken={origin} />
              </select>
            </label>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label>
              <span className={fieldLabel}>One seat, the whole way (MWK)</span>
              <input className={`${fieldInput} text-lg font-bold placeholder:font-normal`} inputMode="numeric" value={fare} onChange={(event) => setFare(event.target.value)} placeholder="45000" />
            </label>
            <TimeTaken label="How long it takes" hours={arrivalHours} minutes={arrivalMins} onHours={setArrivalHours} onMinutes={setArrivalMins} />
          </div>
          {live && <p className="mt-3 text-sm leading-relaxed text-slate-text">This route is on sale, so its towns stay the same. To go somewhere else, add a new route.</p>}
        </Panel>

        <Panel title="Where it stops" note={`People can get on or off at each stop. Give one price for each: from ${origin || "the start"} to that stop.`}>
          {suggested.length > 0 && !full && (
            <div className="mt-4 rounded-2xl bg-[#eef3fa] p-4">
              <p className="text-[15px] font-bold">Towns on this road</p>
              <p className="mt-0.5 text-sm leading-relaxed text-[#43566a]">{readyToPrice ? "Tap to add. We fill in a time and price from the distance. Check each one." : "First enter the price and how long it takes. Then we fill in a time and price for each town."}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {suggested.map((place) => (
                  <button key={place} type="button" onClick={() => addTown(place)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3.5 text-[15px] font-bold text-navy shadow-[0_1px_4px_rgba(11,25,49,0.14)] transition hover:text-orange-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-orange/40">
                    <Plus size={17} strokeWidth={2.6} aria-hidden="true" className="text-orange-text" />{place}
                  </button>
                ))}
              </div>
            </div>
          )}

          <ol className="mt-5">
            {stops.map((stop, index) => {
              const offRoad = !road.includes(stop.place);
              const name = stopLabel(stop, index) || `stop ${index + 1}`;
              return (
                <li key={stop.key} className="relative pb-6 pl-9">
                  <span aria-hidden="true" className="absolute left-[9px] top-3 h-full w-1 bg-orange" />
                  <span aria-hidden="true" className={`absolute left-0 top-0.5 h-[22px] w-[22px] rounded-full border-4 bg-white ${index === 0 ? "border-navy" : stop.pickupOnly ? "border-[#8da2c2]" : "border-orange"}`} />
                  {index === 0 ? (
                    <>
                      <p className="text-lg font-extrabold leading-tight">{origin || "Start"}</p>
                      <label className="mt-3 block">
                        <span className={fieldLabel}>The exact place it leaves from</span>
                        <input className={fieldInput} value={firstStopLabel} onChange={(event) => updateStop(stop.key, { label: event.target.value })} placeholder="Karonga bus depot" maxLength={80} />
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-lg font-extrabold leading-tight [overflow-wrap:anywhere]">
                          {stop.pickupOnly ? stop.label || "Pick-up place" : stop.place || "Choose a town"}
                          {stop.pickupOnly && <span className="block text-sm font-normal text-slate-text">People only get on here</span>}
                        </p>
                        <span className="-mr-2 -mt-2.5 flex flex-none">
                          {offRoad && (
                            <>
                              <button type="button" onClick={() => moveStop(index, -1)} disabled={index === 1} className={`${iconButton} text-navy`} aria-label={`Move ${name} up`}><ArrowUp size={19} aria-hidden="true" /></button>
                              <button type="button" onClick={() => moveStop(index, 1)} disabled={index === stops.length - 1} className={`${iconButton} text-navy`} aria-label={`Move ${name} down`}><ArrowDown size={19} aria-hidden="true" /></button>
                            </>
                          )}
                          <button type="button" onClick={() => removeStop(stop.key)} className={`${iconButton} text-red-700`} aria-label={`Remove ${name}`}><X size={21} aria-hidden="true" /></button>
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-end gap-x-4 gap-y-3">
                        <TimeTaken label="After leaving" hours={stop.hours} minutes={stop.minutes} onHours={(hours) => updateStop(stop.key, { hours })} onMinutes={(minutes) => updateStop(stop.key, { minutes })} />
                        {!stop.pickupOnly && (
                          <label className="w-[104px]">
                            <span className={fieldLabel}>Price</span>
                            <input aria-label={`Price from ${origin || "the start"} to ${stop.place || "this stop"} in MWK`} className={`${fieldInput} !px-3 font-bold placeholder:font-normal`} inputMode="numeric" value={stop.price} onChange={(event) => updateStop(stop.key, { price: event.target.value })} placeholder="15000" />
                          </label>
                        )}
                        <label className="min-w-[200px] flex-1">
                          <span className={fieldLabel}>{stop.pickupOnly ? "Place" : "Exact place (optional)"}</span>
                          <input className={fieldInput} value={stop.label} onChange={(event) => updateStop(stop.key, { label: event.target.value })} placeholder={stop.pickupOnly ? "Luwinga market" : stop.place ? `${stop.place} filling station` : ""} maxLength={80} />
                        </label>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
            <li className="relative pl-9">
              <span aria-hidden="true" className="absolute left-0 top-0.5 h-[22px] w-[22px] rounded-full border-4 border-navy bg-white" />
              <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="text-lg font-extrabold leading-tight">{destination || "End"}</span>
                <span className="text-base font-extrabold">{fullFare > 0 ? formatMwk(fullFare) : ""}</span>
              </p>
              {totalMinutes > 0 && <p className="text-[15px] text-slate-text">After {formatDuration(totalMinutes)}</p>}
            </li>
          </ol>

          {!full && origin && destination && (
            <div className="mt-6 grid gap-3 border-t border-[#e6ebf3] pt-5 sm:grid-cols-2 sm:items-end">
              <label>
                <span className={fieldLabel}>Another town</span>
                <select className={fieldInput} value="" onChange={(event) => addTown(event.target.value)}>
                  <option value="">Choose a town</option>
                  <PlaceOptions taken={destination} />
                </select>
              </label>
              <button type="button" onClick={() => setStops((all) => [...all, newStop({ pickupOnly: true })])} className={`${smallPlain} min-h-[50px]`}>Add a pick-up place</button>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid min-w-0 content-start gap-4 lg:sticky lg:top-6 lg:h-fit">
        <Panel title={trips.length > 1 ? `You will sell ${count(trips.length, "trip")}` : "What travellers will pay"}>
          {trips.length === 0 ? (
            <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">Choose the towns and the price, and you see every trip here.</p>
          ) : (
            <>
              <p className="mt-1.5 text-[15px] leading-relaxed text-slate-text">We work out each price from your stops. The booking fee is on top.</p>
              <ul className="mt-2 divide-y divide-[#e6ebf3] text-[15px]">
                {(showTrips ? trips : trips.slice(0, 6)).map((trip) => (
                  <li key={`${trip.from}-${trip.to}`} className="flex items-baseline justify-between gap-3 py-2.5">
                    <span className="text-[#27394d]">{trip.from} to {trip.to}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">{formatMwk(trip.fare)}</span>
                  </li>
                ))}
              </ul>
              {trips.length > 6 && <button type="button" onClick={() => setShowTrips(!showTrips)} className={textLink}>{showTrips ? "Show fewer" : `Show all ${trips.length}`}</button>}
            </>
          )}
        </Panel>
        <Panel>
          {error && <div className="mb-4"><Say tone="bad">{error}</Say></div>}
          <div className="grid gap-2.5">
            <button type="button" onClick={() => void save(true)} disabled={saving !== null} className={primaryButton}>{saving === "submit" ? "Sending" : "Send to us to check"}</button>
            {!live && <button type="button" onClick={() => void save(false)} disabled={saving !== null} className={secondaryButton}>{saving === "draft" ? "Saving" : "Save, and send later"}</button>}
            <button type="button" onClick={onCancel} disabled={saving !== null} className="min-h-11 text-[15px] font-bold text-slate-text hover:text-navy">Leave without saving</button>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-text">{live ? "Your old stops and prices keep selling until we approve the new ones." : "We check every new route before it goes on sale."}</p>
        </Panel>
      </div>
    </div>
  );
}
