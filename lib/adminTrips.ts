// Trips for the admin portal, with no database. Tested in adminTrips.test.ts.
//
// A trip is one bus on one day (a route_departures row). Bookings made before
// buses had their own page, or typed by hand, have no bus. Those are put
// together by company, road and day, and never with another company's people.

import { seatIsPaid } from "./adminBooking.ts";
import type { BookingRecord } from "./bookingTypes.ts";
import { countReservedSeats, type SeatBooking } from "./seatAvailability.ts";

export type AdminTrip = {
  /** The bus's own id, or a loose key for people without a bus. */
  key: string;
  bus: boolean;
  from: string;
  to: string;
  travelDate: string;
  time: string | null;
  company: { id: string | null; name: string; test: boolean };
  busName: string | null;
  status: "on_sale" | "stopped" | "cancelled" | "boarding" | "on_road" | "arrived" | "done";
  /** Null when there is no bus, so nobody knows how many fit. */
  capacity: number | null;
  /** Seats booked with us that still count, and how many of those are paid. */
  booked: number;
  paid: number;
  officeSold: number;
  officeKept: number;
  bookings: number;
};

const gone = (status: unknown) => status === "Cancelled" || status === "Expired";

/** Where the bus is, from what its company marked. Never guessed. */
export function tripStatus(departureStatus: string | null, bookings: { status?: string | null }[]): AdminTrip["status"] {
  if (departureStatus === "cancelled") return "cancelled";
  if (departureStatus === "completed") return "done";
  const live = bookings.filter((booking) => !gone(booking.status)).map((booking) => booking.status);
  if (live.length) {
    if (live.every((status) => status === "Completed")) return "done";
    if (live.every((status) => status === "Arrived" || status === "Completed")) return "arrived";
    if (live.every((status) => status === "Departed" || status === "Arrived" || status === "Completed")) return "on_road";
    if (live.some((status) => status === "Boarding" || status === "Departed")) return "boarding";
  }
  return departureStatus === "closed" ? "stopped" : "on_sale";
}

type Row = SeatBooking & { status?: string | null; fareStatus?: string | null };
export function seatNumbersFor(bookings: Row[], now = new Date()): { booked: number; paid: number; bookings: number } {
  return {
    booked: countReservedSeats(bookings, now),
    paid: countReservedSeats(bookings.filter((booking) => seatIsPaid(booking as BookingRecord)), now),
    bookings: bookings.filter((booking) => !gone(booking.status)).length,
  };
}

const LOOSE = "loose~";
export const looseKey = (tripId: string, companyId: string | null) => `${LOOSE}${tripId}~${companyId ?? "none"}`;
export function readTripKey(key: string): { departureId: string } | { tripId: string; companyId: string | null } | null {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return { departureId: key };
  const loose = key.startsWith(LOOSE) ? key.slice(LOOSE.length).match(/^([A-Za-z0-9-]{1,160})~(none|[0-9a-f-]{36})$/i) : null;
  return loose ? { tripId: loose[1], companyId: loose[2] === "none" ? null : loose[2] } : null;
}

export const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Why a booking could not move, in words for the team. */
export function moveProblem(reason: string | null | undefined): string {
  if (reason === "insufficient_seats") return "There are not enough free seats on that bus.";
  if (reason === "trip_unavailable") return "That bus is cancelled or already gone.";
  if (reason === "not_movable") return "Only people who still have to travel can move to another bus.";
  if (reason === "other_route") return "That bus takes another road. Cancel this booking and make a new one.";
  if (reason === "same_trip") return "They are on that bus already.";
  if (reason === "not_found") return "We could not find this booking.";
  return "We could not move this booking. Try again.";
}
