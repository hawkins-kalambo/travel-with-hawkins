import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { parseOperatorRoute } from "@/lib/routeStops";
import { loadStops, replaceStops, routeFields, ROUTE_COLUMNS, toOperatorRoute, type RouteRow } from "@/lib/operatorRoutes";

// An operator's own town-to-town routes. New routes start inactive and go on
// sale only once the admin approves them (app/api/admin/route-reviews).

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { data, error } = await supabaseAdmin
    .from("routes")
    .select(ROUTE_COLUMNS)
    .eq("operator_id", auth.operatorId)
    .eq("route_type", "general")
    .order("created_at", { ascending: true });
  if (error) return jsonError("Unable to load routes", 500);

  const rows = (data ?? []) as RouteRow[];
  const stops = await loadStops(rows.map((r) => r.id));
  return NextResponse.json({ success: true, routes: rows.map((row) => toOperatorRoute(row, stops)) });
}

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageRoutes");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  if (auth.operatorStatus !== "active") return jsonError("Your company must be approved before you add routes", 403);

  const { data: approval } = await supabaseAdmin
    .from("service_approvals")
    .select("status")
    .eq("operator_id", auth.operatorId)
    .eq("service_type", "intercity")
    .maybeSingle();
  if (approval?.status !== "approved") return jsonError("Your bus service must be approved before you add routes", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = parseOperatorRoute(body);
  if (!parsed.ok) return jsonError(parsed.error, 400);
  const submit = body.submit === true;
  const now = new Date().toISOString();

  const { data: created, error } = await supabaseAdmin
    .from("routes")
    .insert({
      ...routeFields(parsed.route),
      operator_id: auth.operatorId,
      route_type: "general",
      direction: "general",
      status: "inactive",
      review_status: submit ? "submitted" : "draft",
      submitted_at: submit ? now : null,
      commission_amount: 0,
      commission_type: "fixed",
    })
    .select(ROUTE_COLUMNS)
    .single();
  if (error || !created) {
    if (error?.code === "23505") return jsonError(`You already have a ${parsed.route.origin} to ${parsed.route.destination} route`, 409);
    return jsonError("Unable to save the route", 500);
  }

  const stopError = await replaceStops(created.id, parsed.route.stops);
  if (stopError) {
    // Never leave a route without its stops.
    await supabaseAdmin.from("routes").delete().eq("id", created.id);
    return jsonError("Unable to save the route's stops", 500);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: submit ? "operator_submit_route" : "operator_draft_route",
    entity_type: "route",
    entity_id: created.id,
    operator_id: auth.operatorId,
    new_value: { ...parsed.route },
    metadata: { staffRole: auth.staffRole },
  });

  const stops = await loadStops([created.id]);
  return NextResponse.json({ success: true, route: toOperatorRoute(created as RouteRow, stops) }, { status: 201 });
}
