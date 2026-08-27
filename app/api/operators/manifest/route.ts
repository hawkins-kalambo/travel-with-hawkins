import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";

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
      "id, capacity, travel_date, departure_time, route:routes(operator_id, origin_district, destination_label, direction, university_id, university:universities(name))"
    )
    .eq("id", departureId)
    .maybeSingle();

  if (departureError) return jsonError("Unable to load departure", 500);

  const route = departureRow?.route as unknown as {
    operator_id?: string | null;
    origin_district?: string | null;
    destination_label?: string | null;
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

  const passengers = (bookingRows ?? []).map((row) => normalizeBookingRecord(row as Record<string, unknown>));

  // A display approximation of the capacity RPC's own live reservation
  // accounting (db/migrations/2026_08_19_web_capacity_and_booking_expiry.sql),
  // not a re-implementation of it — that RPC remains the actual source of
  // truth for blocking overbooking. This just excludes seats that visibly
  // no longer hold a place on the trip.
  const seatsFilled = passengers.reduce((total, passenger) => {
    if (passenger.status === "Cancelled" || passenger.status === "Expired") return total;
    return total + (passenger.seats ?? 0);
  }, 0);

  const destinationLabel = route.destination_label || route.university?.name || "Destination";

  return NextResponse.json({
    success: true,
    departure: {
      capacity: departureRow.capacity,
      travelDate: departureRow.travel_date,
      departureTime: departureRow.departure_time,
      originDistrict: route.origin_district,
      destination: destinationLabel,
      direction: route.direction,
    },
    passengers,
    seatsFilled,
  });
}
