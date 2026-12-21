import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { malawiToday } from "@/lib/documentExpiry";
import { canReview, firstName, parseReviewInput } from "@/lib/tripReviews";
import { logError } from "@/lib/logger";

// The rating page behind the private link in the post-trip SMS
// (/rate/<token>). The token is the only key: it was texted to the
// traveller's phone and opens just this one booking.
//   GET  -> the trip to rate, and the rating if already given
//   POST { rating: 1..5, comment? } -> saves the one rating for this booking

const TOKEN = /^[A-Za-z0-9_-]{16,40}$/;

type BookingRow = {
  id: string;
  name: string | null;
  status: string | null;
  travel_date: string | null;
  destination: string | null;
  operator_id: string | null;
  route_id: string | null;
};

async function findBooking(token: string): Promise<{ booking: BookingRow | null; operatorName: string | null; failed: boolean }> {
  const { data, error } = await supabaseAdmin
    .from("bookings")
    .select("id, name, status, travel_date, destination, operator_id, route_id")
    .eq("review_token", token)
    .maybeSingle();
  if (error) return { booking: null, operatorName: null, failed: true };
  const booking = (data as BookingRow | null) ?? null;
  if (!booking?.operator_id) return { booking, operatorName: null, failed: false };
  const { data: operator } = await supabaseAdmin.from("operators").select("display_name").eq("id", booking.operator_id).maybeSingle();
  return { booking, operatorName: (operator?.display_name as string | null) ?? null, failed: false };
}

const tripLabel = (destination: string | null) => (destination ?? "").replace(/\s+-\s+/g, " → ").trim() || null;

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (await isRateLimited(`review-view:${getClientIp(request)}`, 60, 60)) return jsonError("Too many requests. Please try again shortly.", 429);
  const { token } = await params;
  if (!TOKEN.test(token)) return jsonError("This link isn't valid", 404);

  const { booking, operatorName, failed } = await findBooking(token);
  if (failed) return jsonError("Couldn't load your trip right now", 500);
  if (!booking) return jsonError("This link isn't valid", 404);

  const { data: existing } = await supabaseAdmin.from("trip_reviews").select("rating, comment").eq("booking_id", booking.id).maybeSingle();
  const allowed = canReview(booking, malawiToday());
  return NextResponse.json(
    {
      success: true,
      trip: { operatorName, label: tripLabel(booking.destination), travelDate: booking.travel_date, firstName: firstName(booking.name) },
      rated: existing ? { rating: existing.rating, comment: existing.comment } : null,
      canRate: allowed.ok,
      reason: allowed.ok ? null : allowed.error,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (await isRateLimited(`review-save:${getClientIp(request)}`, 10, 60)) return jsonError("Too many requests. Please try again shortly.", 429);
  const { token } = await params;
  if (!TOKEN.test(token)) return jsonError("This link isn't valid", 404);

  const input = parseReviewInput(await request.json().catch(() => ({})));
  if (!input.ok) return jsonError(input.error, 400);

  const { booking, failed } = await findBooking(token);
  if (failed) return jsonError("Couldn't save your rating right now", 500);
  if (!booking) return jsonError("This link isn't valid", 404);
  const allowed = canReview(booking, malawiToday());
  if (!allowed.ok) return jsonError(allowed.error, 409);

  const { error } = await supabaseAdmin.from("trip_reviews").insert({
    booking_id: booking.id,
    operator_id: booking.operator_id,
    route_id: booking.route_id,
    travel_date: booking.travel_date,
    trip_label: tripLabel(booking.destination),
    rating: input.rating,
    comment: input.comment,
    reviewer_name: firstName(booking.name) || null,
  });
  if (error) {
    if (error.code === "23505") return jsonError("You've already rated this trip. Thank you!", 409);
    logError("Couldn't save a trip review", { error: error.message });
    return jsonError("Couldn't save your rating right now", 500);
  }
  return NextResponse.json({ success: true }, { status: 201 });
}
