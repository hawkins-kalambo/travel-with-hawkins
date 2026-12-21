import "server-only";

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendPaymentReminderSms } from "@/lib/africasTalking";
import { logError, logInfo } from "@/lib/logger";

// Payment reminders (overhaul plan, phase 6). Most customers who start a
// booking never pay the booking fee, and their seat is released when the
// hold runs out. Each unpaid booking gets at most two SMS with the pay link
// and the pay-by time: one 2 hours after booking, and a last one 6 hours
// before the hold ends. Supabase's scheduler calls this every 10 minutes.

export const FIRST_REMINDER_AFTER_MS = 2 * 3_600_000;
export const FINAL_REMINDER_BEFORE_MS = 6 * 3_600_000;
// The first reminder is skipped if the hold ends within this, as the last
// one is about to go anyway.
const SKIP_FIRST_WITHIN_MS = FINAL_REMINDER_BEFORE_MS + 3_600_000;
const MAX_PER_RUN = 50;
// No reminder in the first half hour: the customer has just had the
// confirmation SMS with the same link, and short holds end before then.
const QUIET_AFTER_BOOKING_MS = 30 * 60_000;

export type ReminderBooking = {
  booking_id: string;
  name: string | null;
  phone: string | null;
  destination: string | null;
  travel_date: string | null;
  booking_fee_amount: number | null;
  booking_expires_at: string | null;
  created_at: string;
  payment_reminder_sent_at: string | null;
  payment_final_reminder_sent_at: string | null;
};

export type ReminderKind = "first" | "final";

/** Which reminder, if any, a booking is due now. */
export function reminderDue(booking: ReminderBooking, now: number): ReminderKind | null {
  if (!booking.booking_expires_at || !booking.phone) return null;
  const expires = Date.parse(booking.booking_expires_at);
  if (!Number.isFinite(expires) || expires <= now) return null;
  const left = expires - now;
  if (now - Date.parse(booking.created_at) < QUIET_AFTER_BOOKING_MS) return null;
  if (left <= FINAL_REMINDER_BEFORE_MS) return booking.payment_final_reminder_sent_at ? null : "final";
  if (booking.payment_reminder_sent_at) return null;
  if (now - Date.parse(booking.created_at) < FIRST_REMINDER_AFTER_MS) return null;
  return left > SKIP_FIRST_WITHIN_MS ? "first" : null;
}

export function payByText(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Blantyre" });
}

export function payLink(bookingId: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://travelwithhawkins.com").replace(/\/+$/, "");
  return `${base}/payment?bookingId=${encodeURIComponent(bookingId)}`;
}

export function reminderMessage(kind: ReminderKind, booking: ReminderBooking): string {
  const first = (booking.name ?? "").trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, "").slice(0, 20) || "there";
  const fee = Number(booking.booking_fee_amount) > 0 ? `MWK ${Number(booking.booking_fee_amount).toLocaleString("en-US")} ` : "";
  const trip = [booking.destination, booking.travel_date ? new Date(`${booking.travel_date.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : null]
    .filter(Boolean)
    .join(", ");
  const by = payByText(String(booking.booking_expires_at));
  const lead = kind === "final" ? `Last reminder, ${first}:` : `Hi ${first},`;
  return `${lead} pay the ${fee}booking fee for ${booking.booking_id}${trip ? ` (${trip})` : ""} by ${by} to keep your seat. Pay here: ${payLink(booking.booking_id)}`;
}

export type ReminderRun = { checked: number; sent: number; failed: number; skipped: number };

export async function runPaymentReminders(now = new Date()): Promise<ReminderRun> {
  const nowMs = now.getTime();
  const { data, error } = await supabaseAdmin
    .from("bookings")
    .select("booking_id, name, phone, destination, travel_date, booking_fee_amount, booking_expires_at, created_at, payment_reminder_sent_at, payment_final_reminder_sent_at")
    .eq("booking_fee_status", "unpaid")
    .in("status", ["Booked", "Confirmed"])
    .gt("booking_expires_at", now.toISOString())
    .order("booking_expires_at", { ascending: true })
    .limit(500);
  if (error) {
    logError("Payment reminders: couldn't load bookings", { error: error.message });
    return { checked: 0, sent: 0, failed: 0, skipped: 0 };
  }
  const rows = (data ?? []) as ReminderBooking[];
  const due = rows.map((b) => ({ booking: b, kind: reminderDue(b, nowMs) })).filter((d): d is { booking: ReminderBooking; kind: ReminderKind } => d.kind !== null);
  const run: ReminderRun = { checked: rows.length, sent: 0, failed: 0, skipped: Math.max(0, due.length - MAX_PER_RUN) };

  for (const { booking, kind } of due.slice(0, MAX_PER_RUN)) {
    // Claim the reminder first, so two overlapping runs never text twice.
    const column = kind === "final" ? "payment_final_reminder_sent_at" : "payment_reminder_sent_at";
    const stamp = now.toISOString();
    const update: Record<string, string> = { [column]: stamp };
    if (kind === "final" && !booking.payment_reminder_sent_at) update.payment_reminder_sent_at = stamp;
    const { data: claimed } = await supabaseAdmin.from("bookings").update(update).eq("booking_id", booking.booking_id).is(column, null).eq("booking_fee_status", "unpaid").select("booking_id");
    if (!claimed || (Array.isArray(claimed) && claimed.length === 0)) continue;

    const result = await sendPaymentReminderSms({ bookingId: booking.booking_id, phone: String(booking.phone), message: reminderMessage(kind, booking) });
    if (result.success) run.sent += 1;
    else run.failed += 1;
  }
  if (run.sent || run.failed) logInfo("Payment reminders sent", { ...run });
  return run;
}
