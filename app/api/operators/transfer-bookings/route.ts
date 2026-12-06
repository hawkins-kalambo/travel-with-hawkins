import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { commissionSplit } from "@/lib/visitorPlaces";
import { partnerRespondBy } from "@/lib/visitorBooking";
import { notifyVisitorTransferAccepted, notifyVisitorTransferNeedsAction } from "@/lib/visitorTransferNotifications";

// Visitor transfers, partner side: paid bookings waiting for this partner
// to accept (assigning a driver + vehicle) or decline.

const BOOKING_SELECT =
  "booking_id, name, phone, email, destination, pickup, location, seats, bags, fare, fare_status, fare_paid_at, status, pickup_at, flight_number, traveller_country, traveller_notes, partner_status, partner_responded_at, partner_decline_reason, assigned_driver_id, assigned_vehicle_id, platform_commission_percent, platform_commission_amount, taxi_fare_id";

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
  const [bookingsRes, driversRes, vehiclesRes] = await Promise.all([
    supabaseAdmin
      .from("bookings")
      .select(BOOKING_SELECT)
      .eq("operator_id", auth.operatorId)
      .eq("payment_mode", "full_upfront")
      .in("fare_status", ["paid", "refunded"])
      .gte("pickup_at", since)
      .order("pickup_at", { ascending: true })
      .limit(200),
    supabaseAdmin.from("drivers").select("id, full_name, phone, status").eq("operator_id", auth.operatorId).eq("status", "verified").order("full_name"),
    supabaseAdmin
      .from("vehicles")
      .select("id, registration_number, display_name, make, model, capacity, status")
      .eq("operator_id", auth.operatorId)
      .eq("status", "active")
      .order("registration_number"),
  ]);
  if (bookingsRes.error) return jsonError("Unable to load visitor bookings", 500);

  const fareVehicleIds = new Map<string, string | null>();
  const fareIds = [...new Set((bookingsRes.data ?? []).map((row) => row.taxi_fare_id).filter((id): id is string => Boolean(id)))];
  if (fareIds.length) {
    const { data: fares } = await supabaseAdmin.from("taxi_fares").select("id, vehicle_id").in("id", fareIds);
    for (const fare of fares ?? []) fareVehicleIds.set(String(fare.id), (fare.vehicle_id as string | null) ?? null);
  }

  return NextResponse.json({
    success: true,
    bookings: (bookingsRes.data ?? []).map((row) => {
      const price = Number(row.fare) || 0;
      const commission = row.platform_commission_amount ?? commissionSplit(price, Number(row.platform_commission_percent ?? 10)).commission;
      return {
        bookingId: row.booking_id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        trip: String(row.destination).replace(" - ", " → "),
        pickup: row.pickup,
        details: row.location && row.location !== "Visitor transfer" ? row.location : null,
        passengers: row.seats,
        bags: row.bags,
        pickupAt: row.pickup_at,
        flightNumber: row.flight_number,
        country: row.traveller_country,
        notes: row.traveller_notes,
        price,
        yourShare: price - Number(commission),
        partnerStatus: row.partner_status,
        respondBy: row.pickup_at && row.fare_paid_at ? partnerRespondBy(row.fare_paid_at, row.pickup_at).toISOString() : null,
        refunded: row.fare_status === "refunded",
        assignedDriverId: row.assigned_driver_id,
        assignedVehicleId: row.assigned_vehicle_id,
        suggestedVehicleId: row.taxi_fare_id ? fareVehicleIds.get(String(row.taxi_fare_id)) ?? null : null,
      };
    }),
    drivers: (driversRes.data ?? []).map((driver) => ({ id: driver.id, name: driver.full_name, phone: driver.phone })),
    vehicles: (vehiclesRes.data ?? []).map((vehicle) => ({
      id: vehicle.id,
      name: vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || vehicle.registration_number,
      registration: vehicle.registration_number,
      capacity: vehicle.capacity,
    })),
  });
}

