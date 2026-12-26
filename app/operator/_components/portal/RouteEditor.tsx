"use client";

import { useState } from "react";
import { authFetch } from "@/lib/auth";
import { formatDuration, MAX_STOPS } from "@/lib/routeStops";
import { BUS_ROUTE_TOWNS_BY_DISTRICT, canonicalBusTown, QUICK_PICK_ROUTES } from "@/lib/tripSearchData";
import type { OperatorRoute } from "./types";
import { buttonPrimary, buttonSecondary, Card, inputClass, labelClass, Notice } from "./ui";

const smallInput = inputClass.replace("w-full", "w-16 text-center");

type StopDraft = { key: number; label: string; hours: string; minutes: string };

let nextKey = 1;
const blankStop = (label = ""): StopDraft => ({ key: nextKey++, label, hours: "", minutes: "" });

function splitMinutes(total: number | null | undefined): { hours: string; minutes: string } {
  if (!total) return { hours: "", minutes: "" };
  return { hours: String(Math.floor(total / 60)), minutes: String(total % 60) };
}

function toMinutes(hours: string, minutes: string): number {
  return (Number(hours) || 0) * 60 + (Number(minutes) || 0);
}

/**
 * Creates or edits a route: start and end town, the fare per seat, the stops
 * where the bus picks people up (with how long after leaving it reaches each)
 * and how long the whole journey takes. Operators save a draft or send it to
 * Travel with Hawkins for review.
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
  const [origin, setOrigin] = useState(canonicalBusTown(route?.origin ?? prefill?.origin) ?? "");
  const [destination, setDestination] = useState(canonicalBusTown(route?.destination ?? prefill?.destination) ?? "");
  const [fare, setFare] = useState(route ? String(route.fare) : prefill ? String(prefill.fare) : "");
  const [stops, setStops] = useState<StopDraft[]>(() =>
    route?.stops.length
      ? route.stops.map((s) => ({ key: nextKey++, label: s.label, ...splitMinutes(s.minutesAfterStart) }))
      : [blankStop()]
  );
  const arrival = splitMinutes(route?.arrivalMinutes);
  const [arrivalHours, setArrivalHours] = useState(arrival.hours);
  const [arrivalMins, setArrivalMins] = useState(arrival.minutes);
  const [saving, setSaving] = useState<"draft" | "submit" | null>(null);
  const [error, setError] = useState("");

  // The first stop is where the bus leaves from, so it follows the start town
  // until the operator renames it.
  const firstStopLabel = stops[0]?.label || origin;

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

  const save = async (submit: boolean) => {
    setError("");
    setSaving(submit ? "submit" : "draft");
    const body = {
      origin,
      destination,
      fare: Number(fare.replace(/[^0-9]/g, "")),
      stops: stops.map((s, i) => ({ label: i === 0 ? firstStopLabel : s.label, minutesAfterStart: i === 0 ? 0 : toMinutes(s.hours, s.minutes) })),
      arrivalMinutes: toMinutes(arrivalHours, arrivalMins),
      submit,
    };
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
      const message = submit ? `${origin} → ${destination} was sent for review. We'll email you when it's checked.` : "Draft saved.";
      onDone(message, route ? undefined : { origin, destination, fare: body.fare });
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSaving(null);
    }
  };

  const totalMinutes = toMinutes(arrivalHours, arrivalMins);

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
            <select id="route-origin" className={inputClass} value={origin} onChange={(e) => setOrigin(e.target.value)}>
              <option value="">Choose a town</option>
              <PlaceOptions taken={destination} />
            </select>
          </div>
          <button
            type="button"
            onClick={() => { setOrigin(destination); setDestination(origin); }}
            disabled={!origin && !destination}
            aria-label="Swap the towns"
            title="Swap the towns"
            className="hidden h-11 w-11 items-center justify-center rounded-lg border border-slate-300 text-lg text-navy hover:border-navy disabled:opacity-40 sm:flex"
          >
            ⇄
          </button>
          <div>
            <label className={labelClass} htmlFor="route-destination">To</label>
            <select id="route-destination" className={inputClass} value={destination} onChange={(e) => setDestination(e.target.value)}>
              <option value="">Choose a town</option>
              <PlaceOptions taken={origin} />
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="route-fare">Fare per seat (MWK)</label>
            <input id="route-fare" className={inputClass} inputMode="numeric" value={fare} onChange={(e) => setFare(e.target.value)} placeholder="45000" />
          </div>
        </div>
      </Card>

      <Card title="Boarding points">
        <p className="-mt-2 mb-4 text-sm text-slate-600">
          Where passengers can get on, in order. For each stop after the first, say how long after leaving the bus gets there. Travellers see the time at each stop when they book.
        </p>
        <ol className="space-y-3">
          {stops.map((stop, index) => (
            <li key={stop.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
              <div className="flex flex-wrap items-end gap-3">
                <span className="flex h-11 w-8 shrink-0 items-center justify-center text-sm font-bold text-slate-500" aria-hidden>
                  {index + 1}
                </span>
                <div className="min-w-[180px] flex-1">
                  <label className={labelClass} htmlFor={`stop-${stop.key}`}>{index === 0 ? "Leaves from" : "Stop"}</label>
                  <input
                    id={`stop-${stop.key}`}
                    className={inputClass}
                    value={index === 0 ? firstStopLabel : stop.label}
                    onChange={(e) => updateStop(stop.key, { label: e.target.value })}
                    placeholder={index === 0 ? "e.g. Karonga bus depot" : "e.g. Uliwa trading centre"}
                    maxLength={80}
                  />
                </div>
                {index === 0 ? (
                  <p className="pb-3 text-sm text-slate-500">At the departure time</p>
                ) : (
                  <fieldset className="flex items-end gap-2">
                    <legend className={labelClass}>After start</legend>
                    <input aria-label="Hours" className={`${smallInput}`} inputMode="numeric" value={stop.hours} onChange={(e) => updateStop(stop.key, { hours: e.target.value })} placeholder="0" />
                    <span className="pb-3 text-sm text-slate-500">h</span>
                    <input aria-label="Minutes" className={`${smallInput}`} inputMode="numeric" value={stop.minutes} onChange={(e) => updateStop(stop.key, { minutes: e.target.value })} placeholder="40" />
                    <span className="pb-3 text-sm text-slate-500">min</span>
                  </fieldset>
                )}
                {index > 0 && (
                  <div className="flex gap-1">
                    <button type="button" onClick={() => moveStop(index, -1)} disabled={index === 1} className="h-11 w-11 rounded-xl border border-slate-300 bg-white text-slate-600 disabled:opacity-40" aria-label={`Move stop ${index + 1} up`}>↑</button>
                    <button type="button" onClick={() => moveStop(index, 1)} disabled={index === stops.length - 1} className="h-11 w-11 rounded-xl border border-slate-300 bg-white text-slate-600 disabled:opacity-40" aria-label={`Move stop ${index + 1} down`}>↓</button>
                    <button type="button" onClick={() => removeStop(stop.key)} className="h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-red-700" aria-label={`Remove stop ${index + 1}`}>Remove</button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
        {stops.length < MAX_STOPS && (
          <button type="button" onClick={() => setStops((all) => [...all, blankStop()])} className={`${buttonSecondary} mt-3`}>
            Add a stop
          </button>
        )}

        <div className="mt-5 border-t border-slate-200 pt-5">
          <fieldset>
            <legend className={labelClass}>Arrives in {destination || "the last town"} after</legend>
            <div className="flex flex-wrap items-end gap-2">
              <input aria-label="Journey hours" className={`${smallInput}`} inputMode="numeric" value={arrivalHours} onChange={(e) => setArrivalHours(e.target.value)} placeholder="4" />
              <span className="pb-3 text-sm text-slate-500">h</span>
              <input aria-label="Journey minutes" className={`${smallInput}`} inputMode="numeric" value={arrivalMins} onChange={(e) => setArrivalMins(e.target.value)} placeholder="30" />
              <span className="pb-3 text-sm text-slate-500">min</span>
            </div>
          </fieldset>
          {totalMinutes > 0 && <p className="mt-2 text-sm text-slate-600">Whole journey: {formatDuration(totalMinutes)}</p>}
        </div>
      </Card>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => void save(true)} disabled={saving !== null} className={buttonPrimary}>
          {saving === "submit" ? "Sending…" : "Send for review"}
        </button>
        <button type="button" onClick={() => void save(false)} disabled={saving !== null} className={buttonSecondary}>
          {saving === "draft" ? "Saving…" : "Save draft"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving !== null} className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-slate-600 hover:text-navy">
          Cancel
        </button>
      </div>
    </div>
  );
}
