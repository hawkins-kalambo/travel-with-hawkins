import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { publishCommunicationEvent } from "@/lib/communicationEngine";
import { attachBookingPaymentStatus } from "@/lib/bookingPaymentStatus";
import { requireUniversityOperationsUser } from "@/lib/universityAdminAuth";
import { jsonError } from "@/lib/apiResponse";

// The only commission_status values the app ever produces (see
// app/api/bookings/route.ts and lib/commissionLifecycle.ts) — previously
// any string was accepted here and written straight to the DB, relying
// solely on the admin-only gate above rather than the column's own shape.
const VALID_COMMISSION_STATUSES = new Set(["pending", "approved", "paid", "cancelled"]);

export async function GET(req: NextRequest) {
  const response = NextResponse.next();
  const access = await requireUniversityOperationsUser(req, response, "viewCommissions");
  if (!access.authorized) return jsonError(access.error, access.status);

  const query = supabaseAdmin
    .from("referrals")
    .select("*, ambassadors(id, full_name, referral_code)")
    .order("created_at", { ascending: false });
  if (!access.isGlobal) query.in("university_id", access.universityIds);
  const { data, error: fetchError } = await query;

  if (fetchError) return jsonError(fetchError.message || "Unable to load commissions", 500);
  const withPaymentStatus = await attachBookingPaymentStatus((data ?? []) as Array<Record<string, unknown>>);
  return NextResponse.json({ success: true, referrals: withPaymentStatus });
}

export async function PATCH(req: NextRequest) {
  const response = NextResponse.next();
  const { authorized, user, error } = await requireAdminUser(req, response);
  if (!authorized) return jsonError(error || "Unauthorized", 401);

  try {
    const body = await req.json();
    const referralId = typeof body.referralId === "string" ? body.referralId : "";
    const commissionStatus = typeof body.commissionStatus === "string" ? body.commissionStatus : "";

    console.log("[PATCH /api/commissions] Received request:", { referralId, commissionStatus });

    // The amount of this one commission, when the team corrects it.
    const newAmount = body.commissionAmount === undefined ? undefined : Number(body.commissionAmount);
    if (newAmount !== undefined && (body.commissionAmount === "" || body.commissionAmount === null || !Number.isInteger(newAmount) || newAmount < 0 || newAmount > 1_000_000)) {
      return jsonError("Write a whole amount, 0 or more.", 400);
    }

    if (!referralId || (!commissionStatus && newAmount === undefined)) {
      console.log("[PATCH /api/commissions] Validation failed: missing referralId or commissionStatus");
      return jsonError("referralId and commissionStatus are required", 400);
    }

    if (commissionStatus && !VALID_COMMISSION_STATUSES.has(commissionStatus)) {
      return jsonError(`Invalid commissionStatus. Must be one of: ${Array.from(VALID_COMMISSION_STATUSES).join(", ")}`, 400);
    }

    // A commission marked "paid" means real money already moved — nothing
    // should be able to walk it back to pending/approved/cancelled after
    // the fact (including re-submitting "paid" itself, which would just
    // re-fire the commission_paid notification below for no reason).
    const { data: currentReferral } = await supabaseAdmin.from("referrals").select("commission_status, commission_amount").eq("id", referralId).maybeSingle();
    if (currentReferral?.commission_status === "paid") {
      return jsonError("This commission has already been paid and cannot be changed.", 409);
    }

    console.log("[PATCH /api/commissions] Updating referral in DB...");

    const now = new Date().toISOString();
    const change = {
      ...(commissionStatus ? { commission_status: commissionStatus } : {}),
      ...(commissionStatus === "approved" ? { approved_at: now } : commissionStatus === "paid" ? { paid_at: now } : {}),
      ...(newAmount === undefined ? {} : { commission_amount: newAmount }),
    };
    const { data, error } = await supabaseAdmin
      .from("referrals")
      .update(change)
      .eq("id", referralId)
      // Paid in the meantime by someone else: leave it alone.
      .neq("commission_status", "paid")
      .select()
      .single();

    if (error) {
      console.error("[PATCH /api/commissions] Supabase error:", error);
      throw error;
    }

    console.log("[PATCH /api/commissions] Update successful. Updated referral:", data);

    await supabaseAdmin.from("audit_logs").insert({
      actor_user_id: user?.id ?? null,
      actor_role: "admin",
      action: newAmount === undefined ? "commission_status_changed" : "commission_amount_changed",
      entity_type: "referral",
      entity_id: referralId,
      previous_value: currentReferral ?? null,
      new_value: change,
    });

    // Create notification for the ambassador about commission status change.
    //
    // Fixes a bug found while auditing the communications system: this
    // previously passed only `ambassador_id` (the `ambassadors.id`
    // surrogate key) as the event payload's identifier. lib/communicationEngine.ts
    // falls back to using that as the notification's `profile_id` when no
    // explicit `profile_id` is given — but `ambassadors.id` is never equal
    // to a `profiles.id`/auth user id, so every commission_approved/
    // commission_paid notification was silently written under a
    // `profile_id` no session would ever match, and no ambassador ever saw
    // it. Resolving the ambassador's real `user_id` here and passing it
    // explicitly as `profile_id` fixes that.
    const referral = data as Record<string, unknown> | null;
    if (referral && referral.ambassador_id) {
      const ambassadorId = String(referral.ambassador_id);
      const commissionAmount = Number(referral.commission_amount ?? 0);

      // ambassadors.profile_id does not exist on the live table — only
      // user_id (see db/migrations/2026_08_01_declare_ambassadors_user_id.sql).
      // Selecting it here would error the query outright, silently
      // discarded by the destructure below, leaving every ambassador
      // un-notified of their own commission approvals/payouts.
      const { data: ambassadorRow } = await supabaseAdmin
        .from("ambassadors")
        .select("user_id")
        .eq("id", ambassadorId)
        .maybeSingle();
      const ambassadorProfileId = ambassadorRow?.user_id ?? undefined;

      if (commissionStatus === "approved") {
        await publishCommunicationEvent({
          type: "commission_approved",
          actor_id: user?.id ?? undefined,
          payload: {
            profile_id: ambassadorProfileId,
            ambassador_id: ambassadorId,
            commission_amount: commissionAmount,
            referral_id: referralId,
            booking_id: String(referral.booking_id || ""),
          },
        });
      } else if (commissionStatus === "paid") {
        await publishCommunicationEvent({
          type: "commission_paid",
          actor_id: user?.id ?? undefined,
          payload: {
            profile_id: ambassadorProfileId,
            ambassador_id: ambassadorId,
            commission_amount: commissionAmount,
            referral_id: referralId,
            booking_id: String(referral.booking_id || ""),
          },
        });
      }
    }

    return NextResponse.json({ success: true, referral: data });
  } catch (error) {
    console.error("[PATCH /api/commissions] Caught error:", error);
    return jsonError(error instanceof Error ? error.message : "Unable to update commission", 500);
  }
}
