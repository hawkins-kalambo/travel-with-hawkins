// Pure helpers for the bus search results (/trips) and checkout (/book)
// pages. Kept free of React, fetch and browser storage so they can be unit
// tested with node --test.

import { buildJourneyName, type JourneyDirection } from "@/lib/journeyDirection";

export type BusOption = {
  departureId: string;
  routeId: string;
  departureTime: string; // "HH:MM"
  fare: number;
  capacity: number;
  seatsLeft: number;
  available: boolean;
  operator: { name: string; logoUrl: string | null; rating?: { average: number; count: number } | null };
  vehicle: { name: string; features: string[]; photos: string[] } | null;
  /** Boarding stops with their times on this trip; empty on older routes (board at the starting town). */
  stops: { id: string; label: string; time: string }[];
  arrivalTime: string | null;
  /** The traveller's part of a town-to-town route; null on campus trips. */
  journey?: BusJourney | null;
};

/** A place where people can get on or off, with its price from the start of the route. */
export type JourneyPoint = { place: string; time: string | null; day: number; fare: number };
export type BusJourney = {
  whole: boolean;
  dropoffStopId: string | null;
  /** 1 when the bus reaches the traveller's stop on the day after it sets off. */
  day: number;
  minutes: number | null;
  points: JourneyPoint[];
};

export type BusSort = "earliest" | "cheapest";

/** sessionStorage key: the booking just made, so Find my booking can prefill it. */
export const LAST_BOOKING_KEY = "twh_last_booking";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function parseJourney(value: unknown): BusJourney | null {
  const row = value as Record<string, unknown> | null | undefined;
  if (!row || !Array.isArray(row.points)) return null;
  const points = row.points.flatMap((raw): JourneyPoint[] => {
    const point = (raw ?? {}) as Record<string, unknown>;
    const place = typeof point.place === "string" ? point.place : "";
    const time = typeof point.time === "string" && /^\d{2}:\d{2}$/.test(point.time) ? point.time : null;
    return place ? [{ place, time, day: Math.max(0, Number(point.day) || 0), fare: Math.max(0, Number(point.fare) || 0) }] : [];
  });
  if (points.length < 2) return null;
  return {
    whole: row.whole === true,
    dropoffStopId: typeof row.dropoffStopId === "string" ? row.dropoffStopId : null,
    day: Math.max(0, Number(row.day) || 0),
    minutes: Number(row.minutes) > 0 ? Number(row.minutes) : null,
    points,
  };
}

/** Reads the /api/routes/buses response; anything malformed is dropped. */
export function parseBusesResponse(data: unknown): BusOption[] {
  const record = data as { success?: boolean; buses?: unknown } | null;
  if (!record?.success || !Array.isArray(record.buses)) return [];
  return record.buses.flatMap((raw): BusOption[] => {
    const row = raw as Record<string, unknown>;
    const departureId = String(row.departureId ?? "");
    const routeId = String(row.routeId ?? "");
    const departureTime = String(row.departureTime ?? "");
    if (!departureId || !routeId || !/^\d{2}:\d{2}$/.test(departureTime)) return [];
    const operator = (row.operator ?? {}) as Record<string, unknown>;
    const vehicle = row.vehicle as Record<string, unknown> | null | undefined;
    const seatsLeft = Math.max(0, Number(row.seatsLeft) || 0);
    return [{
      departureId,
      routeId,
      departureTime,
      fare: Math.max(0, Number(row.fare) || 0),
      capacity: Math.max(0, Number(row.capacity) || 0),
      seatsLeft,
      available: row.available === true && seatsLeft > 0,
      operator: {
        name: typeof operator.name === "string" && operator.name.trim() ? operator.name : "Bus company",
        logoUrl: typeof operator.logoUrl === "string" ? operator.logoUrl : null,
        rating: parseRating(operator.rating),
      },
      vehicle: vehicle
        ? {
            name: typeof vehicle.name === "string" && vehicle.name.trim() ? vehicle.name : "Bus",
            features: Array.isArray(vehicle.features) ? vehicle.features.map(String) : [],
            photos: Array.isArray(vehicle.photos) ? vehicle.photos.map(String) : [],
          }
        : null,
      stops: Array.isArray(row.stops)
        ? row.stops.flatMap((rawStop) => {
            const stop = (rawStop ?? {}) as Record<string, unknown>;
            const id = String(stop.id ?? "");
            const label = typeof stop.label === "string" ? stop.label.trim() : "";
            const time = String(stop.time ?? "");
            return id && label && /^\d{2}:\d{2}$/.test(time) ? [{ id, label, time }] : [];
          })
        : [],
      arrivalTime: typeof row.arrivalTime === "string" && /^\d{2}:\d{2}$/.test(row.arrivalTime) ? row.arrivalTime : null,
      journey: parseJourney(row.journey),
    }];
  });
}

/** Sorts a 02:00 stop on the next day after a 20:00 one. */
const whenLeaves = (bus: BusOption) => `${bus.journey?.day ?? 0} ${bus.departureTime}`;

/** Buses that can still be booked come first; full ones always sink to the end. */
export function sortBuses(buses: readonly BusOption[], sort: BusSort): BusOption[] {
  return [...buses].sort((a, b) => {
    if (a.available !== b.available) return a.available ? -1 : 1;
    if (sort === "cheapest" && a.fare !== b.fare) return a.fare - b.fare;
    return whenLeaves(a).localeCompare(whenLeaves(b));
  });
}

