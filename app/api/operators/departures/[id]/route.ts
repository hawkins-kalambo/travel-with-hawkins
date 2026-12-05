import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { checkDepartureOwnership } from "@/lib/operatorDepartures";
import { countReservedSeats } from "@/lib/seatAvailability";
import { nextDepartureStatus, parseDepartureAction } from "@/lib/departureSchedule";

// D10: stop sales, reopen sales, or cancel one of the operator's own trips.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageTrips");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = parseDepartureAction(body.action);
  if (!action) return jsonError("action must be stop, reopen or cancel", 400);

  const ownership = await checkDepartureOwnership(id, auth.operatorId);
  if (ownership === "error") return jsonError("Unable to load trip", 500);
  if (ownership === "not_found") return jsonError("Trip not found", 404);

  const [{ data: departure }, { data: bookings }] = await Promise.all([
    supabaseAdmin.from("route_departures").select("id, status").eq("id", id).maybeSingle(),
    supabaseAdmin.from("bookings").select("seats, status, booking_fee_status, booking_expires_at").eq("departure_id", id),
  ]);
  if (!departure) return jsonError("Trip not found", 404);

  const held = countReservedSeats(
    (bookings ?? []).map((row) => ({
      seats: row.seats as number | null,
      status: row.status as string | null,
      bookingFeeStatus: row.booking_fee_status as string | null,
      bookingExpiresAt: row.booking_expires_at as string | null,
    }))
  );
  const next = nextDepartureStatus(String(departure.status), action, held);
  if (!next.ok) return jsonError(next.error, 409);

  const { data: updated, error } = await supabaseAdmin
    .from("route_departures")
    .update({ status: next.status })
    .eq("id", id)
    .eq("status", departure.status)
    .select("id, status")
    .maybeSingle();
  if (error) return jsonError("Unable to update trip", 500);
  if (!updated) return jsonError("This trip changed meanwhile — refresh and try again", 409);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: `operator_departure_${action}`,
    entity_type: "route_departure",
    entity_id: id,
    operator_id: auth.operatorId,
    previous_value: { status: departure.status },
    new_value: { status: next.status },
    metadata: { staffRole: auth.staffRole, seatsHeld: held },
  });

  return NextResponse.json({ success: true, departure: updated });
}