// { bookingId, action: "accept", driverId, vehicleId } or
// { bookingId, action: "decline", reason }
export async function PATCH(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
  const action = body.action;
  if (!bookingId) return jsonError("bookingId is required", 400);
  if (action !== "accept" && action !== "decline") return jsonError("action must be accept or decline", 400);

  const { data: booking, error } = await supabaseAdmin
    .from("bookings")
    .select("booking_id, operator_id, payment_mode, fare_status, partner_status, pickup_at, seats, status")
    .eq("booking_id", bookingId)
    .eq("operator_id", auth.operatorId)
    .maybeSingle();
  if (error) return jsonError("Unable to load booking", 500);
  if (!booking || booking.payment_mode !== "full_upfront") return jsonError("Booking not found", 404);
  if (booking.fare_status !== "paid") return jsonError("This booking isn't paid", 409);
  if (booking.status === "Cancelled") return jsonError("This booking was cancelled", 409);
  if (booking.pickup_at && new Date(booking.pickup_at).getTime() < Date.now()) return jsonError("The pickup time has passed", 409);

  if (action === "decline") {
    if (booking.partner_status !== "pending" && booking.partner_status !== "accepted") return jsonError("This booking can't be declined now", 409);
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
    if (reason.length < 5) return jsonError("Please give a short reason", 400);
    const { error: updateError } = await supabaseAdmin
      .from("bookings")
      .update({
        partner_status: "declined",
        partner_responded_at: new Date().toISOString(),
        partner_decline_reason: reason,
        assigned_driver_id: null,
        assigned_vehicle_id: null,
      })
      .eq("booking_id", bookingId)
      .eq("operator_id", auth.operatorId);
    if (updateError) return jsonError("Unable to decline", 500);
    await supabaseAdmin.from("audit_logs").insert({
      actor_user_id: auth.user.id,
      actor_role: "operator_staff",
      action: "decline_visitor_transfer",
      entity_type: "booking",
      entity_id: bookingId,
      operator_id: auth.operatorId,
      new_value: { reason },
    });
    await notifyVisitorTransferNeedsAction(bookingId, "declined");
    return NextResponse.json({ success: true });
  }

  // Accept (or change the driver/vehicle of an accepted booking).
  if (booking.partner_status !== "pending" && booking.partner_status !== "accepted") return jsonError("This booking can't be accepted now", 409);
  const driverId = typeof body.driverId === "string" ? body.driverId.trim() : "";
  const vehicleId = typeof body.vehicleId === "string" ? body.vehicleId.trim() : "";
  if (!driverId || !vehicleId) return jsonError("Choose the driver and the vehicle", 400);

  const [{ data: driver }, { data: vehicle }] = await Promise.all([
    supabaseAdmin.from("drivers").select("id, full_name, phone, status").eq("id", driverId).eq("operator_id", auth.operatorId).maybeSingle(),
    supabaseAdmin
      .from("vehicles")
      .select("id, display_name, make, model, registration_number, capacity, status")
      .eq("id", vehicleId)
      .eq("operator_id", auth.operatorId)
      .maybeSingle(),
  ]);
  if (!driver || driver.status !== "verified") return jsonError("Choose one of your verified drivers", 409);
  if (!vehicle || vehicle.status !== "active") return jsonError("Choose one of your verified vehicles", 409);
  const capacity = Number(vehicle.capacity);
  if (Number.isInteger(capacity) && capacity > 0 && Number(booking.seats) > capacity) {
    return jsonError(`That vehicle only seats ${capacity}; this booking has ${booking.seats} passengers`, 409);
  }

  const firstAcceptance = booking.partner_status === "pending";
  const { error: updateError } = await supabaseAdmin
    .from("bookings")
    .update({
      partner_status: "accepted",
      partner_responded_at: new Date().toISOString(),
      partner_decline_reason: null,
      assigned_driver_id: driver.id,
      assigned_vehicle_id: vehicle.id,
      status: "Confirmed",
    })
    .eq("booking_id", bookingId)
    .eq("operator_id", auth.operatorId);
  if (updateError) return jsonError("Unable to accept", 500);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: firstAcceptance ? "accept_visitor_transfer" : "reassign_visitor_transfer_driver",
    entity_type: "booking",
    entity_id: bookingId,
    operator_id: auth.operatorId,
    new_value: { driver_id: driver.id, vehicle_id: vehicle.id },
  });

  await notifyVisitorTransferAccepted(
    bookingId,
    { name: String(driver.full_name), phone: (driver.phone as string | null) ?? null },
    {
      name: String(vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "Vehicle"),
      registration: (vehicle.registration_number as string | null) ?? null,
    }
  );
  return NextResponse.json({ success: true });
}
