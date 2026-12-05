import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { canTransitionJourneyStatus } from "@/lib/bookingLifecycle";
import { checkDepartureOwnership } from "@/lib/operatorDepartures";
import {
  hasCustomerPayment,
  notifyAdminOfOperatorCancellation,
  notifyCustomerOfJourneyChange,
  reverseCommissionsForCancelledBookings,
} from "@/lib/bookingCancellation";

// D17 (operator-facing booking cancellations). Rules agreed 5 Dec 2026 —
// see the Step 3 slice 4 completion record in
// docs/marketplace-expansion/phase3-gap-and-continuation-plan.md:
// - owner/manager only (cancelBookings permission);
// - one booking ({ bookingId }) or a whole departure ({ departureId });
// - only where the admin lifecycle allows Cancelled (Booked, Confirmed,
//   Boarding) — never after Departed;
// - a 5–500 character reason, sent to the customer;
// - no fee to the customer; anyone who already paid is owed a full refund,
//   which the Hawkins team processes by hand — operators never move money;
// - ambassador commissions reversed exactly as an admin cancel does.
// Rescheduling/changes by operators are deliberately NOT supported.
type BookingRow = Record<string, unknown>;

function getIdentifier(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "cancelBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const bookingId = getIdentifier(body.bookingId);
  const departureId = getIdentifier(body.departureId);
  const cancellationReason = typeof body.reason === "string" ? body.reason.trim() : "";

  if ((!bookingId && !departureId) || (bookingId && departureId)) {
    return jsonError("Provide exactly one of bookingId or departureId", 400);
  }
  if (cancellationReason.length < 5 || cancellationReason.length > 500) {
    return jsonError("Cancellation reason must be between 5 and 500 characters", 400);
  }

  let targets: BookingRow[];

  if (departureId) {
    const ownership = await checkDepartureOwnership(departureId, auth.operatorId);
    if (ownership === "error") return jsonError("Unable to load departure", 500);
    if (ownership === "not_found") return jsonError("Departure not found", 404);

    const { data, error } = await supabaseAdmin
      .from("bookings")
      .select("*")
      .eq("departure_id", departureId)
      .eq("operator_id", auth.operatorId);
    if (error) return jsonError("Unable to load passengers", 500);

    // Cancelled/Expired bookings already hold no seat — skip, never touch.
    targets = ((data ?? []) as BookingRow[]).filter((row) => {
      const status = normalizeBookingRecord(row).status;
      return status !== "Cancelled" && status !== "Expired";
    });
    if (!targets.length) return jsonError("This departure has no active passengers", 409);
  } else {
    const { data, error } = await supabaseAdmin
      .from("bookings")
      .select("*")
      .eq("booking_id", bookingId!)
      .eq("operator_id", auth.operatorId)
      .maybeSingle();
    if (error) return jsonError("Unable to load booking", 500);
    // Filtered by the caller's own operatorId, so another operator's booking
    // is indistinguishable from a missing one: 404.
    if (!data) return jsonError("Booking not found", 404);
    targets = [data as BookingRow];
  }

  const blockers = targets
    .map((row) => normalizeBookingRecord(row))
    .filter((booking) => booking.status === "Cancelled" || !canTransitionJourneyStatus(booking.status ?? "Booked", "Cancelled"))
    .map((booking) => ({ bookingId: booking.bookingId, currentStatus: booking.status }));
  if (blockers.length) {
    return jsonError("These bookings can no longer be cancelled", 409, blockers);
  }

  const bookingIds = targets.map((row) => String(row.booking_id));
  // Race guard: only rows still in the status we validated are cancelled.
  const expectedStatuses = Array.from(
    new Set(targets.map((row) => row.status).filter((value): value is string => typeof value === "string"))
  );

  const { data: updatedRows, error: updateError } = await supabaseAdmin
    .from("bookings")
    .update({ status: "Cancelled" })
    .in("booking_id", bookingIds)
    .eq("operator_id", auth.operatorId)
    .in("status", expectedStatuses)
    .select();

  if (updateError) {
    console.error("Operator cancellation failed", { operatorId: auth.operatorId, error: updateError.message });
    return jsonError("Unable to cancel bookings", 500);
  }

  const updated = ((updatedRows ?? []) as BookingRow[]).map((row) => normalizeBookingRecord(row));
  const cancelledIds = updated.map((row) => row.bookingId).filter((id): id is string => Boolean(id));

  const commissionReversal = cancelledIds.length
    ? await reverseCommissionsForCancelledBookings(cancelledIds, cancellationReason)
    : { reversed: 0, needsManualReview: [] };

  const refundsNeeded = updated.filter((row) => hasCustomerPayment(row));

  await Promise.all(
    updated.map(async (row) => {
      const previous = targets.find((item) => String(item.booking_id) === row.bookingId);
      const { error } = await supabaseAdmin.from("audit_logs").insert({
        actor_user_id: auth.user.id,
        actor_role: "operator_staff",
        action: "operator_cancel_booking",
        entity_type: "booking",
        entity_id: row.bookingId ?? "unknown",
        operator_id: auth.operatorId,
        university_id: row.universityId ?? null,
        previous_value: previous ?? null,
        new_value: row,
        ip_address: request.headers.get("x-real-ip"),
        user_agent: request.headers.get("user-agent"),
        metadata: {
          scope: departureId ? "departure" : "booking",
          departureId: departureId ?? row.departureId ?? null,
          cancellationReason,
          staffRole: auth.staffRole,
          refundRequired: hasCustomerPayment(row),
        },
      });
      if (error) console.error("Failed to write operator cancellation audit log", error);
    })
  );

  await Promise.allSettled([
    ...updated.map((row) => {
      const previous = targets.find((item) => String(item.booking_id) === row.bookingId);
      if (!previous) return Promise.resolve();
      return notifyCustomerOfJourneyChange({ previous, updated: row, cancellationReason });
    }),
    notifyAdminOfOperatorCancellation({ operatorId: auth.operatorId, cancellationReason, refundsNeeded }),
  ]);

  return NextResponse.json({
    success: true,
    updatedCount: updated.length,
    bookings: updated,
    refundsNeeded: refundsNeeded.map((row) => row.bookingId),
    commissionReversal,
    message: `${updated.length} booking${updated.length === 1 ? "" : "s"} cancelled`,
  });
}
