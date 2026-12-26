import { canonicalBusTown } from "@/lib/tripSearchData";
// Operator routes: boarding stops, stop times and weekly timetables.
// Pure (no database, no network) so the rules are unit-tested directly —
// see routeStops.test.ts.

export const MAX_STOPS = 20;
export const MAX_TIMETABLE_WEEKS = 26;
export const MAX_TRIPS_PER_BATCH = 200;
export const MAX_ROUTE_MINUTES = 2880;

export type StopInput = {
  label: string;
  minutesAfterStart: number;
  /** The place travellers search, when the stop is in one. */
  place: string | null;
  /** MWK per seat from the start of the route; null = the bus only picks people up here. */
  fareFromStart: number | null;
};

export type ParsedRoute = {
  origin: string;
  destination: string;
  fare: number;
  arrivalMinutes: number;
  stops: StopInput[];
};

function cleanPlace(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function wholeMinutes(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(n) ? n : null;
}

/**
 * Validates an operator's route: towns, a fare per seat in MWK, ordered stops
 * (the first is where the trip starts, at minute 0), the price from the start
 * to each stop where people can get off, and the arrival time.
 * Returns the first problem in plain words, or the cleaned route.
 */
export function parseOperatorRoute(body: Record<string, unknown>): { ok: true; route: ParsedRoute } | { ok: false; error: string } {
  // Both ends come from the list travellers search, so the route can be found.
  const origin = canonicalBusTown(body.origin);
  const destination = canonicalBusTown(body.destination);
  if (!origin) return { ok: false, error: "Choose the town the route starts from" };
  if (!destination) return { ok: false, error: "Choose the town the route goes to" };
  if (origin === destination) return { ok: false, error: "The route must go to a different town" };

  const fare = wholeMinutes(body.fare);
  if (fare === null || fare < 100 || fare > 5_000_000) return { ok: false, error: "Enter the fare per seat in MWK" };

  const rawStops = Array.isArray(body.stops) ? body.stops : [];
  if (rawStops.length === 0) return { ok: false, error: "Add at least the stop where the trip starts" };
  if (rawStops.length > MAX_STOPS) return { ok: false, error: `A route can have at most ${MAX_STOPS} stops` };

  const stops: StopInput[] = [];
  const seen = new Set<string>();
  let lastPriced = { label: origin, fare: 0 };
  for (let i = 0; i < rawStops.length; i += 1) {
    const raw = (rawStops[i] ?? {}) as Record<string, unknown>;
    const label = cleanPlace(raw.label) || cleanPlace(raw.place);
    const minutes = i === 0 ? 0 : wholeMinutes(raw.minutesAfterStart);
    if (label.length < 2 || label.length > 80) return { ok: false, error: `Give stop ${i + 1} a name` };
    if (seen.has(label.toLowerCase())) return { ok: false, error: `"${label}" is listed twice` };
    seen.add(label.toLowerCase());
    if (minutes === null || minutes < 0 || minutes > MAX_ROUTE_MINUTES) return { ok: false, error: `Enter how long after the start the bus reaches ${label}` };
    if (i > 0 && minutes <= stops[i - 1].minutesAfterStart) {
      return { ok: false, error: `${label} must come later than ${stops[i - 1].label}` };
    }

    const noPrice = i === 0 || raw.fareFromStart === null || raw.fareFromStart === undefined || raw.fareFromStart === "";
    const place: string | null = i === 0 ? origin : canonicalBusTown(raw.place) ?? (noPrice ? null : canonicalBusTown(label));
    if (noPrice) {
      stops.push({ label, minutesAfterStart: minutes, place, fareFromStart: null });
      continue;
    }
    if (!place) return { ok: false, error: `Choose the town ${label} is in, so travellers can find it` };
    if (place === origin || place === destination || stops.some((stop) => stop.fareFromStart !== null && stop.place === place)) {
      return { ok: false, error: `${place} already has a price on this route` };
    }
    const stopFare = wholeMinutes(raw.fareFromStart);
    if (stopFare === null || stopFare < 100) return { ok: false, error: `Enter the price from ${origin} to ${label} in MWK` };
    if (stopFare <= lastPriced.fare) return { ok: false, error: `The price to ${label} must be more than the price to ${lastPriced.label}` };
    if (stopFare >= fare) return { ok: false, error: `The price to ${label} must be less than the full fare to ${destination}` };
    lastPriced = { label, fare: stopFare };
    stops.push({ label, minutesAfterStart: minutes, place, fareFromStart: stopFare });
  }

  const arrivalMinutes = wholeMinutes(body.arrivalMinutes);
  const lastStop = stops[stops.length - 1].minutesAfterStart;
  if (arrivalMinutes === null || arrivalMinutes <= lastStop || arrivalMinutes > MAX_ROUTE_MINUTES) {
    return { ok: false, error: `Enter when the bus arrives in ${destination}, after the last stop` };
  }

  return { ok: true, route: { origin, destination, fare, arrivalMinutes, stops } };
}

/** "05:00" + 40 -> "05:40"; wraps past midnight ("23:30" + 60 -> "00:30"). */
export function addMinutesToTime(time: string, minutes: number): string {
  const match = String(time).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const total = (Number(match[1]) * 60 + Number(match[2]) + minutes) % 1440;
  const safe = (total + 1440) % 1440;
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

/** How many days after leaving a stop is reached: "20:00" + 300 -> 1. */
export function dayOffset(time: string, minutes: number): number {
  const match = String(time).match(/^(\d{1,2}):(\d{2})/);
  return match ? Math.floor((Number(match[1]) * 60 + Number(match[2]) + minutes) / 1440) : 0;
}

/** 40 -> "40 min", 90 -> "1 h 30 min", 120 -> "2 h". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "start";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/**
 * Every date a weekly timetable covers, oldest first: `days` are weekdays
 * with 0 = Monday … 6 = Sunday, starting from `startDate` (YYYY-MM-DD) for
 * `weeks` weeks. Dates before `today` are dropped.
 */
export function expandWeeklyDates(startDate: string, days: number[], weeks: number, today: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return [];
  const wanted = new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (!wanted.size || !Number.isInteger(weeks) || weeks < 1) return [];
  const start = Date.parse(`${startDate}T00:00:00Z`);
  if (Number.isNaN(start)) return [];
  const out: string[] = [];
  for (let offset = 0; offset < weeks * 7; offset += 1) {
    const date = new Date(start + offset * 86_400_000);
    const weekday = (date.getUTCDay() + 6) % 7; // Monday = 0
    if (!wanted.has(weekday)) continue;
    const iso = date.toISOString().slice(0, 10);
    if (iso >= today) out.push(iso);
  }
  return out;
}

export type ReviewStatus = "draft" | "submitted" | "approved" | "changes_requested";

/**
 * Whether an operator may still change a route's towns, stops and fare
 * directly. A route on sale can only have its fare changed (through a
 * review). An approved route that is not on sale, such as one set up before
 * operators managed their own routes, can be edited and sent back for review.
 */
export function operatorCanEditRoute(reviewStatus: string, live = false): boolean {
  if (reviewStatus === "draft" || reviewStatus === "changes_requested" || reviewStatus === "submitted") return true;
  return reviewStatus === "approved" && !live;
}
