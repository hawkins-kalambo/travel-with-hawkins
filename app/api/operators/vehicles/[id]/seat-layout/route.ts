import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { holdsSeat } from "@/lib/seatAvailability";
import { asSeatLayout, movedReservedSeats, parseSeatLayout, seatCount, seatLabels, type SeatLayout } from "@/lib/seatLayout";

// How the seats in one of the operator's buses are arranged.
//   GET  -> { layout | null, reservedSeats: string[] }
//   PUT  { layout } -> saves it; the bus's seat count becomes the number of
//        seats, and so does every upcoming trip on this bus.
// A layout can't move or remove a seat already sold on an upcoming trip.

type Auth = Extract<Awaited<ReturnType<typeof requireOperatorUser>>, { authorized: true }>;

async function loadBus(auth: Auth, id: string) {
  const { data, error } = await supabaseAdmin
    .from("vehicles")
    .select("id, operator_id, service_type, status, capacity, seat_layout")
    .eq("id", id)
    .eq("operator_id", auth.operatorId)
    .maybeSingle();
  return { bus: data as Record<string, unknown> | null, error };
}

/** Upcoming trips on this bus and the seat numbers people hold on them. */
async function upcoming(vehicleId: string): Promise<{ departureIds: string[]; reserved: Set<string> } | null> {
  const { data: links, error } = await supabaseAdmin.from("departure_vehicles").select("departure_id").eq("vehicle_id", vehicleId);
  if (error) return null;
  const linked = (links ?? []).map((l) => String(l.departure_id));
  if (!linked.length) return { departureIds: [], reserved: new Set() };

  const { data: trips, error: tripError } = await supabaseAdmin
    .from("route_departures")
    .select("id")
    .in("id", linked)
    .gte("travel_date", malawiToday())
    .neq("status", "cancelled");
  if (tripError) return null;
  const departureIds = (trips ?? []).map((t) => String(t.id));
  if (!departureIds.length) return { departureIds, reserved: new Set() };

  const { data: seats, error: seatError } = await supabaseAdmin
    .from("booking_seats")
    .select("booking_id, departure_id, seat_label")
    .in("departure_id", departureIds);
  if (seatError) return null;
  const bookingIds = Array.from(new Set((seats ?? []).map((s) => String(s.booking_id))));
  const { data: bookings, error: bookingError } = bookingIds.length
    ? await supabaseAdmin.from("bookings").select("id, departure_id, status, booking_fee_status, booking_expires_at").in("id", bookingIds)
    : { data: [], error: null };
  if (bookingError) return null;

  const live = new Map(
    (bookings ?? [])
      .filter((b) =>
        holdsSeat({ status: b.status as string | null, bookingFeeStatus: b.booking_fee_status as string | null, bookingExpiresAt: b.booking_expires_at as string | null })
      )
      .map((b) => [String(b.id), String(b.departure_id)])
  );
  const reserved = new Set(
    (seats ?? []).filter((s) => live.get(String(s.booking_id)) === String(s.departure_id)).map((s) => String(s.seat_label))
  );
  const { data: office, error: officeError } = await supabaseAdmin.from("office_seats").select("seat_label").in("departure_id", departureIds).eq("kind", "sold");
  if (officeError) return null;
  for (const seat of office ?? []) if (seat.seat_label) reserved.add(String(seat.seat_label));
  return { departureIds, reserved };
}

const sortSeats = (labels: Iterable<string>) => [...labels].sort((a, b) => Number(a) - Number(b));

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageVehicles");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;
  const { bus, error } = await loadBus(auth, id);
  if (error) return jsonError("Unable to load the bus", 500);
  if (!bus) return jsonError("Bus not found", 404);
  const trips = await upcoming(id);
  if (!trips) return jsonError("Unable to load the bus", 500);

  return NextResponse.json({ success: true, layout: asSeatLayout(bus.seat_layout), reservedSeats: sortSeats(trips.reserved) });
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageVehicles");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;
  const { bus, error } = await loadBus(auth, id);
  if (error) return jsonError("Unable to load the bus", 500);
  if (!bus) return jsonError("Bus not found", 404);
  if (bus.service_type !== "intercity") return jsonError("Seat layouts are for buses", 409);
  if (bus.status === "retired") return jsonError("This bus is retired", 409);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseSeatLayout(body.layout);
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const layout: SeatLayout = parsed.layout;
  const seats = seatCount(layout);

  const trips = await upcoming(id);
  if (!trips) return jsonError("Unable to save the layout", 500);
  const moved = movedReservedSeats(asSeatLayout(bus.seat_layout), layout, trips.reserved);
  if (moved.length) {
    return jsonError(
      `Seat ${moved.join(", ")} ${moved.length === 1 ? "is" : "are"} already booked on an upcoming trip, so ${moved.length === 1 ? "it" : "they"} must stay where ${moved.length === 1 ? "it is" : "they are"}. You can add seats or change other seats.`,
      409
    );
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("vehicles")
    .update({ seat_layout: layout, capacity: seats })
    .eq("id", id)
    .eq("operator_id", auth.operatorId)
    .select("id, capacity, seat_layout")
    .maybeSingle();
  if (updateError || !updated) return jsonError("Unable to save the layout", 500);

  // Upcoming trips on this bus sell exactly the seats it has.
  if (trips.departureIds.length) {
    await supabaseAdmin.from("route_departures").update({ capacity: seats }).in("id", trips.departureIds);
    // A seat kept for the office that is no longer in the bus is not kept.
    const { data: kept } = await supabaseAdmin.from("office_seats").select("id, seat_label").in("departure_id", trips.departureIds).eq("kind", "kept");
    const onBus = new Set(seatLabels(layout));
    const lost = (kept ?? []).filter((seat) => seat.seat_label && !onBus.has(String(seat.seat_label))).map((seat) => seat.id);
    if (lost.length) await supabaseAdmin.from("office_seats").delete().in("id", lost);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "operator_seat_layout_saved",
    entity_type: "vehicle",
    entity_id: id,
    operator_id: auth.operatorId,
    previous_value: { capacity: bus.capacity },
    new_value: { capacity: seats, rows: layout.rows.length },
    metadata: { staffRole: auth.staffRole, upcomingTrips: trips.departureIds.length },
  });

  return NextResponse.json({ success: true, layout, capacity: seats, upcomingTrips: trips.departureIds.length });
}
