import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadStops } from "@/lib/operatorRoutes";
import { addMinutesToTime } from "@/lib/routeStops";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { canTransitionJourneyStatus, parseJourneyStatus } from "@/lib/bookingLifecycle";
import type { JourneyStatus } from "@/lib/bookingTypes";
import { checkDepartureOwnership } from "@/lib/operatorDepartures";
import { loadOfficeSeats } from "@/lib/officeSeatsServer";
import { asSeatLayout } from "@/lib/seatLayout";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";

// D15 (passenger manifest) — the boarding-day passenger list for ONE
// scheduled departure. Only capacity-checked structured-route bookings
// ever get a departure_id (app/api/bookings/route.ts) — taxi, car-hire,
// and unresolved/legacy intercity bookings never do, so this is
// inherently intercity-only.
export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const departureId = new URL(request.url).searchParams.get("departureId")?.trim();
  if (!departureId) return jsonError("departureId is required", 400);

  const { data: departureRow, error: departureError } = await supabaseAdmin
    .from("route_departures")
    .select(
      "id, route_id, capacity, travel_date, departure_time, status, route:routes(operator_id, fare, origin_district, destination_district, direction, university_id, university:universities(name))"
    )
    .eq("id", departureId)
    .maybeSingle();

  if (departureError) return jsonError("Unable to load departure", 500);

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
  if (!departureRow || !route || route.operator_id !== auth.operatorId) {
    return jsonError("Departure not found", 404);
  }

  const { data: bookingRows, error: bookingsError } = await supabaseAdmin
    .from("bookings")
    .select("*")
    .eq("departure_id", departureId)
    .eq("operator_id", auth.operatorId)
    .order("created_at", { ascending: true });

  if (bookingsError) return jsonError("Unable to load passengers", 500);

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
    ? await supabaseAdmin.from("vehicles").select("registration_number, display_name, seat_layout").eq("id", vehicleId).eq("operator_id", auth.operatorId).maybeSingle()
    : { data: null };

  const layout = asSeatLayout(bus?.seat_layout);
  const [office, map] = await Promise.all([
    loadOfficeSeats(departureId),
    layout ? supabaseAdmin.rpc("departure_seat_map", { p_departure_id: departureId }) : Promise.resolve({ data: null }),
  ]);
  const seatMap = (Array.isArray(map.data) ? map.data[0] : map.data) as { taken?: string[] } | null;

  const destinationLabel = route.destination_district || route.university?.name || "Destination";

  return NextResponse.json({
    success: true,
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
  });
}

// D16 — the only journey statuses an operator may set. Cancelled (D17),
// Completed and the system-only Expired stay admin/system actions. Which
// move is legal from which status is NOT decided here: it reuses the exact
// admin rules in lib/bookingLifecycle.ts (canTransitionJourneyStatus), so
// e.g. an unpaid "Booked" passenger can't be moved to Boarding by anyone.
const OPERATOR_SETTABLE_STATUSES: readonly JourneyStatus[] = ["Boarding", "Departed", "Arrived"];

// D16 (operator boarding / journey-status actions) — moves every active
// passenger on ONE of the operator's own departures to Boarding, Departed or
// Arrived. All-or-nothing, like the admin trip-level PATCH in
// app/api/admin/bookings/route.ts: if any active booking can't legally make
// the move, nothing is changed and the blockers are returned (409).
// Cancelled/Expired bookings no longer hold a place on the trip and are
// skipped, never moved.
export async function PATCH(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageBoarding");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const departureId = typeof body.departureId === "string" ? body.departureId.trim() : "";
  if (!departureId) return jsonError("departureId is required", 400);

  const requestedStatus = parseJourneyStatus(body.status);
  if (!requestedStatus || !OPERATOR_SETTABLE_STATUSES.includes(requestedStatus)) {
    return jsonError("Operators can only set Boarding, Departed or Arrived", 400);
  }

  const ownership = await checkDepartureOwnership(departureId, auth.operatorId);
  if (ownership === "error") return jsonError("Unable to load departure", 500);
  if (ownership === "not_found") return jsonError("Departure not found", 404);

  const { data: bookingRows, error: bookingsError } = await supabaseAdmin
    .from("bookings")
    .select("*")
    .eq("departure_id", departureId)
    .eq("operator_id", auth.operatorId);

  if (bookingsError) return jsonError("Unable to load passengers", 500);

  const rows = (bookingRows ?? []) as Record<string, unknown>[];
  const active = rows
    .map((row) => ({ raw: row, booking: normalizeBookingRecord(row) }))
    .filter(({ booking }) => booking.status !== "Cancelled" && booking.status !== "Expired");

  if (!active.length) return jsonError("This departure has no active passengers", 409);

  const blockers = active
    .filter(({ booking }) => !canTransitionJourneyStatus(booking.status, requestedStatus))
    .map(({ booking }) => ({ bookingId: booking.bookingId, currentStatus: booking.status }));
  if (blockers.length) {
    return jsonError(`Cannot move every passenger to ${requestedStatus}`, 409, blockers);
  }

  const toMove = active.filter(({ booking }) => booking.status !== requestedStatus);
  if (!toMove.length) {
    return NextResponse.json({ success: true, updatedCount: 0, bookings: [], message: `Already ${requestedStatus}` });
  }

  const bookingIds = toMove.map(({ booking }) => booking.bookingId).filter((id): id is string => Boolean(id));
  // Guard against a race (e.g. an admin cancelling a passenger between the
  // read above and this write): only rows still in the status we validated
  // are moved, so a fresh cancellation is never overwritten.
  const expectedStatuses = Array.from(
    new Set(toMove.map(({ raw }) => raw.status).filter((value): value is string => typeof value === "string"))
  );

  const { data: updatedRows, error: updateError } = await supabaseAdmin
    .from("bookings")
    .update({ status: requestedStatus })
    .in("booking_id", bookingIds)
    .eq("departure_id", departureId)
    .eq("operator_id", auth.operatorId)
    .in("status", expectedStatuses)
    .select();

  if (updateError) {
    console.error("Operator journey-status update failed", { departureId, error: updateError.message });
    return jsonError("Unable to update passengers", 500);
  }

  const updated = ((updatedRows ?? []) as Record<string, unknown>[]).map((row) => normalizeBookingRecord(row));

  await Promise.all(
    updated.map(async (row) => {
      const previous = toMove.find(({ booking }) => booking.bookingId === row.bookingId);
      const { error } = await supabaseAdmin.from("audit_logs").insert({
        actor_user_id: auth.user.id,
        actor_role: "operator_staff",
        action: "operator_update_journey_status",
        entity_type: "booking",
        entity_id: row.bookingId ?? "unknown",
        operator_id: auth.operatorId,
        university_id: row.universityId ?? null,
        previous_value: { status: previous?.booking.status ?? null },
        new_value: { status: row.status },
        ip_address: request.headers.get("x-real-ip"),
        user_agent: request.headers.get("user-agent"),
        metadata: { departureId, staffRole: auth.staffRole },
      });
      // Same posture as the admin route: an audit-write failure must not turn
      // a successful update into a false error, but must stay visible.
      if (error) console.error("Failed to write operator journey-status audit log", error);
    })
  );

  return NextResponse.json({
    success: true,
    updatedCount: updated.length,
    bookings: updated,
    message: `${updated.length} passenger${updated.length === 1 ? "" : "s"} marked ${requestedStatus}`,
  });
}
