import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { keepDefaultSeats } from "@/lib/officeSeatsServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { MAX_DAYS_AHEAD, parseDepartureTime, validateTravelDate } from "@/lib/departureSchedule";
import { expandWeeklyDates, MAX_TIMETABLE_WEEKS, MAX_TRIPS_PER_BATCH } from "@/lib/routeStops";

// A weekly timetable: one route, one bus, one departure time, on chosen
// weekdays for a number of weeks. Every date becomes its own trip, exactly as
// if it were added one by one (POST /api/operators/departures). Dates that
// clash with a trip already there are skipped and reported, not failed.
//
// Body: { routeId, vehicleId, departureTime: "HH:MM", days: [0..6] (Mon = 0),
//         weeks: 1..26, startDate?: "YYYY-MM-DD" (default today) }

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageTrips");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const routeId = typeof body.routeId === "string" ? body.routeId.trim() : "";
  const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId.trim() : "";
  const departureTime = parseDepartureTime(body.departureTime);
  const days = Array.isArray(body.days) ? body.days.map(Number) : [];
  const weeks = Number(body.weeks);
  const today = malawiToday();
  const start = typeof body.startDate === "string" && body.startDate ? validateTravelDate(body.startDate) : { ok: true as const, date: today };

  if (!routeId || !vehicleId) return jsonError("Choose a route and a bus", 400);
  if (!departureTime) return jsonError("Enter the departure time as HH:MM", 400);
  if (!days.some((d) => Number.isInteger(d) && d >= 0 && d <= 6)) return jsonError("Pick at least one day", 400);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_TIMETABLE_WEEKS) return jsonError(`Choose 1 to ${MAX_TIMETABLE_WEEKS} weeks`, 400);
  if (!start.ok) return jsonError(start.error, 400);

  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + MAX_DAYS_AHEAD * 86_400_000).toISOString().slice(0, 10);
  const dates = expandWeeklyDates(start.date, days, weeks, today).filter((d) => d <= limit);
  if (!dates.length) return jsonError("Those days give no trips from today onwards", 400);
  if (dates.length > MAX_TRIPS_PER_BATCH) return jsonError(`That is ${dates.length} trips; add at most ${MAX_TRIPS_PER_BATCH} at a time`, 400);

  const [{ data: route }, { data: vehicle }] = await Promise.all([
    supabaseAdmin.from("routes").select("id, status").eq("id", routeId).eq("operator_id", auth.operatorId).maybeSingle(),
    supabaseAdmin.from("vehicles").select("id, status, capacity, service_type, seat_layout, office_seats").eq("id", vehicleId).eq("operator_id", auth.operatorId).maybeSingle(),
  ]);
  if (!route) return jsonError("Route not found", 404);
  if (!vehicle) return jsonError("Bus not found", 404);
  if (route.status !== "active") return jsonError("This route isn't approved yet", 409);
  if (vehicle.status !== "active" || vehicle.service_type !== "intercity") return jsonError("Only an approved bus can be scheduled", 409);
  const capacity = Number(vehicle.capacity);
  if (!Number.isInteger(capacity) || capacity <= 0) return jsonError("Set this bus's seat count first", 409);

  // Skip dates where this route already has a trip at this time, or this
  // bus already runs another trip at this time.
  const [{ data: sameRoute }, { data: sameTime }] = await Promise.all([
    supabaseAdmin.from("route_departures").select("travel_date").eq("route_id", routeId).eq("departure_time", departureTime).in("travel_date", dates),
    supabaseAdmin.from("route_departures").select("id, travel_date").eq("departure_time", departureTime).in("travel_date", dates).neq("status", "cancelled"),
  ]);
  const taken = new Set((sameRoute ?? []).map((r) => String(r.travel_date)));
  const sameTimeIds = (sameTime ?? []).map((r) => String(r.id));
  if (sameTimeIds.length) {
    const { data: busy } = await supabaseAdmin.from("departure_vehicles").select("departure_id").eq("vehicle_id", vehicleId).in("departure_id", sameTimeIds);
    const busyIds = new Set((busy ?? []).map((r) => String(r.departure_id)));
    for (const row of sameTime ?? []) if (busyIds.has(String(row.id))) taken.add(String(row.travel_date));
  }

  const toCreate = dates.filter((d) => !taken.has(d));
  if (!toCreate.length) {
    return NextResponse.json({ success: true, created: 0, skipped: dates, message: "Every one of those trips already exists" });
  }

  const { data: inserted, error: insertError } = await supabaseAdmin
    .from("route_departures")
    .insert(toCreate.map((travel_date) => ({ route_id: routeId, travel_date, departure_time: departureTime, capacity, status: "published", created_by: auth.user.id })))
    .select("id, travel_date");
  if (insertError || !inserted) return jsonError("Unable to add the trips", 500);

  const { error: linkError } = await supabaseAdmin
    .from("departure_vehicles")
    .insert(inserted.map((row) => ({ departure_id: row.id, vehicle_id: vehicleId, operator_id: auth.operatorId, created_by: auth.user.id })));
  if (linkError) {
    // Never leave trips without their bus.
    await supabaseAdmin.from("route_departures").delete().in("id", inserted.map((row) => row.id));
    return jsonError("Unable to add the trips", 500);
  }

  if (!(await keepDefaultSeats({ departureIds: inserted.map((row) => String(row.id)), vehicle, operatorId: auth.operatorId, userId: auth.user.id }))) {
    await supabaseAdmin.from("route_departures").delete().in("id", inserted.map((row) => row.id));
    return jsonError("Unable to add the trips", 500);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "operator_schedule_timetable",
    entity_type: "route",
    entity_id: routeId,
    operator_id: auth.operatorId,
    new_value: { vehicleId, departureTime, days, weeks, startDate: start.date, created: inserted.length },
    metadata: { staffRole: auth.staffRole, skipped: dates.length - inserted.length },
  });

  return NextResponse.json(
    { success: true, created: inserted.length, skipped: dates.filter((d) => taken.has(d)), first: toCreate[0], last: toCreate[toCreate.length - 1] },
    { status: 201 }
  );
}
