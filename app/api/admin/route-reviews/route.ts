import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadStops, replaceStops, ROUTE_COLUMNS, toOperatorRoute, type RouteRow } from "@/lib/operatorRoutes";
import { notifyOperatorOfRouteReview } from "@/lib/operatorNotifications";

// The admin's review queue for operator routes: new routes sent for review,
// and fare changes on live routes. Approve, or send back with a note.

/** What is waiting: a whole route, new stops and prices on a live one, or only a new fare. */
function reviewKind(route: RouteRow): "route" | "stops" | "fare" {
  if (route.review_status === "submitted") return "route";
  if (route.pending_stops) return "stops";
  return route.pending_fare !== null && route.pending_fare !== undefined ? "fare" : "route";
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const { data, error } = await supabaseAdmin
    .from("routes")
    .select(`${ROUTE_COLUMNS}, operator:operators(id, display_name)`)
    .eq("route_type", "general")
    .or("review_status.eq.submitted,pending_fare.not.is.null,pending_stops.not.is.null")
    .order("submitted_at", { ascending: true });
  if (error) return jsonError("Unable to load routes to review", 500);

  const rows = (data ?? []) as unknown as (RouteRow & { operator: { id: string; display_name: string } | null })[];
  const stops = await loadStops(rows.map((r) => r.id));
  return NextResponse.json({
    success: true,
    reviews: rows.map((row) => ({
      ...toOperatorRoute(row, stops),
      operator: row.operator ? { id: row.operator.id, name: row.operator.display_name } : null,
      kind: reviewKind(row),
    })),
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const routeId = typeof body.routeId === "string" ? body.routeId : "";
  const decision = body.decision === "approve" ? "approve" : body.decision === "changes" ? "changes" : null;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 600) : "";
  if (!routeId || !decision) return jsonError("routeId and decision (approve | changes) are required", 400);
  if (decision === "changes" && note.length < 3) return jsonError("Say what the operator needs to change", 400);

  const { data: existing } = await supabaseAdmin.from("routes").select(ROUTE_COLUMNS).eq("id", routeId).maybeSingle();
  const route = existing as RouteRow | null;
  if (!route || !route.operator_id) return jsonError("Route not found", 404);

  const kind = reviewKind(route);
  if (route.review_status !== "submitted" && route.pending_fare === null && !route.pending_stops) return jsonError("This route has nothing waiting for review", 409);

  const now = new Date().toISOString();
  let update: Record<string, unknown>;
  if (kind === "route") {
    if (decision === "approve") {
      const { count } = await supabaseAdmin.from("route_stops").select("id", { count: "exact", head: true }).eq("route_id", routeId);
      if (!count) return jsonError("This route has no boarding stops yet", 409);
    }
    update = decision === "approve"
      ? { status: "active", review_status: "approved", review_note: null, reviewed_at: now, reviewed_by: auth.user.id }
      : { review_status: "changes_requested", review_note: note, reviewed_at: now, reviewed_by: auth.user.id };
  } else if (kind === "stops" && route.pending_stops) {
    if (decision === "approve") {
      const { stops, fare, arrivalMinutes } = route.pending_stops;
      const stopError = await replaceStops(routeId, stops, { fare, arrivalMinutes });
      if (stopError) return jsonError("Unable to put the new stops on sale", 500);
    }
    update = decision === "approve"
      ? { pending_stops: null, review_note: null, reviewed_at: now, reviewed_by: auth.user.id }
      : { pending_stops: null, review_note: note, reviewed_at: now, reviewed_by: auth.user.id };
  } else {
    update = decision === "approve"
      ? { fare: route.pending_fare, pending_fare: null, review_note: null, reviewed_at: now, reviewed_by: auth.user.id }
      : { pending_fare: null, review_note: note, reviewed_at: now, reviewed_by: auth.user.id };
  }

  const { error } = await supabaseAdmin.from("routes").update(update).eq("id", routeId);
  if (error) return jsonError("Unable to save the review", 500);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "admin",
    action: decision === "approve" ? `approve_operator_${kind}` : `request_${kind}_changes`,
    entity_type: "route",
    entity_id: routeId,
    operator_id: route.operator_id,
    previous_value: route,
    new_value: update,
  });

  await notifyOperatorOfRouteReview(route.operator_id, {
    routeLabel: `${route.origin_district} to ${route.destination_district ?? ""}`,
    approved: decision === "approve",
    kind,
    note: decision === "changes" ? note : null,
    routeId: route.id,
  });

  return NextResponse.json({ success: true });
}
