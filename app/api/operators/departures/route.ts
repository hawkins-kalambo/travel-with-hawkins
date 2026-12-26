import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { mayUseOfficeSeats } from "@/lib/operatorPermissions";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { countReservedSeats } from "@/lib/seatAvailability";
import { parseDepartureTime, validateTravelDate } from "@/lib/departureSchedule";
import { countOfficeSeats, keepDefaultSeats, NO_OFFICE_SEATS } from "@/lib/officeSeatsServer";
import { defaultOfficeSeats } from "@/lib/officeSeats";
import { asSeatLayout, seatLabels } from "@/lib/seatLayout";
import { routeLabel } from "@/lib/routeNames";

// Bus choice part 2 (D9): an operator schedules one of their own active
// buses on one of their own routes, for a date and time. The trip is a
// normal published route_departures row with the bus's seat count as its
// capacity, so the website, the WhatsApp bot and the booking function all
// see it; departure_vehicles records which bus runs it.

type RouteRow = {
  id: string;
  origin_district: string | null;
  direction: string | null;
  destination_district: string | null;
  fare: number | null;
  status: string;
  university?: { name?: string | null } | null;
};

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  // Staff who sell seats at the office see the trips too; only adding needs manageTrips.
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  if (!mayUseOfficeSeats(auth.staffRole)) return jsonError("You do not have permission to do this", 403);

  const [routesRes, vehiclesRes] = await Promise.all([
    supabaseAdmin
      .from("routes")
      .select("id, origin_district, direction, destination_district, fare, status, university:universities(name)")
      .eq("operator_id", auth.operatorId)
      .order("origin_district", { ascending: true }),
    supabaseAdmin
      .from("vehicles")
      .select("id, registration_number, display_name, capacity, status, seat_layout, office_seats")
      .eq("operator_id", auth.operatorId)
      .eq("service_type", "intercity")
      .order("registration_number", { ascending: true }),
  ]);
  if (routesRes.error || vehiclesRes.error) return jsonError("Unable to load schedule", 500);

  const routes = (routesRes.data ?? []) as unknown as RouteRow[];
  const routeIds = routes.map((route) => route.id);

  let departures: Record<string, unknown>[] = [];
  if (routeIds.length) {
    const { data: departureRows, error } = await supabaseAdmin
      .from("route_departures")
      .select("id, route_id, travel_date, departure_time, capacity, status")
      .in("route_id", routeIds)
      .gte("travel_date", malawiToday())
      .order("travel_date", { ascending: true })
      .order("departure_time", { ascending: true, nullsFirst: true });
    if (error) return jsonError("Unable to load schedule", 500);

    const ids = (departureRows ?? []).map((row) => String(row.id));
    const [linksRes, bookingsRes] = ids.length
      ? await Promise.all([
          supabaseAdmin.from("departure_vehicles").select("departure_id, vehicle_id").in("departure_id", ids),
          supabaseAdmin
            .from("bookings")
            .select("departure_id, seats, status, booking_fee_status, booking_expires_at")
            .in("departure_id", ids),
        ])
      : [{ data: [] }, { data: [] }];

    const office = await countOfficeSeats(ids);
    const vehicleById = new Map((vehiclesRes.data ?? []).map((vehicle) => [String(vehicle.id), vehicle]));
    const vehicleByDeparture = new Map((linksRes.data ?? []).map((link) => [String(link.departure_id), String(link.vehicle_id)]));
    const routeById = new Map(routes.map((route) => [route.id, route]));

    departures = (departureRows ?? []).map((row) => {
      const vehicleId = vehicleByDeparture.get(String(row.id));
      const vehicle = vehicleId ? vehicleById.get(vehicleId) : undefined;
      const held = countReservedSeats(
        (bookingsRes.data ?? [])
          .filter((booking) => booking.departure_id === row.id)
          .map((booking) => ({
            seats: booking.seats as number | null,
            status: booking.status as string | null,
            bookingFeeStatus: booking.booking_fee_status as string | null,
            bookingExpiresAt: booking.booking_expires_at as string | null,
          }))
      );
      const route = routeById.get(String(row.route_id));
      return {
        id: row.id,
        routeId: row.route_id,
        routeLabel: route ? routeLabel(route) : "Route",
        travelDate: row.travel_date,
        departureTime: row.departure_time,
        capacity: row.capacity,
        status: row.status,
        seatsHeld: held,
        officeSold: (office.get(String(row.id)) ?? NO_OFFICE_SEATS).sold,
        officeKept: (office.get(String(row.id)) ?? NO_OFFICE_SEATS).kept,
        vehicle: vehicle
          ? { id: vehicle.id, registrationNumber: vehicle.registration_number, displayName: vehicle.display_name }
          : null,
      };
    });
  }

  return NextResponse.json({
    success: true,
    routes: routes
      .filter((route) => route.status === "active")
      .map((route) => ({ id: route.id, label: routeLabel(route), fare: route.fare })),
    vehicles: (vehiclesRes.data ?? [])
      .filter((vehicle) => vehicle.status === "active" && Number(vehicle.capacity) > 0)
      .map((vehicle) => ({
        id: vehicle.id,
        registrationNumber: vehicle.registration_number,
        displayName: vehicle.display_name,
        capacity: vehicle.capacity,
        officeSeats: defaultOfficeSeats(vehicle.office_seats, seatLabels(asSeatLayout(vehicle.seat_layout))).length,
      })),
    departures,
  });
}

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageTrips");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const routeId = typeof body.routeId === "string" ? body.routeId.trim() : "";
  const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId.trim() : "";
  const departureTime = parseDepartureTime(body.departureTime);
  const date = validateTravelDate(body.travelDate);
  if (!routeId || !vehicleId) return jsonError("routeId and vehicleId are required", 400);
  if (!departureTime) return jsonError("departureTime must be HH:MM", 400);
  if (!date.ok) return jsonError(date.error, 400);

  // Both must be the caller's own; anything else looks like a missing row.
  const [{ data: route }, { data: vehicle }] = await Promise.all([
    supabaseAdmin.from("routes").select("id, status").eq("id", routeId).eq("operator_id", auth.operatorId).maybeSingle(),
    supabaseAdmin
      .from("vehicles")
      .select("id, status, capacity, service_type, seat_layout, office_seats")
      .eq("id", vehicleId)
      .eq("operator_id", auth.operatorId)
      .maybeSingle(),
  ]);
  if (!route) return jsonError("Route not found", 404);
  if (!vehicle) return jsonError("Vehicle not found", 404);
  if (route.status !== "active") return jsonError("This route is not active", 409);
  if (vehicle.status !== "active" || vehicle.service_type !== "intercity") {
    return jsonError("Only an active intercity bus can be scheduled", 409);
  }
  const capacity = Number(vehicle.capacity);
  if (!Number.isInteger(capacity) || capacity <= 0) return jsonError("Set this bus's seat count first", 409);

  // One bus can't run two trips at the same date and time.
  const { data: sameTimeTrips } = await supabaseAdmin
    .from("route_departures")
    .select("id")
    .eq("travel_date", date.date)
    .eq("departure_time", departureTime)
    .neq("status", "cancelled");
  const sameTimeIds = (sameTimeTrips ?? []).map((row) => String(row.id));
  if (sameTimeIds.length) {
    const { data: clash } = await supabaseAdmin
      .from("departure_vehicles")
      .select("departure_id")
      .eq("vehicle_id", vehicleId)
      .in("departure_id", sameTimeIds)
      .limit(1);
    if (clash && clash.length) return jsonError("This bus is already scheduled at that date and time", 409);
  }

  const { data: departure, error: insertError } = await supabaseAdmin
    .from("route_departures")
    .insert({
      route_id: routeId,
      travel_date: date.date,
      departure_time: departureTime,
      capacity,
      status: "published",
      created_by: auth.user.id,
    })
    .select("id, travel_date, departure_time, capacity, status")
    .single();
  if (insertError || !departure) {
    // route_departures_unique_slot: same route, date and time.
    if (insertError?.code === "23505") return jsonError("There is already a trip on this route at that date and time", 409);
    return jsonError("Unable to schedule trip", 500);
  }

  const { error: linkError } = await supabaseAdmin
    .from("departure_vehicles")
    .insert({ departure_id: departure.id, vehicle_id: vehicleId, operator_id: auth.operatorId, created_by: auth.user.id });
  if (linkError) {
    // Never leave a trip without its bus.
    await supabaseAdmin.from("route_departures").delete().eq("id", departure.id);
    return jsonError("Unable to schedule trip", 500);
  }

  if (!(await keepDefaultSeats({ departureIds: [String(departure.id)], vehicle, operatorId: auth.operatorId, userId: auth.user.id }))) {
    await supabaseAdmin.from("route_departures").delete().eq("id", departure.id);
    return jsonError("Unable to schedule trip", 500);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "operator_schedule_departure",
    entity_type: "route_departure",
    entity_id: departure.id,
    operator_id: auth.operatorId,
    new_value: { ...departure, vehicle_id: vehicleId, route_id: routeId },
    metadata: { staffRole: auth.staffRole },
  });

  return NextResponse.json({ success: true, departure });
}
