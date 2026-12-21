// The conductor's phone keeps each trip's passenger list and the taps not
// yet sent (no signal) in localStorage, so boarding keeps working offline.
// Everything here is best effort: a browser without storage just works online.

import type { BoardingAction, BoardingPassenger } from "@/lib/tickets";

export type SavedTrip = { departureId: string; label: string; travelDate: string; departureTime: string | null; savedAt: string; passengers: BoardingPassenger[] };

const TRIP_KEY = (id: string) => `twh-boarding-trip:${id}`;
const TRIPS_KEY = "twh-boarding-trips";
const PENDING_KEY = "twh-boarding-pending";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function saveTrip(trip: SavedTrip) {
  write(TRIP_KEY(trip.departureId), trip);
  const index = read<{ departureId: string; label: string; travelDate: string; departureTime: string | null }[]>(TRIPS_KEY, []).filter((t) => t.departureId !== trip.departureId);
  // Keep the last 6 trips; older lists are removed.
  const next = [{ departureId: trip.departureId, label: trip.label, travelDate: trip.travelDate, departureTime: trip.departureTime }, ...index].slice(0, 6);
  for (const old of index.slice(5)) {
    try {
      localStorage.removeItem(TRIP_KEY(old.departureId));
    } catch {}
  }
  write(TRIPS_KEY, next);
}

export const loadTrip = (departureId: string) => read<SavedTrip | null>(TRIP_KEY(departureId), null);
export const savedTrips = () => read<{ departureId: string; label: string; travelDate: string; departureTime: string | null }[]>(TRIPS_KEY, []);

export const loadPending = () => read<BoardingAction[]>(PENDING_KEY, []);
export const savePending = (actions: BoardingAction[]) => write(PENDING_KEY, actions);

export function newActionId(): string {
  try {
    return crypto.randomUUID().replace(/-/g, "");
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}
