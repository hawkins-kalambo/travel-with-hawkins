import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { sendReviewRequestSms } from "@/lib/africasTalking";
import { logError, logInfo } from "@/lib/logger";
import {
  addDays,
  newReviewToken,
  rateLink,
  REQUEST_WINDOW_DAYS,
  reviewRequestDue,
  reviewRequestMessage,
  summarizeRatings,
  withinSendingHours,
  type RatingSummary,
} from "@/lib/tripReviews";

const MAX_PER_RUN = 50;

/** Published ratings per operator. */
export async function loadRatingSummaries(operatorIds: string[]): Promise<Map<string, RatingSummary>> {
  const ids = Array.from(new Set(operatorIds.filter(Boolean)));
  if (!ids.length) return new Map();
  const { data, error } = await supabaseAdmin.from("trip_reviews").select("operator_id, rating").in("operator_id", ids).eq("status", "published");
  // Missing table (database not updated yet) or an outage: no stars, nothing breaks.
  if (error) return new Map();
  return summarizeRatings((data ?? []) as { operator_id: string; rating: number }[]);
}

export type ReviewRequestRun = { checked: number; sent: number; failed: number; skipped: number; outsideHours?: boolean };

/** Sends the one rating SMS to travellers whose trip was 1 to 3 days ago. */
export async function runReviewRequests(now = new Date()): Promise<ReviewRequestRun> {
  if (!withinSendingHours(now)) return { checked: 0, sent: 0, failed: 0, skipped: 0, outsideHours: true };
  const today = malawiToday();
  const { data, error } = await supabaseAdmin
    .from("bookings")
    .select("id, booking_id, name, phone, status, travel_date, operator_id, booking_fee_status, review_requested_at")
    .eq("service_type", "intercity")
    .eq("booking_fee_status", "paid")
    .is("review_requested_at", null)
    .gte("travel_date", addDays(today, -REQUEST_WINDOW_DAYS))
    .lt("travel_date", today)
    .limit(500);
  if (error) {
    logError("Review requests: couldn't load bookings", { error: error.message });
    return { checked: 0, sent: 0, failed: 0, skipped: 0 };
  }
  const rows = (data ?? []) as Record<string, string | null>[];
  const due = rows.filter((b) => reviewRequestDue(b as never, today));
  const run: ReviewRequestRun = { checked: rows.length, sent: 0, failed: 0, skipped: Math.max(0, due.length - MAX_PER_RUN) };
  if (!due.length) return run;

  const { data: operators } = await supabaseAdmin
    .from("operators")
    .select("id, display_name")
    .in("id", Array.from(new Set(due.map((b) => String(b.operator_id)))));
  const operatorName = new Map((operators ?? []).map((o) => [String(o.id), (o.display_name as string | null) ?? null]));

  for (const booking of due.slice(0, MAX_PER_RUN)) {
    // Claim first, so two overlapping runs never text twice.
    const token = newReviewToken();
    const { data: claimed } = await supabaseAdmin
      .from("bookings")
      .update({ review_requested_at: now.toISOString(), review_token: token })
      .eq("id", booking.id)
      .is("review_requested_at", null)
      .select("id");
    if (!claimed || (Array.isArray(claimed) && claimed.length === 0)) continue;

    const result = await sendReviewRequestSms({
      bookingId: String(booking.booking_id),
      phone: String(booking.phone),
      message: reviewRequestMessage(booking.name, operatorName.get(String(booking.operator_id)) ?? null, rateLink(token)),
    });
    if (result.success) run.sent += 1;
    else run.failed += 1;
  }
  if (run.sent || run.failed) logInfo("Review requests sent", { ...run });
  return run;
}
