import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { bookingRoute } from "@/lib/adminBookingGroups";
import { readTripKey } from "@/lib/adminTrips";
import { loadCompanies } from "@/lib/adminTripsServer";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { nextDepartureStatus, parseDepartureAction } from "@/lib/departureSchedule";
import { recordSystemMessage } from "@/lib/operatorMessages";
import { routeEnds, type NamedRoute } from "@/lib/routeNames";
import { countReservedSeats } from "@/lib/seatAvailability";
import { loadTripManifest } from "@/lib/tripManifest";
import { canAccessUniversity, requireUniversityOperationsUser } from "@/lib/universityAdminAuth";

type Params = { params: Promise<{ key: string }> };

/** One trip and everyone on it. */
export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireUniversityOperationsUser(request, NextResponse.next(), "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const trip = readTripKey(decodeURIComponent((await params).key));
  if (!trip) return jsonError("We could not find this trip", 404);
  const companies = await loadCompanies();

  if ("departureId" in trip) {
    const result = await loadTripManifest(trip.departureId, (route) => canAccessUniversity(auth, route.university_id));
    if (!result.ok) return jsonError(result.status === 404 ? "We could not find this trip" : result.error, result.status);
    return NextResponse.json({ success: true, bus: true, company: companies.get(result.operatorId) ?? null, ...result.manifest });
  }

  let query = supabaseAdmin.from("bookings").select("*").eq("trip_id", trip.tripId).is("departure_id", null).order("created_at", { ascending: true });
  query = trip.companyId ? query.eq("operator_id", trip.companyId) : query.is("operator_id", null);
  if (!auth.isGlobal) query = query.in("university_id", auth.universityIds);
  const { data, error } = await query;
  if (error) return jsonError("We could not load this trip. Try again.", 500);
  if (!data?.length) return jsonError("We could not find this trip", 404);
  const passengers = data.map((row) => normalizeBookingRecord(row as Record<string, unknown>));
  const road = bookingRoute(passengers[0]);
  return NextResponse.json({
    success: true,
    bus: false,
    company: trip.companyId ? companies.get(trip.companyId) ?? null : null,
    departure: { capacity: null, travelDate: String(passengers[0].travelDate ?? "").slice(0, 10), departureTime: null, from: road.from, to: road.to, status: null, vehicle: null },
    passengers,
    stops: [],
    seatsFilled: countReservedSeats(passengers),
    layout: null,
    taken: [],
    fare: passengers[0].fare ?? 0,
    office: [],
  });
}

// PATCH { action: "stop" | "reopen" | "cancel", reason? }: the bus itself. People
// are moved on or cancelled first with PATCH /api/admin/bookings { departureId }.
// The company is told, because it is their bus.
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireUniversityOperationsUser(request, NextResponse.next(), "manageBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const trip = readTripKey(decodeURIComponent((await params).key));
  if (!trip || !("departureId" in trip)) return jsonError("This trip has no bus to change", 400);
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const action = parseDepartureAction(body.action);
  if (!action) return jsonError("Choose what to change", 400);
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";

  const [{ data: departure, error }, { data: bookings, error: bookingsError }] = await Promise.all([
    supabaseAdmin.from("route_departures").select("id, status, travel_date, departure_time, route:routes(operator_id, university_id, origin_district, destination_district, direction, university:universities(name))").eq("id", trip.departureId).maybeSingle(),
    supabaseAdmin.from("bookings").select("seats, status, booking_fee_status, booking_expires_at").eq("departure_id", trip.departureId),
  ]);
  if (error || bookingsError) return jsonError("We could not load this trip. Try again.", 500);
  const route = departure?.route as unknown as (NamedRoute & { operator_id: string | null; university_id: string | null }) | null;
  if (!departure || !route || !canAccessUniversity(auth, route.university_id)) return jsonError("We could not find this trip", 404);

  const held = countReservedSeats((bookings ?? []).map((row) => ({ seats: row.seats as number | null, status: row.status as string | null, bookingFeeStatus: row.booking_fee_status as string | null, bookingExpiresAt: row.booking_expires_at as string | null })));
  const next = nextDepartureStatus(String(departure.status), action, held);
  if (!next.ok) return jsonError(held > 0 && action === "cancel" ? "People are still booked on this bus. Cancel their bookings first." : next.error, 409);

  const { data: updated, error: failed } = await supabaseAdmin.from("route_departures").update({ status: next.status }).eq("id", trip.departureId).eq("status", departure.status).select("id, status").maybeSingle();
  if (failed) return jsonError("We could not save this. Try again.", 500);
  if (!updated) return jsonError("Someone changed this trip just now. Open it again.", 409);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: `admin_trip_${action}`,
    entity_type: "route_departure",
    entity_id: trip.departureId,
    operator_id: route.operator_id,
    university_id: route.university_id,
    previous_value: { status: departure.status },
    new_value: { status: next.status },
    metadata: { reason: reason || null },
  });
  if (route.operator_id) {
    const ends = routeEnds(route);
    const time = departure.departure_time ? ` ${String(departure.departure_time).slice(0, 5)}` : "";
    const label = `${ends.from} to ${ends.to}, ${String(departure.travel_date).slice(0, 10)}${time}`;
    const what = action === "cancel" ? "We cancelled this trip." : action === "stop" ? "We stopped selling seats on this trip." : "We put this trip on sale again.";
    await recordSystemMessage(route.operator_id, `${what}${reason ? ` Reason: ${reason}` : ""}`, { kind: "trip", id: trip.departureId, label });
  }
  return NextResponse.json({ success: true, status: next.status });
}
