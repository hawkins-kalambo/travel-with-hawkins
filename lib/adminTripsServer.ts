import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { countOfficeSeats, NO_OFFICE_SEATS } from "@/lib/officeSeatsServer";
import { bookingRoute } from "@/lib/adminBookingGroups";
import { looseKey, seatNumbersFor, tripStatus, type AdminTrip } from "@/lib/adminTrips";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";
import type { SeatBooking } from "@/lib/seatAvailability";

type Row = Record<string, unknown>;
export type Scope = { isGlobal: boolean; universityIds: string[] };
export type Company = { id: string; name: string; test: boolean };

const BOOKING_COLUMNS = "booking_id, trip_id, departure_id, operator_id, destination, journey_origin, journey_destination, travel_date, seats, status, booking_fee_status, fare_status, booking_expires_at";
const text = (value: unknown) => (typeof value === "string" && value ? value : null);
const day = (value: unknown) => String(value ?? "").slice(0, 10);
const seat = (row: Row): SeatBooking & { status: string | null; fareStatus: string | null } => ({ fareStatus: text(row.fare_status), seats: Number(row.seats) || 1, status: text(row.status) ?? "Booked", bookingFeeStatus: text(row.booking_fee_status), bookingExpiresAt: text(row.booking_expires_at) });

export async function loadCompanies(): Promise<Map<string, Company>> {
  const { data, error } = await supabaseAdmin.from("operators").select("id, display_name, is_test");
  if (error) throw error;
  return new Map(((data ?? []) as Row[]).map((row) => [String(row.id), { id: String(row.id), name: text(row.display_name) ?? "Bus company", test: row.is_test === true }]));
}

/** Which bus runs each trip. */
export async function loadBusNames(departureIds: string[]): Promise<Map<string, string>> {
  if (!departureIds.length) return new Map();
  const { data: links } = await supabaseAdmin.from("departure_vehicles").select("departure_id, vehicle_id").in("departure_id", departureIds);
  const ids = [...new Set(((links ?? []) as Row[]).map((link) => String(link.vehicle_id)))];
  if (!ids.length) return new Map();
  const { data: buses } = await supabaseAdmin.from("vehicles").select("id, display_name, make, model, registration_number").in("id", ids);
  const names = new Map(((buses ?? []) as Row[]).map((bus) => [String(bus.id), text(bus.display_name) ?? ([bus.make, bus.model].filter(Boolean).join(" ") || String(bus.registration_number ?? "Bus"))]));
  return new Map(((links ?? []) as Row[]).flatMap((link) => { const name = names.get(String(link.vehicle_id)); return name ? [[String(link.departure_id), name] as const] : []; }));
}

/** Every trip between two days, with or without a bus. */
export async function loadAdminTrips(from: string, to: string, scope: Scope): Promise<{ trips: AdminTrip[]; companies: Company[] }> {
  let bookingsQuery = supabaseAdmin.from("bookings").select(BOOKING_COLUMNS).eq("service_type", "intercity").gte("travel_date", from).lte("travel_date", to).limit(5000);
  if (!scope.isGlobal) bookingsQuery = bookingsQuery.in("university_id", scope.universityIds);
  const [companies, departuresRes, bookingsRes] = await Promise.all([
    loadCompanies(),
    supabaseAdmin
      .from("route_departures")
      .select("id, travel_date, departure_time, capacity, status, route:routes(operator_id, university_id, origin_district, destination_district, direction, university:universities(name))")
      .gte("travel_date", from)
      .lte("travel_date", to)
      .limit(2000),
    bookingsQuery,
  ]);
  if (departuresRes.error) throw departuresRes.error;
  if (bookingsRes.error) throw bookingsRes.error;

  const departures = ((departuresRes.data ?? []) as Row[]).filter((row) => {
    const route = row.route as Row | null;
    return Boolean(route) && (scope.isGlobal || scope.universityIds.includes(String(route!.university_id)));
  });
  const ids = departures.map((row) => String(row.id));
  const [office, buses] = await Promise.all([countOfficeSeats(ids), loadBusNames(ids)]);
  const bookings = (bookingsRes.data ?? []) as Row[];
  const company = (id: string | null) => (id && companies.get(id)) || { id, name: "No company", test: false };

  const byBus = new Map<string, Row[]>();
  const loose = new Map<string, Row[]>();
  for (const row of bookings) {
    const bus = text(row.departure_id);
    const [map, key] = bus ? [byBus, bus] as const : [loose, looseKey(text(row.trip_id) ?? "", text(row.operator_id))] as const;
    if (!bus && !row.trip_id) continue;
    map.set(key, [...(map.get(key) ?? []), row]);
  }

  const trips: AdminTrip[] = departures.map((row) => {
    const route = row.route as Row;
    const people = (byBus.get(String(row.id)) ?? []).map(seat);
    const seats = office.get(String(row.id)) ?? NO_OFFICE_SEATS;
    return {
      key: String(row.id),
      bus: true,
      ...routeEnds(route as NamedRoute),
      travelDate: day(row.travel_date),
      time: text(row.departure_time)?.slice(0, 5) ?? null,
      company: company(text(route.operator_id)),
      busName: buses.get(String(row.id)) ?? null,
      status: tripStatus(text(row.status), people),
      capacity: Number(row.capacity) || 0,
      ...seatNumbersFor(people),
      officeSold: seats.sold,
      officeKept: seats.kept,
    };
  });
  for (const [key, rows] of loose) {
    const people = rows.map(seat);
    const road = bookingRoute({ journeyOrigin: text(rows[0].journey_origin) ?? undefined, journeyDestination: text(rows[0].journey_destination) ?? undefined, destination: text(rows[0].destination) ?? undefined });
    trips.push({ key, bus: false, from: road.from, to: road.to, travelDate: day(rows[0].travel_date), time: null, company: company(text(rows[0].operator_id)), busName: null, status: tripStatus(people.every((one) => one.status === "Cancelled") ? "cancelled" : null, people), capacity: null, ...seatNumbersFor(people), officeSold: 0, officeKept: 0 });
  }
  trips.sort((a, b) => a.travelDate.localeCompare(b.travelDate) || Number(b.bus) - Number(a.bus) || (a.time ?? "99").localeCompare(b.time ?? "99") || a.from.localeCompare(b.from));
  return { trips, companies: [...companies.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}
