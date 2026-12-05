import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { decodeImageDataUrl } from "@/lib/imageUpload";
import { removeOperatorImages, storeOperatorImage } from "@/lib/operatorMedia";

// The operator OWNER uploads the company logo (agreed 5 Dec 2026). It waits
// as logo_pending_path until an admin approves it; the current approved
// logo keeps showing meanwhile.
export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  if (auth.staffRole !== "owner") return jsonError("Only the operator owner can change the company logo", 403);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const decoded = decodeImageDataUrl(body.file);
  if (!decoded.ok) return jsonError(decoded.error, 400);

  const { data: operator, error } = await supabaseAdmin
    .from("operators")
    .select("id, logo_pending_path")
    .eq("id", auth.operatorId)
    .maybeSingle();
  if (error || !operator) return jsonError("Unable to load operator", 500);

  const path = await storeOperatorImage(auth.operatorId, "logo", decoded.image);
  if (!path) return jsonError("Failed to upload logo", 500);

  const { error: updateError } = await supabaseAdmin
    .from("operators")
    .update({ logo_pending_path: path, logo_status: "pending", logo_rejection_reason: null, logo_updated_at: new Date().toISOString() })
    .eq("id", auth.operatorId);
  if (updateError) {
    await removeOperatorImages([path]);
    return jsonError("Failed to save logo", 500);
  }

  // An older upload that was never reviewed is simply replaced.
  await removeOperatorImages([operator.logo_pending_path as string | null]);
  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: "operator_staff",
    action: "upload_operator_logo",
    entity_type: "operator",
    entity_id: auth.operatorId,
    operator_id: auth.operatorId,
    new_value: { logo_status: "pending" },
  });

  return NextResponse.json({ success: true, logoStatus: "pending" });
}
