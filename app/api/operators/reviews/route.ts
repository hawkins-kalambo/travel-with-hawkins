import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { MIN_RATINGS_TO_SHOW, summarizeRatings } from "@/lib/tripReviews";

// What travellers said about this operator: the star summary and the latest
// comments. Reviews the admin hid are left out.
export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const { data, error } = await supabaseAdmin
    .from("trip_reviews")
    .select("id, rating, comment, reviewer_name, trip_label, travel_date, created_at")
    .eq("operator_id", auth.operatorId)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ success: true, summary: null, reviews: [], showsFrom: MIN_RATINGS_TO_SHOW });

  const rows = data ?? [];
  const summary = summarizeRatings(rows.map((r) => ({ operator_id: auth.operatorId, rating: Number(r.rating) }))).get(auth.operatorId) ?? null;
  return NextResponse.json({
    success: true,
    summary,
    showsFrom: MIN_RATINGS_TO_SHOW,
    reviews: rows.slice(0, 30).map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      name: r.reviewer_name,
      trip: r.trip_label,
      travelDate: r.travel_date,
      createdAt: r.created_at,
    })),
  });
}
