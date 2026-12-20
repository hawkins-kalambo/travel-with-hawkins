import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { operatorCanEditRoute, parseOperatorRoute } from "@/lib/routeStops";
import { loadStops, replaceStops, routeFields, ROUTE_COLUMNS, toOperatorRoute, type RouteRow } from "@/lib/operatorRoutes";

// Edit, send for review, or (on a live route) propose a new fare.
//   { ...route, submit?: boolean }  -> edit a draft or sent-back route
//   { pendingFare: number }          -> ask to change a live route's fare

type Context = { params: Promise<{ id: string }> };

async function loadOwnRoute(id: string, operatorId: string): Promise<RouteRow | null> {
  const { data } = await supabaseAdmin
    .from("routes")
    .select(ROUTE_COLUMNS)
    .eq("id", id)
    .eq("operator_id", operatorId)
    .eq("route_type", "general")
    .maybeSingle();
  return (data as RouteRow | null) ?? null;
}

export async function PATCH(request: NextRequest, context: Context) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageRoutes");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const { id } = await context.params;

  const existing = await loadOwnRoute(id, auth.operatorId);
  if (!existing) return jsonError("Route not found", 404);
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const now = new Date().toISOString();

  // A live route: only its fare can change, and only through a review.
  if (!operatorCanEditRoute(existing.review_status, existing.status === "active")) {
    if (body.pendingFare === null) {
      const { error } = await supabaseAdmin.from("routes").update({ pending_fare: null }).eq("id", id);
      if (error) return jsonError("Unable to withdraw the fare change", 500);
    } else {
      const fare = Number(body.pendingFare);
      if (!Number.isInteger(fare) || fare < 100 || fare > 5_000_000) return jsonError("Enter the new fare per seat in MWK", 400);
      if (fare === existing.fare) return jsonError("That is already the fare", 400);
      const { error } = await supabaseAdmin.from("routes").update({ pending_fare: fare, submitted_at: now }).eq("id", id);
      if (error) return jsonError("Unable to send the fare change", 500);
    }
  } else {
    const parsed = parseOperatorRoute(body);
    if (!parsed.ok) return jsonError(parsed.error, 400);
    const submit = body.submit === true;
    const { error } = await supabaseAdmin
      .from("routes")
      .update({
        ...routeFields(parsed.route),
        // An approved route that is not on sale goes back to draft when edited,
        // so a change never skips review.
        review_status: submit ? "submitted" : existing.review_status === "approved" ? "draft" : existing.review_status,
        submitted_at: submit ? now : existing.submitted_at,
      })
      .eq("id", id);
    if (error) {
      if (error.code === "23505") return jsonError(`You already have a ${parsed.route.origin} to ${parsed.route.destination} route`, 409);
      return jsonError("Unable to save the route", 500);
    }
    const stopError = await replaceStops(id, parsed.route.stops);
    if (stopError) return jsonError("Unable to save the route's stops", 500);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "operator_update_route",
    entity_type: "route",
    entity_id: id,
    operator_id: auth.operatorId,
    previous_value: existing,
    new_value: body,
    metadata: { staffRole: auth.staffRole },
  });

  const updated = await loadOwnRoute(id, auth.operatorId);
  const stops = await loadStops([id]);
  return NextResponse.json({ success: true, route: updated ? toOperatorRoute(updated, stops) : null });
}

export async function DELETE(request: NextRequest, context: Context) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageRoutes");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const { id } = await context.params;

  const existing = await loadOwnRoute(id, auth.operatorId);
  if (!existing) return jsonError("Route not found", 404);
  if (existing.review_status === "approved") return jsonError("A live route can't be deleted. Ask Travel with Hawkins to pause it.", 409);

  const { error } = await supabaseAdmin.from("routes").delete().eq("id", id);
  if (error) return jsonError(error.code === "23503" ? "This route has trips or bookings and can't be deleted" : "Unable to delete the route", error.code === "23503" ? 409 : 500);
  return NextResponse.json({ success: true });
}
