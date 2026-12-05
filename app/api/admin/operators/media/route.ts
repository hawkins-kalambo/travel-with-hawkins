import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { decodeImageDataUrl } from "@/lib/imageUpload";
import { removeOperatorImages, signOperatorImages, storeOperatorImage } from "@/lib/operatorMedia";

// Admin review of operator logos and bus photos (agreed 5 Dec 2026):
// nothing an operator uploads is shown publicly until approved here, and
// admins can add or replace any operator's logo directly.

async function audit(entry: {
  actorUserId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  operatorId: string;
  newValue?: unknown;
  metadata?: Record<string, unknown>;
}) {
  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: entry.actorUserId,
    actor_role: entry.actorRole,
    action: entry.action,
    entity_type: entry.entityType,
    entity_id: entry.entityId,
    operator_id: entry.operatorId,
    new_value: entry.newValue ?? null,
    metadata: entry.metadata ?? {},
  });
  if (error) console.error("Failed to write operator media audit log", error);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const operatorId = new URL(request.url).searchParams.get("operatorId")?.trim();
  if (!operatorId) return jsonError("operatorId is required", 400);

  const [{ data: operator, error: operatorError }, { data: photos, error: photosError }] = await Promise.all([
    supabaseAdmin
      .from("operators")
      .select("id, logo_path, logo_pending_path, logo_status, logo_rejection_reason")
      .eq("id", operatorId)
      .maybeSingle(),
    supabaseAdmin
      .from("vehicle_photos")
      .select("id, vehicle_id, file_path, status, rejection_reason, created_at")
      .eq("operator_id", operatorId)
      .order("created_at", { ascending: true }),
  ]);
  if (operatorError || photosError) return jsonError("Unable to load operator media", 500);
  if (!operator) return jsonError("Operator not found", 404);

  const urls = await signOperatorImages(
    [operator.logo_path, operator.logo_pending_path, ...(photos ?? []).map((photo) => photo.file_path)].filter(
      (path): path is string => typeof path === "string"
    )
  );

  return NextResponse.json({
    success: true,
    logo: {
      status: operator.logo_status,
      url: operator.logo_path ? urls.get(operator.logo_path) ?? null : null,
      pendingUrl: operator.logo_pending_path ? urls.get(operator.logo_pending_path) ?? null : null,
      rejectionReason: operator.logo_rejection_reason,
    },
    photos: (photos ?? []).map((photo) => ({
      id: photo.id,
      vehicleId: photo.vehicle_id,
      status: photo.status,
      rejectionReason: photo.rejection_reason,
      url: urls.get(String(photo.file_path)) ?? null,
    })),
  });
}

// Approve or reject a pending logo or bus photo.
export async function PATCH(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const kind = body.kind;
  const decision = body.decision;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (kind !== "logo" && kind !== "photo") return jsonError("kind must be logo or photo", 400);
  if (decision !== "approve" && decision !== "reject") return jsonError("decision must be approve or reject", 400);
  if (decision === "reject" && (reason.length < 5 || reason.length > 300)) {
    return jsonError("A rejection reason of 5-300 characters is required", 400);
  }
  const actor = { actorUserId: auth.user.id, actorRole: auth.role ?? "admin" };

  if (kind === "photo") {
    const photoId = typeof body.id === "string" ? body.id.trim() : "";
    if (!photoId) return jsonError("id is required", 400);
    const { data: updated, error } = await supabaseAdmin
      .from("vehicle_photos")
      .update({
        status: decision === "approve" ? "approved" : "rejected",
        rejection_reason: decision === "reject" ? reason : null,
        reviewed_by: auth.user.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", photoId)
      .eq("status", "pending")
      .select("id, operator_id, vehicle_id, status")
      .maybeSingle();
    if (error) return jsonError("Unable to update photo", 500);
    if (!updated) return jsonError("Photo not found or already reviewed", 404);
    await audit({
      ...actor,
      action: decision === "approve" ? "approve_vehicle_photo" : "reject_vehicle_photo",
      entityType: "vehicle_photo",
      entityId: photoId,
      operatorId: String(updated.operator_id),
      newValue: { status: updated.status },
      metadata: decision === "reject" ? { reason } : {},
    });
    return NextResponse.json({ success: true, photo: updated });
  }

  const operatorId = typeof body.operatorId === "string" ? body.operatorId.trim() : "";
  if (!operatorId) return jsonError("operatorId is required", 400);
  const { data: operator, error: loadError } = await supabaseAdmin
    .from("operators")
    .select("id, logo_path, logo_pending_path, logo_status")
    .eq("id", operatorId)
    .maybeSingle();
  if (loadError) return jsonError("Unable to load operator", 500);
  if (!operator) return jsonError("Operator not found", 404);
  if (operator.logo_status !== "pending" || !operator.logo_pending_path) return jsonError("There is no logo waiting for review", 409);

  if (decision === "approve") {
    const { error } = await supabaseAdmin
      .from("operators")
      .update({ logo_path: operator.logo_pending_path, logo_pending_path: null, logo_status: "approved", logo_rejection_reason: null })
      .eq("id", operatorId)
      .eq("logo_status", "pending");
    if (error) return jsonError("Unable to approve logo", 500);
    await removeOperatorImages([operator.logo_path as string | null]);
  } else {
    // The previously approved logo (if any) stays live; only the upload is dropped.
    const { error } = await supabaseAdmin
      .from("operators")
      .update({ logo_pending_path: null, logo_status: "rejected", logo_rejection_reason: reason })
      .eq("id", operatorId)
      .eq("logo_status", "pending");
    if (error) return jsonError("Unable to reject logo", 500);
    await removeOperatorImages([operator.logo_pending_path as string]);
  }
  await audit({
    ...actor,
    action: decision === "approve" ? "approve_operator_logo" : "reject_operator_logo",
    entityType: "operator",
    entityId: operatorId,
    operatorId,
    newValue: { logo_status: decision === "approve" ? "approved" : "rejected" },
    metadata: decision === "reject" ? { reason } : {},
  });
  return NextResponse.json({ success: true });
}

// Admin uploads or replaces an operator's logo — live immediately.
export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const operatorId = typeof body.operatorId === "string" ? body.operatorId.trim() : "";
  if (!operatorId) return jsonError("operatorId is required", 400);
  const decoded = decodeImageDataUrl(body.file);
  if (!decoded.ok) return jsonError(decoded.error, 400);

  const { data: operator, error: loadError } = await supabaseAdmin
    .from("operators")
    .select("id, logo_path, logo_pending_path")
    .eq("id", operatorId)
    .maybeSingle();
  if (loadError) return jsonError("Unable to load operator", 500);
  if (!operator) return jsonError("Operator not found", 404);

  const path = await storeOperatorImage(operatorId, "logo", decoded.image);
  if (!path) return jsonError("Failed to upload logo", 500);

  const { error } = await supabaseAdmin
    .from("operators")
    .update({
      logo_path: path,
      logo_pending_path: null,
      logo_status: "approved",
      logo_rejection_reason: null,
      logo_updated_at: new Date().toISOString(),
    })
    .eq("id", operatorId);
  if (error) {
    await removeOperatorImages([path]);
    return jsonError("Failed to save logo", 500);
  }
  await removeOperatorImages([operator.logo_path as string | null, operator.logo_pending_path as string | null]);
  await audit({
    actorUserId: auth.user.id,
    actorRole: auth.role ?? "admin",
    action: "admin_set_operator_logo",
    entityType: "operator",
    entityId: operatorId,
    operatorId,
    newValue: { logo_status: "approved" },
  });
  return NextResponse.json({ success: true });
}
