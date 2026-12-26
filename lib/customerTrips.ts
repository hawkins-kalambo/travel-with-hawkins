import type { BookingRecord } from "@/lib/bookingTypes";

// How a customer's own bookings are sorted and described on My trips. Pure
// functions only, so the rules can be tested.

export type CustomerTrip = BookingRecord & {
  departureTime?: string | null;
  seatNumbers?: string[];
  operatorName?: string | null;
};

const day = (trip: CustomerTrip) => (trip.travelDate ?? "").slice(0, 10);
const status = (trip: CustomerTrip) => (trip.status ?? "").toLowerCase();
const isOff = (trip: CustomerTrip) => ["cancelled", "expired"].includes(status(trip));

export const tripIsConfirmed = (trip: CustomerTrip) => trip.bookingFeeStatus === "paid" || trip.paymentMode === "full_upfront";
export const fareIsPaid = (trip: CustomerTrip) => trip.fareStatus === "paid" || trip.fareStatus === "cash_collected";

/** A trip stays upcoming through the whole day of travel. */
export function isUpcoming(trip: CustomerTrip, today: string): boolean {
  return !isOff(trip) && !["completed", "arrived"].includes(status(trip)) && day(trip) >= today;
}

/** Upcoming trips soonest first; everything else newest first. */
export function sortTrips(trips: CustomerTrip[], today: string): { upcoming: CustomerTrip[]; earlier: CustomerTrip[] } {
  const key = (trip: CustomerTrip) => `${day(trip)} ${trip.departureTime ?? "99"}`;
  return {
    upcoming: trips.filter((t) => isUpcoming(t, today)).sort((a, b) => key(a).localeCompare(key(b))),
    earlier: trips.filter((t) => !isUpcoming(t, today)).sort((a, b) => key(b).localeCompare(key(a))),
  };
}

export type TripTone = "good" | "wait" | "bad" | "plain";
export function tripState(trip: CustomerTrip, today: string): { label: string; tone: TripTone } {
  if (status(trip) === "cancelled") return { label: "Cancelled", tone: "bad" };
  if (status(trip) === "expired") return { label: "Not paid in time", tone: "bad" };
  if (["boarding", "departed"].includes(status(trip))) return { label: status(trip) === "boarding" ? "Boarding now" : "On the road", tone: "good" };
  if (!isUpcoming(trip, today)) return tripIsConfirmed(trip) ? { label: "Travelled", tone: "plain" } : { label: "Not paid", tone: "plain" };
  if (trip.bookingFeeStatus === "processing") return { label: "Checking payment", tone: "wait" };
  return tripIsConfirmed(trip) ? { label: "Confirmed", tone: "good" } : { label: "Not paid yet", tone: "wait" };
}

export function tripPlaces(trip: CustomerTrip): { from: string; to: string } {
  const [first = "", second = ""] = (trip.destination ?? "").split(/\s+(?:-|–|→|to)\s+/);
  return { from: trip.journeyOrigin || (second ? first : ""), to: trip.journeyDestination || second || first };
}

export function daysAway(trip: CustomerTrip, today: string): number {
  return Math.round((Date.parse(`${day(trip)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}
export function whenText(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}
export function tripDate(value: string | null | undefined, long = false): string {
  if (!value) return "";
  return new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: long ? "long" : "short", day: "numeric", month: long ? "long" : "short", year: "numeric", timeZone: "UTC" });
}
export const money = (value: number | undefined) => (typeof value === "number" ? `MWK ${value.toLocaleString("en-US")}` : "");
