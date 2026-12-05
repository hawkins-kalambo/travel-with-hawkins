// Bus choice part 2 (D9/D10): rules for operators scheduling their buses.
// Pure, so they can be unit-tested without a database.
import { malawiToday } from "@/lib/documentExpiry";

export const MAX_DAYS_AHEAD = 180;

// "07:30" -> "07:30:00"; anything else -> null. A departure time is
// required for operator-scheduled buses (it's how travellers tell buses
// apart, and the slot index is route + date + time).
export function parseDepartureTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return match ? `${match[1]}:${match[2]}:00` : null;
}

export function validateTravelDate(value: unknown, now: Date = new Date()): { ok: true; date: string } | { ok: false; error: string } {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return { ok: false, error: "travelDate must be YYYY-MM-DD" };
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (parsed.getUTCFullYear() !== y || parsed.getUTCMonth() !== m - 1 || parsed.getUTCDate() !== d) {
    return { ok: false, error: "travelDate is not a real date" };
  }
  const today = malawiToday(now);
  if (value < today) return { ok: false, error: "You can't schedule a trip in the past" };
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + MAX_DAYS_AHEAD * 86_400_000).toISOString().slice(0, 10);
  if (value > limit) return { ok: false, error: `You can schedule at most ${MAX_DAYS_AHEAD} days ahead` };
  return { ok: true, date: value };
}

export type DepartureAction = "stop" | "reopen" | "cancel";

// What an operator may do to one of their own departures (D10):
//   stop   — published -> closed: no new bookings, existing ones stay;
//   reopen — closed -> published;
//   cancel — published/closed -> cancelled, only when nobody holds a seat
//            (passengers must be cancelled first, with their refunds, via
//            the manifest's "Cancel departure").
export function nextDepartureStatus(current: string, action: DepartureAction, heldSeats: number): { ok: true; status: string } | { ok: false; error: string } {
  if (action === "stop") {
    return current === "published" ? { ok: true, status: "closed" } : { ok: false, error: "Only an open trip can stop sales" };
  }
  if (action === "reopen") {
    return current === "closed" ? { ok: true, status: "published" } : { ok: false, error: "Only a trip with sales stopped can reopen" };
  }
  if (current !== "published" && current !== "closed") return { ok: false, error: "This trip can't be cancelled" };
  if (heldSeats > 0) {
    return { ok: false, error: "Passengers are still booked on this trip — cancel them first from the passenger manifest" };
  }
  return { ok: true, status: "cancelled" };
}

export function parseDepartureAction(value: unknown): DepartureAction | null {
  return value === "stop" || value === "reopen" || value === "cancel" ? value : null;
}

// Bus choice part 3: a trip whose date + time (Malawi time, UTC+2 all year)
// is already behind us can't be offered or booked.
export function isDepartureInPast(travelDate: string, departureTime: string | null, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) return true;
  const time = departureTime && /^\d{2}:\d{2}/.test(departureTime) ? departureTime.slice(0, 5) : "23:59";
  const departsAt = Date.parse(`${travelDate}T${time}:00+02:00`);
  return Number.isNaN(departsAt) || departsAt <= now.getTime();
}

// Bus choice part 3: can the traveller book the bus they picked? It must be
// a published trip on the same (already verified) route and date, with a
// set time that hasn't passed. Seats are checked by the booking RPC.
export function isChosenDepartureBookable(
  chosen: { route_id?: unknown; travel_date?: unknown; departure_time?: unknown; status?: unknown } | null,
  expected: { routeId: string; travelDate: string },
  now: Date = new Date()
): boolean {
  if (!chosen) return false;
  if (chosen.route_id !== expected.routeId || chosen.travel_date !== expected.travelDate) return false;
  if (chosen.status !== "published" || typeof chosen.departure_time !== "string" || !chosen.departure_time) return false;
  return !isDepartureInPast(String(chosen.travel_date), chosen.departure_time, now);
}
