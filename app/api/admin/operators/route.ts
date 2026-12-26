import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyOperatorOfStatusChange } from "@/lib/operatorNotifications";
import { recordSystemMessage } from "@/lib/operatorMessages";
import { signOperatorImages } from "@/lib/operatorMedia";
import { generateTemporaryPassword, registerOperator } from "@/lib/operatorRegistration";

const APPLICATION_STATUSES = ["draft", "submitted", "under_review", "changes_required", "approved", "rejected"] as const;
const OPERATOR_STATUSES = ["draft", "approved", "active", "paused", "suspended", "closed"] as const;

type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
type OperatorStatus = (typeof OPERATOR_STATUSES)[number];

async function writeOperatorAudit(args: {
  request: NextRequest;
  actorUserId: string;
  actorRole: string;
  action: string;
  operatorId: string;
  previousValue: unknown;
  newValue: unknown;
}) {
  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: args.actorUserId,
    actor_role: args.actorRole,
    action: args.action,
    entity_type: "operator",
    entity_id: args.operatorId,
    operator_id: args.operatorId,
    previous_value: args.previousValue,
    new_value: args.newValue,
    ip_address: args.request.headers.get("x-real-ip"),
    user_agent: args.request.headers.get("user-agent"),
  });

  if (error) console.error("Failed to write operator audit log", error);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const statusFilter = new URL(request.url).searchParams.get("applicationStatus");

  let query = supabaseAdmin
    .from("operators")
    .select("id, legal_name, display_name, is_individual, contact_name, contact_email, contact_phone, application_status, status, created_at, commission_percent, logo_path, logo_status, show_on_homepage")
    .order("created_at", { ascending: false });

  if (statusFilter && (APPLICATION_STATUSES as readonly string[]).includes(statusFilter)) {
    query = query.eq("application_status", statusFilter);
  }

  const { data, error } = await query;
  if (error) return jsonError("Unable to load operators", 500);
  const rows = data ?? [];
  const ids = rows.map((o) => o.id);

  // What each operator has, for the list: services, buses, live routes and
  // anything waiting for the admin team.
  const [services, vehicles, routes, documents] = ids.length
    ? await Promise.all([
        supabaseAdmin.from("service_approvals").select("operator_id, service_type, status").in("operator_id", ids),
        supabaseAdmin.from("vehicles").select("operator_id, status").in("operator_id", ids),
        supabaseAdmin.from("routes").select("operator_id, status, review_status, pending_fare, pending_stops").in("operator_id", ids),
        supabaseAdmin.from("operator_documents").select("operator_id, status").in("operator_id", ids).eq("status", "pending"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const logoUrls = await signOperatorImages(rows.map((o) => o.logo_path).filter((p): p is string => typeof p === "string"));
  const of = <T extends { operator_id: unknown }>(list: T[] | null | undefined, id: string) => (list ?? []).filter((r) => r.operator_id === id);

  return NextResponse.json({
    success: true,
    operators: rows.map((o) => {
      const v = of(vehicles.data as { operator_id: string; status: string }[], o.id);
      const r = of(routes.data as { operator_id: string; status: string; review_status: string; pending_fare: number | null; pending_stops: unknown }[], o.id);
      const pendingDocs = of(documents.data as { operator_id: string }[], o.id).length;
      return {
        ...o,
        logo_path: undefined,
        logoUrl: o.logo_path ? logoUrls.get(o.logo_path) ?? null : null,
        services: of(services.data as { operator_id: string; service_type: string; status: string }[], o.id).map((sv) => ({ type: sv.service_type, status: sv.status })),
        busesActive: v.filter((x) => x.status === "active").length,
        routesLive: r.filter((x) => x.status === "active").length,
        waiting:
          v.filter((x) => x.status === "pending").length +
          r.filter((x) => x.review_status === "submitted" || x.pending_fare !== null || Boolean(x.pending_stops)).length +
          pendingDocs +
          (o.logo_status === "pending" ? 1 : 0),
      };
    }),
  });
}

// Admin adds an operator (bus company or individual) together with its owner
// login. If no password is given, a temporary one is generated and returned
// once so the admin can pass it to the operator.
export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string).trim() : "");

  const legalName = text("legalName");
  const displayName = text("displayName") || legalName;
  const ownerFullName = text("ownerFullName");
  const ownerEmail = text("ownerEmail").toLowerCase();
  const ownerPhone = text("ownerPhone");
  const chosenPassword = typeof body.ownerPassword === "string" ? body.ownerPassword : "";

  if (!legalName || !ownerFullName || !ownerEmail || !ownerPhone) {
    return jsonError("Company name, owner name, email and phone are required", 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return jsonError("Enter a valid email address", 400);
  }
  if (chosenPassword && chosenPassword.length < 8) {
    return jsonError("Password must be at least 8 characters long", 400);
  }

  const password = chosenPassword || generateTemporaryPassword();

  const result = await registerOperator(
    {
      legalName,
      displayName,
      isIndividual: body.isIndividual === true,
      ownerFullName,
      ownerEmail,
      ownerPhone,
      ownerPassword: password,
      ownerConfirmPassword: password,
    },
    { createdByAdmin: { userId: auth.user.id, role: auth.role ?? "admin", approveNow: body.approveNow !== false } },
  );

  if (!result.success) return jsonError(result.error, 400);

  return NextResponse.json({
    success: true,
    operatorId: result.operatorId,
    ownerEmail,
    // Only returned when we generated it; an admin-typed password is never echoed back.
    temporaryPassword: chosenPassword ? null : password,
  });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const operatorId = typeof body.operatorId === "string" ? body.operatorId.trim() : "";
  const applicationStatus = typeof body.applicationStatus === "string" ? (body.applicationStatus as ApplicationStatus) : undefined;
  const operatorStatus = typeof body.status === "string" ? (body.status as OperatorStatus) : undefined;
  const suspensionReason = typeof body.suspensionReason === "string" ? body.suspensionReason.trim() : undefined;
  // Travel With Hawkins' share of this partner's transfer / car-hire bookings.
  const commissionProvided = body.commissionPercent !== undefined;
  const commissionPercent = Number(body.commissionPercent);
  const showOnHomepage = typeof body.showOnHomepage === "boolean" ? body.showOnHomepage : undefined;

  if (!operatorId) return jsonError("operatorId is required", 400);
  if (commissionProvided && (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 50)) {
    return jsonError("Commission must be between 0% and 50%", 400);
  }
  if (applicationStatus && !(APPLICATION_STATUSES as readonly string[]).includes(applicationStatus)) {
    return jsonError("Unsupported applicationStatus", 400);
  }
  if (operatorStatus && !(OPERATOR_STATUSES as readonly string[]).includes(operatorStatus)) {
    return jsonError("Unsupported status", 400);
  }
  if (!applicationStatus && !operatorStatus && !commissionProvided && showOnHomepage === undefined) {
    return jsonError("Provide applicationStatus, status, commissionPercent and/or showOnHomepage", 400);
  }
  if (operatorStatus === "suspended" && (!suspensionReason || suspensionReason.length < 5)) {
    return jsonError("A suspension reason of at least 5 characters is required", 400);
  }

  const { data: existing, error: lookupError } = await supabaseAdmin
    .from("operators")
    .select("*")
    .eq("id", operatorId)
    .maybeSingle();

  if (lookupError) return jsonError("Unable to load operator", 500);
  if (!existing) return jsonError("Operator not found", 404);

  // Only an active operator with an approved logo can be shown as a partner
  // on the public home page.
  if (showOnHomepage === true) {
    if (!existing.logo_path) return jsonError("Approve this operator's logo first. The home page shows partners by their logo.", 409);
    if ((operatorStatus ?? existing.status) !== "active") return jsonError("Only an active operator can be shown on the home page", 409);
  }

  const updatePayload: Record<string, unknown> = {};
  if (showOnHomepage !== undefined) {
    updatePayload.show_on_homepage = showOnHomepage;
    updatePayload.homepage_added_at = showOnHomepage ? existing.homepage_added_at ?? new Date().toISOString() : null;
  }
  // Pausing or suspending also takes them off the home page.
  if (operatorStatus === "paused" || operatorStatus === "suspended" || operatorStatus === "closed") updatePayload.show_on_homepage = false;
  if (commissionProvided) updatePayload.commission_percent = Math.round(commissionPercent * 100) / 100;
  if (applicationStatus) {
    updatePayload.application_status = applicationStatus;
    // Approving the application is also the moment the operator becomes a
    // real, active marketplace participant — Master Plan §4.3 treats these
    // as two status models, but there is no meaningful "approved but not
    // yet active" resting state for Wave 1, so this collapses them here
    // rather than requiring a second admin action for the same decision.
    if (applicationStatus === "approved") updatePayload.status = "active";
    if (applicationStatus === "approved") updatePayload.approved_at = new Date().toISOString();
    if (applicationStatus === "approved") updatePayload.approved_by = auth.user.id;
  }
  if (operatorStatus) {
    updatePayload.status = operatorStatus;
    if (operatorStatus === "suspended") {
      updatePayload.suspended_at = new Date().toISOString();
      updatePayload.suspended_by = auth.user.id;
      updatePayload.suspension_reason = suspensionReason;
    }
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("operators")
    .update(updatePayload)
    .eq("id", operatorId)
    .select()
    .maybeSingle();

  if (updateError || !updated) return jsonError("Unable to update operator", 500);

  await writeOperatorAudit({
    request,
    actorUserId: auth.user.id,
    actorRole: auth.role ?? "admin",
    action: applicationStatus === "approved" ? "approve_operator"
      : operatorStatus === "suspended" ? "suspend_operator"
      : !applicationStatus && !operatorStatus && showOnHomepage !== undefined ? (showOnHomepage ? "show_operator_on_homepage" : "hide_operator_from_homepage")
      : !applicationStatus && !operatorStatus && commissionProvided ? "set_operator_commission"
      : "update_operator_status",
    operatorId,
    previousValue: existing,
    newValue: updated,
  });

  if (operatorStatus === "paused" || operatorStatus === "suspended") {
    await notifyOperatorOfStatusChange(operatorId, operatorStatus, suspensionReason ?? null);
  } else if (operatorStatus === "active" && (existing.status === "paused" || existing.status === "suspended")) {
    await recordSystemMessage(operatorId, "Your operator account is active again. Your routes and trips can be booked.");
  }
  if (showOnHomepage === true && !existing.show_on_homepage) {
    await recordSystemMessage(operatorId, "Your logo is now shown on the Travel with Hawkins home page, in the list of partner operators.");
  }
  if (applicationStatus === "approved" && existing.application_status !== "approved") {
    await recordSystemMessage(operatorId, "Your application is approved. Next: add your buses, then your routes with their boarding points.");
  } else if (applicationStatus === "changes_required") {
    await recordSystemMessage(operatorId, "Your application needs a change before it can be approved. We'll explain here.");
  }

  return NextResponse.json({ success: true, operator: updated });
}
