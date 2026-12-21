import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { REQUEST_STATUSES, type RequestStatus } from "@/lib/serviceRequests";

// Admin: customer requests for taxis, airport rides, car hire and tours.
//   GET ?status=new|contacted|booked|closed|open (default open = new + contacted)
//   PATCH { id, status?, note? }
const COLUMNS =
  "id, reference, service, source, name, phone, email, pickup, destination, travel_date, travel_time, as_soon_as_possible, passengers, bags, flight_number, days, with_driver, details, whatsapp_conversation_id, status, admin_note, handled_at, created_at, updated_at";

const isStatus = (v: unknown): v is RequestStatus => typeof v === "string" && (REQUEST_STATUSES as readonly string[]).includes(v);

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const status = new URL(request.url).searchParams.get("status") ?? "open";
  let query = supabaseAdmin.from("service_requests").select(COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (status === "open") query = query.in("status", ["new", "contacted"]);
  else if (isStatus(status)) query = query.eq("status", status);
  else if (status !== "all") return jsonError("Unknown status", 400);

  const [{ data, error }, { data: counts }] = await Promise.all([
    query,
    supabaseAdmin.from("service_requests").select("status").in("status", ["new", "contacted"]).limit(1000),
  ]);
  if (error) return jsonError("Unable to load requests", 500);
  return NextResponse.json({
    success: true,
    requests: data ?? [],
    counts: {
      new: (counts ?? []).filter((r) => r.status === "new").length,
      contacted: (counts ?? []).filter((r) => r.status === "contacted").length,
    },
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return jsonError("id is required", 400);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (body.status !== undefined) {
    if (!isStatus(body.status)) return jsonError("status must be new, contacted, booked or closed", 400);
    patch.status = body.status;
    patch.handled_by = body.status === "new" ? null : auth.user.id;
    patch.handled_at = body.status === "new" ? null : new Date().toISOString();
  }
  if (typeof body.note === "string") patch.admin_note = body.note.trim().slice(0, 500) || null;
  if (Object.keys(patch).length === 1) return jsonError("Nothing to change", 400);

  const { data, error } = await supabaseAdmin.from("service_requests").update(patch).eq("id", id).select(COLUMNS).maybeSingle();
  if (error) return jsonError("Unable to update the request", 500);
  if (!data) return jsonError("Request not found", 404);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: auth.role ?? "admin",
    action: "service_request_updated",
    entity_type: "service_request",
    entity_id: id,
    new_value: { status: patch.status ?? null, note: patch.admin_note ?? undefined },
  });
  return NextResponse.json({ success: true, request: data });
}
