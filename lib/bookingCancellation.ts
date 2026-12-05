import "server-only";

import { buildCommissionReversalUpdate } from "@/lib/commissionLifecycle";
import { sendBookingJourneyUpdateSms } from "@/lib/africasTalking";
import { createCommunicationNotification } from "@/lib/communicationEngine";
import { sendEmail } from "@/lib/resend";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { normalizeBookingRecord } from "@/lib/bookingServerUtils";

export { hasCustomerPayment } from "@/lib/refundEligibility";

// Shared booking-cancellation side effects, used by both the admin
// (app/api/admin/bookings/route.ts) and operator (D17,
// app/api/operators/bookings/cancel/route.ts) cancel paths, so the two
// never drift apart. Moved here unchanged from the admin route.

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[character] ?? character);
}

export async function notifyCustomerOfJourneyChange(args: {
  previous: Record<string, unknown>;
  updated: ReturnType<typeof normalizeBookingRecord>;
  cancellationReason?: string;
  previousTravelDate?: string;
}) {
  const bookingId = args.updated.bookingId ?? "booking";
  const customerId = typeof args.previous.customer_id === "string" ? args.previous.customer_id : "";
  const email = typeof args.updated.email === "string" ? args.updated.email.trim() : "";
  const phone = typeof args.updated.phone === "string" ? args.updated.phone.trim() : "";
  const cancelled = args.updated.status === "Cancelled";
  const title = cancelled ? "Booking Cancelled" : "Booking Rescheduled";
  const message = cancelled
    ? `Booking ${bookingId} has been cancelled. Reason: ${args.cancellationReason}.`
    : `Booking ${bookingId} has moved from ${args.previousTravelDate || "the previous date"} to ${args.updated.travelDate}.`;

  const tasks: Promise<unknown>[] = [];
  if (customerId) {
    tasks.push(createCommunicationNotification({
      profile_id: customerId,
      type: cancelled ? "booking_cancelled" : "booking_rescheduled",
      title,
      message,
      priority: "high",
      related_type: "bookings",
      related_id: bookingId,
      metadata: {
        booking_id: bookingId,
        cancellation_reason: args.cancellationReason,
        previous_travel_date: args.previousTravelDate,
        travel_date: args.updated.travelDate,
      },
    }));
  }

  if (email && email.includes("@")) {
    tasks.push(sendEmail({
      to: email,
      subject: `${title} - Travel with Hawkins`,
      html: `
        <div style="font-family:Arial,sans-serif;padding:20px;line-height:1.6">
          <h2 style="color:#0f3f78">${title}</h2>
          <p>Hello <b>${escapeHtml(args.updated.name || "Customer")}</b>,</p>
          <p>${escapeHtml(message)}</p>
          <p><b>Destination:</b> ${escapeHtml(args.updated.destination || "—")}</p>
          <p><b>Travel date:</b> ${escapeHtml(args.updated.travelDate || "—")}</p>
          <p>If you need help, reply to this email or contact Travel with Hawkins support.</p>
        </div>
      `,
    }));
  }

  if (phone) {
    tasks.push(sendBookingJourneyUpdateSms({
      bookingId,
      phone,
      change: cancelled ? "cancelled" : "rescheduled",
      travelDate: args.updated.travelDate,
      cancellationReason: args.cancellationReason,
    }));
  }

  await Promise.allSettled(tasks);
}

// Reverses pending/approved ambassador commissions on cancelled bookings and
// reports any already-paid ones, which need a human to review.
export async function reverseCommissionsForCancelledBookings(
  bookingIds: string[],
  cancellationReason: string
): Promise<{ reversed: number; needsManualReview: string[] }> {
  const reversal = await supabaseAdmin
    .from("referrals")
    .update(buildCommissionReversalUpdate(`Booking cancelled: ${cancellationReason}`))
    .in("booking_id", bookingIds)
    .in("commission_status", ["pending", "approved"])
    .select("booking_id");

  if (reversal.error) console.error("Failed to reverse commissions for cancelled bookings", reversal.error);

  const paidLookup = await supabaseAdmin
    .from("referrals")
    .select("booking_id")
    .in("booking_id", bookingIds)
    .eq("commission_status", "paid");

  if (paidLookup.error) console.error("Failed to find paid commissions requiring review", paidLookup.error);
  return {
    reversed: reversal.data?.length ?? 0,
    needsManualReview: (paidLookup.data ?? []).map((row) => String(row.booking_id)),
  };
}


// D17: tells the Hawkins team which operator-cancelled bookings were already
// paid for and need a manual refund. Best-effort, like the other admin
// notification emails; the audit_logs rows (metadata.refundRequired) are the
// durable record.
export async function notifyAdminOfOperatorCancellation(args: {
  operatorId: string;
  cancellationReason: string;
  refundsNeeded: ReturnType<typeof normalizeBookingRecord>[];
}) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !args.refundsNeeded.length) return;

  const rows = args.refundsNeeded
    .map(
      (booking) =>
        `<li><b>${escapeHtml(booking.bookingId ?? "?")}</b> — ${escapeHtml(booking.name || "Customer")}, ${escapeHtml(
          booking.phone || "no phone"
        )} (booking fee: ${escapeHtml(String(booking.bookingFeeStatus ?? "—"))}, fare: ${escapeHtml(String(booking.fareStatus ?? "—"))})</li>`
    )
    .join("");

  const result = await sendEmail({
    to: adminEmail,
    subject: `Refund needed: operator cancelled ${args.refundsNeeded.length} paid booking(s)`,
    html: `
      <div style="font-family:Arial,sans-serif;padding:16px;line-height:1.6">
        <h2 style="color:#0f3f78">Operator cancellation — refunds needed</h2>
        <p>Operator <b>${escapeHtml(args.operatorId)}</b> cancelled these paid bookings. The customer is owed a full refund, with no cancellation fee.</p>
        <p><b>Reason given:</b> ${escapeHtml(args.cancellationReason)}</p>
        <ul>${rows}</ul>
      </div>
    `,
  });
  if (!result.success) console.error("Failed to send operator-cancellation refund email");
}
