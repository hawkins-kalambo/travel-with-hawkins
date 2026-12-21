// Operator ratings: the rules, without database or network, so they're
// tested directly (tripReviews.test.ts). See
// db/migrations/2026_12_22b_trip_reviews.sql.

import { randomBytes } from "node:crypto";

/** Stars show on bus choices only once an operator has this many ratings. */
export const MIN_RATINGS_TO_SHOW = 3;
export const MAX_COMMENT = 500;
/** Rating SMS go to trips from 1 to 3 days ago, so old bookings are never texted. */
export const REQUEST_WINDOW_DAYS = 3;
/** Malawi hours in which the rating SMS may go out (09:00 to 18:59). */
const SEND_FROM_HOUR = 9;
const SEND_UNTIL_HOUR = 19;

export type RatingSummary = { average: number; count: number; stars: [number, number, number, number, number] };

export function summarizeRatings(rows: { operator_id: string; rating: number }[]): Map<string, RatingSummary> {
  const totals = new Map<string, { sum: number; stars: [number, number, number, number, number] }>();
  for (const row of rows) {
    const rating = Math.round(Number(row.rating));
    if (rating < 1 || rating > 5) continue;
    const entry = totals.get(row.operator_id) ?? { sum: 0, stars: [0, 0, 0, 0, 0] };
    entry.sum += rating;
    entry.stars[rating - 1] += 1;
    totals.set(row.operator_id, entry);
  }
  const out = new Map<string, RatingSummary>();
  for (const [id, { sum, stars }] of totals) {
    const count = stars.reduce((a, b) => a + b, 0);
    out.set(id, { average: Math.round((sum / count) * 10) / 10, count, stars });
  }
  return out;
}

/** What travellers see: nothing until there are enough ratings to mean something. */
export function publicRating(summary: RatingSummary | undefined): { average: number; count: number } | null {
  return summary && summary.count >= MIN_RATINGS_TO_SHOW ? { average: summary.average, count: summary.count } : null;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export function malawiHour(now: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Africa/Blantyre" }).format(now)) % 24;
}

export const withinSendingHours = (now: Date) => {
  const hour = malawiHour(now);
  return hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
};

const GONE = new Set(["cancelled", "expired"]);

export type ReviewableBooking = {
  status: string | null;
  travel_date: string | null;
  operator_id: string | null;
  booking_fee_status?: string | null;
  review_requested_at?: string | null;
  phone?: string | null;
};

/** Is this booking due its one rating SMS today? */
export function reviewRequestDue(booking: ReviewableBooking, today: string): boolean {
  if (booking.review_requested_at || !booking.phone || !booking.operator_id || !booking.travel_date) return false;
  if (GONE.has(String(booking.status ?? "").toLowerCase())) return false;
  if (booking.booking_fee_status !== "paid") return false;
  const date = booking.travel_date.slice(0, 10);
  return date < today && date >= addDays(today, -REQUEST_WINDOW_DAYS);
}

/** Can the traveller rate this trip now (the trip has happened and wasn't cancelled)? */
export function canReview(booking: ReviewableBooking, today: string): { ok: true } | { ok: false; error: string } {
  if (!booking.operator_id) return { ok: false, error: "This booking has no bus company to rate." };
  if (GONE.has(String(booking.status ?? "").toLowerCase())) return { ok: false, error: "This booking was cancelled, so it can't be rated." };
  if (!booking.travel_date || booking.travel_date.slice(0, 10) > today) return { ok: false, error: "You can rate this trip after you travel." };
  return { ok: true };
}

export function parseReviewInput(body: unknown): { ok: true; rating: number; comment: string | null } | { ok: false; error: string } {
  const raw = (body ?? {}) as Record<string, unknown>;
  const rating = Number(raw.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: "Choose 1 to 5 stars" };
  const comment = typeof raw.comment === "string" ? raw.comment.replace(/\s+/g, " ").trim() : "";
  if (comment.length > MAX_COMMENT) return { ok: false, error: `Keep the comment under ${MAX_COMMENT} characters` };
  return { ok: true, rating, comment: comment || null };
}

export const firstName = (name: string | null | undefined) =>
  (name ?? "").trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, "").slice(0, 20) || "";

export function newReviewToken(): string {
  return randomBytes(16).toString("base64url");
}

export function rateLink(token: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://travelwithhawkins.com").replace(/\/+$/, "");
  return `${base}/rate/${token}`;
}

export function reviewRequestMessage(name: string | null, operatorName: string | null, link: string): string {
  const first = firstName(name);
  const company = operatorName?.trim() || "your bus company";
  return `${first ? `Hi ${first}, ` : ""}how was your trip with ${company}? Rate it in 1 minute: ${link} Thank you, Travel With Hawkins`;
}
