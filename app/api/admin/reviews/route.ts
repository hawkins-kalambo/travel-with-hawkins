import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { summarizeRatings } from "@/lib/tripReviews";

// Admin: every review of one operator (?operatorId=), hidden ones included,
// with the published star summary.
export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);

  const operatorId = new URL(request.url).searchParams.get("operatorId")?.trim() ?? "";
  if (!operatorId) return jsonError("operatorId is required", 400);

  const { data, error } = await supabaseAdmin
    .from("trip_reviews")
    .select("id, rating, comment, reviewer_name, trip_label, travel_date, status, hidden_reason, hidden_at, created_at")
    .eq("operator_id", operatorId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return jsonError("Unable to load reviews", 500);

  const rows = data ?? [];
  const published = rows.filter((r) => r.status === "published").map((r) => ({ operator_id: operatorId, rating: Number(r.rating) }));
  return NextResponse.json({
    success: true,
    summary: summarizeRatings(published).get(operatorId) ?? null,
    reviews: rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      name: r.reviewer_name,
      trip: r.trip_label,
      travelDate: r.travel_date,
      status: r.status,
      hiddenReason: r.hidden_reason,
      createdAt: r.created_at,
    })),
  });
}
