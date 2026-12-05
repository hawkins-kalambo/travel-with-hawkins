import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { decodeImageDataUrl } from "@/lib/imageUpload";
import { removeOperatorImages, storeOperatorImage } from "@/lib/operatorMedia";
import { MAX_VEHICLE_PHOTOS } from "@/lib/vehicleFeatures";

// Bus photos travellers see when choosing a bus. Uploaded as "pending";
// only admin-approved photos are ever shown publicly.

async function loadOwnVehicle(vehicleId: string, operatorId: string) {
  const { data, error } = await supabaseAdmin
    .from("vehicles")
    .select("id")
    .eq("id", vehicleId)
    .eq("operator_id", operatorId)
    .maybeSingle();
  return { vehicle: data, error };
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageVehicles");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;
  const { vehicle, error } = await loadOwnVehicle(id, auth.operatorId);
  if (error) return jsonError("Unable to load vehicle", 500);
  // Filtered by the caller's own operator: another operator's vehicle looks
  // exactly like a missing one.
  if (!vehicle) return jsonError("Vehicle not found", 404);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const decoded = decodeImageDataUrl(body.file);
  if (!decoded.ok) return jsonError(decoded.error, 400);

  const { count, error: countError } = await supabaseAdmin
    .from("vehicle_photos")
    .select("id", { count: "exact", head: true })
    .eq("vehicle_id", id)
    .in("status", ["pending", "approved"]);
  if (countError) return jsonError("Unable to check photos", 500);
  if ((count ?? 0) >= MAX_VEHICLE_PHOTOS) {
    return jsonError(`A bus can have at most ${MAX_VEHICLE_PHOTOS} photos. Remove one first.`, 409);
  }

  const path = await storeOperatorImage(auth.operatorId, `vehicles/${id}`, decoded.image);
  if (!path) return jsonError("Failed to upload photo", 500);

  const { data: photo, error: insertError } = await supabaseAdmin
    .from("vehicle_photos")
    .insert({ vehicle_id: id, operator_id: auth.operatorId, file_path: path, status: "pending", sort_order: count ?? 0 })
    .select("id, status")
    .single();
  if (insertError || !photo) {
    await removeOperatorImages([path]);
    return jsonError("Failed to record photo", 500);
  }

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "upload_vehicle_photo",
    entity_type: "vehicle_photo",
    entity_id: photo.id,
    operator_id: auth.operatorId,
    new_value: { vehicle_id: id, status: "pending" },
    metadata: { staffRole: auth.staffRole },
  });

  return NextResponse.json({ success: true, photo });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageVehicles");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { id } = await params;
  const photoId = new URL(request.url).searchParams.get("photoId")?.trim();
  if (!photoId) return jsonError("photoId is required", 400);

  const { data: deleted, error } = await supabaseAdmin
    .from("vehicle_photos")
    .delete()
    .eq("id", photoId)
    .eq("vehicle_id", id)
    .eq("operator_id", auth.operatorId)
    .select("id, file_path")
    .maybeSingle();
  if (error) return jsonError("Unable to remove photo", 500);
  if (!deleted) return jsonError("Photo not found", 404);

  await removeOperatorImages([deleted.file_path as string]);
  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "remove_vehicle_photo",
    entity_type: "vehicle_photo",
    entity_id: photoId,
    operator_id: auth.operatorId,
    metadata: { vehicleId: id, staffRole: auth.staffRole },
  });
  return NextResponse.json({ success: true });
}
