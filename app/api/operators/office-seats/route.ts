import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { mayUseOfficeSeats } from "@/lib/operatorPermissions";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { holdProblem, newOfficeCode, parseHold } from "@/lib/officeSeats";

// Seats sold or kept at the bus company's office.
//   POST   { departureId, kind, seats | count, name, phone, ... } -> holds them
//   DELETE { departureId, ids }                                   -> back on sale
// hold_office_seats() locks the trip the way an online booking does, so the
// office and the website can never both get the same seat.

export async function POST(request: NextRequest) {
  const auth = await requireOperatorUser(request, NextResponse.next());
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  if (!mayUseOfficeSeats(auth.staffRole)) return jsonError("Your role can't change seats", 403);

  const parsed = parseHold(await request.json().catch(() => null));
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const { hold } = parsed;
  const code = hold.kind === "sold" ? newOfficeCode(randomBytes) : null;

  if (hold.boardingStopId) {
    // Only a stop of this trip's own route.
    const { data: trip } = await supabaseAdmin.from("route_departures").select("route_id").eq("id", hold.departureId).maybeSingle();
    const { data: stop } = trip ? await supabaseAdmin.from("route_stops").select("id").eq("id", hold.boardingStopId).eq("route_id", trip.route_id).maybeSingle() : { data: null };
    if (!stop) return jsonError("Choose where the passenger gets on", 400);
  }

  const { data, error } = await supabaseAdmin.rpc("hold_office_seats", {
    p_departure_id: hold.departureId,
    p_operator_id: auth.operatorId,
    p_kind: hold.kind,
    p_seat_labels: hold.seats.length ? hold.seats : null,
    p_seats: hold.count,
    p_sale_code: code,
    p_name: hold.name,
    p_phone: hold.phone,
    p_boarding_stop_id: hold.boardingStopId,
    p_gets_off: hold.getsOff,
    p_to_pay: hold.toPay,
    p_created_by: auth.user.id,
  });
  if (error) {
    logError("hold_office_seats failed", { operatorId: auth.operatorId, error: error.message });
    return jsonError("We could not hold the seat. Try again.", 500);
  }
  const result = (Array.isArray(data) ? data[0] : data) as { outcome?: string; reason?: string | null; seat_labels?: string[] | null } | undefined;
  if (result?.outcome !== "held") return jsonError(holdProblem(result?.reason, result?.seat_labels), result?.reason === "not_found" ? 404 : 409);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: hold.kind === "sold" ? "operator_office_seat_sold" : "operator_office_seat_kept",
    entity_type: "route_departure",
    entity_id: hold.departureId,
    operator_id: auth.operatorId,
    new_value: { seats: hold.seats.length ? hold.seats : hold.count, code },
    metadata: { staffRole: auth.staffRole },
  });
  return NextResponse.json({ success: true, code });
}

export async function DELETE(request: NextRequest) {
  const auth = await requireOperatorUser(request, NextResponse.next());
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  if (!mayUseOfficeSeats(auth.staffRole)) return jsonError("Your role can't change seats", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const departureId = typeof body.departureId === "string" ? body.departureId.trim() : "";
  const ids = Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === "string").slice(0, 80) : [];
  if (!departureId || !ids.length) return jsonError("Choose at least one seat", 400);

  // Someone already on the bus keeps their seat. The company's own id is in
  // the filter, so another company's seat is simply not found.
  const { data, error } = await supabaseAdmin
    .from("office_seats")
    .delete()
    .eq("departure_id", departureId)
    .eq("operator_id", auth.operatorId)
    .in("id", ids)
    .is("boarded_at", null)
    .select("id, seat_label, kind, sale_code");
  if (error) return jsonError("We could not free the seat. Try again.", 500);
  if (!data?.length) return jsonError("That seat is free already, or the passenger is on the bus.", 409);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "operator_office_seat_freed",
    entity_type: "route_departure",
    entity_id: departureId,
    operator_id: auth.operatorId,
    previous_value: { seats: data.map((row) => ({ seat: row.seat_label, kind: row.kind, code: row.sale_code })) },
    metadata: { staffRole: auth.staffRole },
  });
  return NextResponse.json({ success: true, freed: data.length });
}