/** Labels for the earliest and the cheapest bookable bus, shown as small tags. */
export function busHighlights(buses: readonly BusOption[]): Map<string, "Earliest" | "Cheapest"> {
  const tags = new Map<string, "Earliest" | "Cheapest">();
  const open = buses.filter((bus) => bus.available);
  if (open.length < 2) return tags;
  const earliest = [...open].sort((a, b) => whenLeaves(a).localeCompare(whenLeaves(b)))[0];
  const cheapest = [...open].sort((a, b) => a.fare - b.fare || whenLeaves(a).localeCompare(whenLeaves(b)))[0];
  tags.set(earliest.departureId, "Earliest");
  if (cheapest.departureId !== earliest.departureId && cheapest.fare < earliest.fare) tags.set(cheapest.departureId, "Cheapest");
  return tags;
}

export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Seven days for the date strip: the chosen date with two days before it,
 * but never starting before today.
 */
export function dateWindow(selected: string, today: string, days = 7): string[] {
  const base = isIsoDate(selected) && selected >= today ? selected : today;
  let start = addDays(base, -2);
  if (start < today) start = today;
  return Array.from({ length: days }, (_, index) => addDays(start, index));
}

export function formatTripDate(isoDate: string, style: "short" | "parts" = "short"): string {
  if (!isIsoDate(isoDate)) return "";
  const date = new Date(`${isoDate}T00:00:00Z`);
  const weekday = WEEKDAYS[date.getUTCDay()];
  const dayMonth = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
  return style === "parts" ? `${weekday}|${dayMonth}` : `${weekday} ${dayMonth}`;
}

export function passengersLabel(count: number): string {
  return `${count} passenger${count === 1 ? "" : "s"}`;
}

export function seatsLeftLabel(bus: Pick<BusOption, "seatsLeft" | "available">): string {
  if (!bus.available) return "Full for this date";
  if (bus.seatsLeft <= 5) return `Only ${bus.seatsLeft} seat${bus.seatsLeft === 1 ? "" : "s"} left`;
  return `${bus.seatsLeft} seats left`;
}

export type BookLinkInput = {
  from: string;
  to: string;
  date?: string;
  seats: number;
  routeId?: string;
  departureId?: string;
};

/** Link from the results page to checkout. */
export function buildBookHref(input: BookLinkInput): string {
  const params = new URLSearchParams({ from: input.from, to: input.to });
  if (input.date) params.set("date", input.date);
  params.set("seats", String(input.seats));
  if (input.routeId) params.set("route", input.routeId);
  if (input.departureId) params.set("bus", input.departureId);
  return `/book?${params.toString()}`;
}

export function buildTripsHref(input: Omit<BookLinkInput, "routeId" | "departureId">): string {
  const params = new URLSearchParams({ from: input.from, to: input.to });
  if (input.date) params.set("date", input.date);
  params.set("seats", String(input.seats));
  return `/trips?${params.toString()}`;
}

export type CampusTrip = { kind: "campus"; homeDistrict: string; university: string; universityId?: string; direction: JourneyDirection };
export type GeneralTrip = { kind: "general"; origin: string; destination: string };

export type BookingPayloadInput = {
  trip: CampusTrip | GeneralTrip;
  name: string;
  phone: string;
  email: string;
  studentId: string;
  seats: number;
  travelDate: string;
  routeId?: string;
  departureId?: string;
  referralCode?: string;
  /** The stop the passenger boards at, when the chosen bus lists stops. */
  boardingStop?: { id: string; label: string; time: string } | null;
  /** Where the passenger gets off, when it is before the end of the route. */
  dropoffStopId?: string | null;
  /** The trip is only part of the route, so its stops set the fare. */
  partOfRoute?: boolean;
  /** Seat numbers picked on the seat map, when the chosen bus has one. */
  seatLabels?: string[];
};

/**
 * Body for POST /api/bookings. Mirrors what the home page booking pop-up
 * sends (app/page.tsx handleBooking) so the server sees exactly the same
 * shape from both screens.
 */
function parseRating(value: unknown): { average: number; count: number } | null {
  const r = value as { average?: unknown; count?: unknown } | null;
  const average = Number(r?.average);
  const count = Number(r?.count);
  return r && Number.isFinite(average) && average >= 1 && average <= 5 && Number.isInteger(count) && count > 0 ? { average, count } : null;
}

export function buildBookingPayload(input: BookingPayloadInput): Record<string, unknown> {
  const { trip } = input;
  const isCampus = trip.kind === "campus";
  const destination = isCampus
    ? buildJourneyName(trip.homeDistrict, trip.university, trip.direction)
    : `${trip.origin} - ${trip.destination}`;

  return {
    name: input.name.trim(),
    studentId: isCampus ? input.studentId.trim() : "",
    phone: input.phone.trim(),
    email: input.email.trim(),
    seats: input.seats,
    travelDate: input.travelDate,
    referralCode: input.referralCode?.trim() || undefined,
    destination,
    pickup: input.boardingStop
      ? [input.boardingStop.label, input.boardingStop.time].filter(Boolean).join(", ")
      : isCampus && trip.direction === "from_university" ? trip.university : isCampus ? trip.homeDistrict : trip.origin,
    location: isCampus ? (trip.direction === "from_university" ? "University" : "Home district") : "Pickup point",
    bookingType: "custom",
    routeId: input.routeId || undefined,
    departureId: input.routeId && input.departureId ? input.departureId : undefined,
    universityId: isCampus ? trip.universityId : undefined,
    journeyDirection: isCampus ? trip.direction : undefined,
    ...(input.boardingStop && input.routeId && (input.departureId || input.partOfRoute) ? { boardingStopId: input.boardingStop.id } : {}),
    ...(input.dropoffStopId && input.routeId ? { dropoffStopId: input.dropoffStopId } : {}),
    ...(input.seatLabels?.length && input.routeId && input.departureId ? { seatLabels: input.seatLabels } : {}),
    homeDistrict: isCampus ? trip.homeDistrict : trip.origin,
  };
}
