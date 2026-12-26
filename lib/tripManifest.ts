import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadStops } from "@/lib/operatorRoutes";
import { addMinutesToTime } from "@/lib/routeStops";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { loadOfficeSeats } from "@/lib/officeSeatsServer";
import { asSeatLayout } from "@/lib/seatLayout";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";

/**
 * Who is on one trip, in boarding order, with their seats and the seats the
 * company sold at its own office. The operator portal and the admin portal
 * both read it here. `mayRead` decides who may see the trip; anyone else gets
 * the same answer as for a trip that does not exist.
 */
export async function loadTripManifest(departureId: string, mayRead: (route: { operator_id?: string | null; university_id?: string | null }) => boolean) {
  const { data: departureRow, error: departureError } = await supabaseAdmin
    .from("route_departures")
    .select(
      "id, route_id, capacity, travel_date, departure_time, status, route:routes(operator_id, fare, origin_district, destination_district, direction, university_id, university:universities(name))"
    )
    .eq("id", departureId)
    .maybeSingle();

  if (departureError) return { ok: false as const, status: 500, error: "Unable to load departure" };

  const route = departureRow?.route as unknown as {
    operator_id?: string | null;
    fare?: number | null;
    origin_district?: string | null;
    destination_district?: string | null;
    direction?: string | null;
    university_id?: string | null;
    university?: { name?: string | null } | null;
  } | null;

  // The real ownership boundary — checked explicitly rather than inferred
  // from whether any bookings exist yet, so a departure with zero
  // passengers so far still 404s correctly for a non-owner and still
  // succeeds (with an empty passenger list) for the real owner.
  if (!departureRow || !route || !mayRead(route)) {
    return { ok: false as const, status: 404, error: "Departure not found" };
  }

  const { data: bookingRows, error: bookingsError } = await supabaseAdmin
    .from("bookings")
    .select("*")
    .eq("departure_id", departureId)
    .eq("operator_id", route.operator_id)
    .order("created_at", { ascending: true });

  if (bookingsError) return { ok: false as const, status: 500, error: "Unable to load passengers" };

  // Boarding stops, when the operator listed them: passengers come in stop
  // order, so the conductor works down the list as the bus moves.
  const stopRows = await loadStops([String(departureRow.route_id)]);
  const stopOrder = new Map(stopRows.map((stop) => [stop.id, stop.position]));
  // Seat numbers, when the bus has a seat map. Missing table (older database)
  // or no seats just means no numbers on the list.
  const { data: seatRows } = await supabaseAdmin.from("booking_seats").select("booking_id, seat_label").eq("departure_id", departureId);
  const seatsByBooking = new Map<string, string[]>();
  for (const seat of seatRows ?? []) {
    const list = seatsByBooking.get(String(seat.booking_id)) ?? [];
    list.push(String(seat.seat_label));
    seatsByBooking.set(String(seat.booking_id), list);
  }
  const departureTime = departureRow.departure_time ? String(departureRow.departure_time).slice(0, 5) : "";
  const passengers = (bookingRows ?? [])
    .map((row) => ({
      ...normalizeBookingRecord(row as Record<string, unknown>),
      boardedAt: typeof row.boarded_at === "string" ? row.boarded_at : null,
      boardingStopId: typeof row.boarding_stop_id === "string" ? row.boarding_stop_id : null,
      seatNumbers: (seatsByBooking.get(String(row.id)) ?? []).sort((x, y) => Number(x) - Number(y)),
    }))
    .sort((a, b) => (stopOrder.get(a.boardingStopId ?? "") ?? 0) - (stopOrder.get(b.boardingStopId ?? "") ?? 0));
  const stops = stopRows
    .sort((a, b) => a.position - b.position)
    .map((stop, index) => {
      const here = passengers.filter((p) => p.boardingStopId === stop.id || (index === 0 && !p.boardingStopId));
      const live = here.filter((p) => p.status !== "Cancelled" && p.status !== "Expired");
      return {
        id: stop.id,
        label: stop.label,
        time: departureTime ? addMinutesToTime(departureTime, stop.minutes_after_start) : null,
        seats: live.reduce((total, p) => total + (p.seats ?? 0), 0),
      };
    });

  // A display approximation of the capacity RPC's own live reservation
  // accounting (db/migrations/2026_08_19_web_capacity_and_booking_expiry.sql),
  // not a re-implementation of it — that RPC remains the actual source of
  // truth for blocking overbooking. This just excludes seats that visibly
  // no longer hold a place on the trip.
  const seatsFilled = passengers.reduce((total, passenger) => {
    if (passenger.status === "Cancelled" || passenger.status === "Expired") return total;
    return total + (passenger.seats ?? 0);
  }, 0);

  // The bus running it. A trip made by a web booking has none.
  const { data: link } = await supabaseAdmin.from("departure_vehicles").select("vehicle_id").eq("departure_id", departureId).limit(1);
  const vehicleId = Array.isArray(link) ? link[0]?.vehicle_id : null;
  const { data: bus } = vehicleId
    ? await supabaseAdmin.from("vehicles").select("registration_number, display_name, seat_layout").eq("id", vehicleId).eq("operator_id", route.operator_id).maybeSingle()
    : { data: null };

  const layout = asSeatLayout(bus?.seat_layout);
  const [office, map] = await Promise.all([
    loadOfficeSeats(departureId),
    layout ? supabaseAdmin.rpc("departure_seat_map", { p_departure_id: departureId }) : Promise.resolve({ data: null }),
  ]);
  const seatMap = (Array.isArray(map.data) ? map.data[0] : map.data) as { taken?: string[] } | null;

  const destinationLabel = route.destination_district || route.university?.name || "Destination";

  return {
    ok: true as const,
    operatorId: String(route.operator_id),
    routeId: String(departureRow.route_id),
    manifest: {
    departure: {
      capacity: departureRow.capacity,
      travelDate: departureRow.travel_date,
      departureTime: departureRow.departure_time,
      originDistrict: route.origin_district,
      destination: destinationLabel,
      direction: route.direction,
      status: departureRow.status ?? null,
      ...routeEnds(route as NamedRoute),
      vehicle: bus ? { registrationNumber: bus.registration_number, displayName: bus.display_name } : null,
    },
    passengers,
    stops,
    seatsFilled,
    layout,
    taken: seatMap?.taken ?? passengers.filter((p) => p.status !== "Cancelled" && p.status !== "Expired").flatMap((p) => p.seatNumbers),
    fare: Number(route.fare) || 0,
    // Null when it could not be loaded, so the page can say so.
    office,
    },
  };
}
