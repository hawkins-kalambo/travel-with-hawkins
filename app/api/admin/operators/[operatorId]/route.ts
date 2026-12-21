import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { buildOperatorOverview } from "@/lib/operatorOverview";
import { loadStops, ROUTE_COLUMNS, toOperatorRoute, type RouteRow } from "@/lib/operatorRoutes";
import { countUnread, loadConversation } from "@/lib/operatorMessages";
import { signOperatorImages } from "@/lib/operatorMedia";

type Context = { params: Promise<{ operatorId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/admin/operators/<id> — everything the admin's page for one
// operator shows on its first tab and the routes, timetable, bookings and
// team tabs. Buses, documents and messages come from their own endpoints.
export async function GET(request: NextRequest, context: Context) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const { operatorId } = await context.params;
  if (!UUID.test(operatorId)) return jsonError("Operator not found", 404);

  const { data: operator, error } = await supabaseAdmin
    .from("operators")
    .select("id, display_name, legal_name, is_individual, contact_name, contact_email, contact_phone, status, application_status, commission_percent, created_at, approved_at, suspended_at, suspension_reason, paychangu_connect_status, notes, logo_path, logo_status, show_on_homepage")
    .eq("id", operatorId)
    .maybeSingle();
  if (error) return jsonError("Unable to load the operator", 500);
  if (!operator) return jsonError("Operator not found", 404);

  const [services, overview, routeRows, bookings, members, conversation] = await Promise.all([
    supabaseAdmin.from("service_approvals").select("id, service_type, status, notes, created_at").eq("operator_id", operatorId),
    buildOperatorOverview(operatorId, String(operator.status), 10),
    supabaseAdmin.from("routes").select(`${ROUTE_COLUMNS}, route_type`).eq("operator_id", operatorId).order("created_at", { ascending: true }),
    supabaseAdmin
      .from("bookings")
      .select("booking_id, name, phone, destination, travel_date, seats, status, booking_fee_status, fare_status, fare, pickup, created_at")
      .eq("operator_id", operatorId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabaseAdmin.from("operator_memberships").select("id, user_id, staff_role, status, created_at").eq("operator_id", operatorId).order("created_at", { ascending: true }),
    loadConversation(operatorId),
  ]);

  const logoUrl = operator.logo_path ? (await signOperatorImages([String(operator.logo_path)])).get(String(operator.logo_path)) ?? null : null;
  const rows = (routeRows.data ?? []) as (RouteRow & { route_type: string })[];
  const stops = await loadStops(rows.map((r) => r.id));
  const routes = rows.map((r) => ({ ...toOperatorRoute(r, stops.filter((s) => s.route_id === r.id)), routeType: r.route_type }));

  const userIds = (members.data ?? []).map((m) => m.user_id);
  const { data: profiles } = userIds.length
    ? await supabaseAdmin.from("profiles").select("id, full_name, email, phone").in("id", userIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null; phone: string | null }[] };
  const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));

  return NextResponse.json(
    {
      success: true,
      operator: { ...operator, logo_path: undefined, logoUrl },
      services: services.data ?? [],
      overview,
      routes,
      bookings: bookings.data ?? [],
      team: (members.data ?? []).map((m) => ({
        id: m.id,
        role: m.staff_role,
        status: m.status,
        name: profileById.get(m.user_id)?.full_name ?? null,
        email: profileById.get(m.user_id)?.email ?? null,
        phone: profileById.get(m.user_id)?.phone ?? null,
      })),
      unreadMessages: conversation ? await countUnread(operatorId, "admin", conversation.admin_last_read_at) : 0,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
