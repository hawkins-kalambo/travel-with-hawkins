import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { officeSeatTotal } from "@/lib/officeSeatsServer";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { countReservedSeats, resolveDefaultCapacity, seatsLeft } from "@/lib/seatAvailability";

// B6: public "how many seats are left" for one structured route on one date,
// shown on the booking form before the customer submits. Display only — the
// booking RPC is still the real capacity check. Returns counts only, never
// any passenger details.
//
// The web flow books the route's untimed departure slot for a date (see
// get_or_create_route_departure()), so that slot is what's reported. If it
// doesn't exist yet, nobody has booked that date: full default capacity.
export async function GET(request: NextRequest) {
  if (await isRateLimited(`route-availability:${getClientIp(request)}`, 60, 60)) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }

  const params = new URL(request.url).searchParams;
  const routeId = params.get("routeId")?.trim() ?? "";
  const travelDate = params.get("travelDate")?.trim() ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(routeId)) return jsonError("routeId is required", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate) || Number.isNaN(Date.parse(`${travelDate}T00:00:00Z`))) {
    return jsonError("travelDate must be YYYY-MM-DD", 400);
  }

  const { data: route, error: routeError } = await supabaseAdmin
    .from("routes")
    .select("id, status, capacity")
    .eq("id", routeId)
    .maybeSingle();
  if (routeError) return jsonError("Unable to check seats right now", 500);
  if (!route || route.status !== "active") return jsonError("Route not found", 404);

  const { data: departure, error: departureError } = await supabaseAdmin
    .from("route_departures")
    .select("id, capacity, status")
    .eq("route_id", routeId)
    .eq("travel_date", travelDate)
    .is("departure_time", null)
    .maybeSingle();
  if (departureError) return jsonError("Unable to check seats right now", 500);

  if (!departure) {
    const { data: settings } = await supabaseAdmin
      .from("settings")
      .select("max_seats")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const capacity = resolveDefaultCapacity(route.capacity, settings?.max_seats);
    return NextResponse.json({ success: true, capacity, seatsLeft: capacity, available: true });
  }

  // A draft or cancelled departure can't take web bookings.
  if (departure.status !== "published") {
    return NextResponse.json({ success: true, capacity: departure.capacity, seatsLeft: 0, available: false });
  }

  const { data: bookings, error: bookingsError } = await supabaseAdmin
    .from("bookings")
    .select("seats, status, booking_fee_status, booking_expires_at")
    .eq("departure_id", departure.id);
  if (bookingsError) return jsonError("Unable to check seats right now", 500);

  const reserved = countReservedSeats(
    (bookings ?? []).map((row) => ({
      seats: row.seats as number | null,
      status: row.status as string | null,
      bookingFeeStatus: row.booking_fee_status as string | null,
      bookingExpiresAt: row.booking_expires_at as string | null,
    }))
  );
  const left = seatsLeft(Number(departure.capacity) || 0, reserved + (await officeSeatTotal(String(departure.id))));
  return NextResponse.json({ success: true, capacity: departure.capacity, seatsLeft: left, available: left > 0 });
}
