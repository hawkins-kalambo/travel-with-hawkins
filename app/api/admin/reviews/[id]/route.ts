import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Admin hides a review (abuse, someone's phone number, not about the trip)
// or shows it again. Hidden reviews stay on record but leave the stars.
// Body: { status: "hidden" | "published", reason? }
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const status = body.status === "hidden" || body.status === "published" ? body.status : null;
  if (!status) return jsonError("status must be hidden or published", 400);
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  if (status === "hidden" && reason.length < 3) return jsonError("Say why the review is hidden", 400);

  const { data: before } = await supabaseAdmin.from("trip_reviews").select("id, operator_id, status").eq("id", id).maybeSingle();
  if (!before) return jsonError("Review not found", 404);

  const patch =
    status === "hidden"
      ? { status, hidden_reason: reason, hidden_by: auth.user.id, hidden_at: new Date().toISOString() }
      : { status, hidden_reason: null, hidden_by: null, hidden_at: null };
  const { error } = await supabaseAdmin.from("trip_reviews").update(patch).eq("id", id);
  if (error) return jsonError("Unable to update the review", 500);

  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: auth.role ?? "admin",
    action: status === "hidden" ? "admin_review_hidden" : "admin_review_shown",
    entity_type: "trip_review",
    entity_id: id,
    operator_id: before.operator_id,
    previous_value: { status: before.status },
    new_value: { status, reason: reason || null },
  });
  return NextResponse.json({ success: true });
}
