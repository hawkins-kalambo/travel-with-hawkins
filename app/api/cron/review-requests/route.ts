import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSchedulerCall } from "@/lib/cronAuth";
import { runReviewRequests } from "@/lib/tripReviewsServer";
import { logWarn } from "@/lib/logger";

export const runtime = "nodejs";

// GET /api/cron/review-requests — texts travellers who rode a bus 1 to 3
// days ago a link to rate the operator (lib/tripReviewsServer.ts). Called
// hourly by Supabase's scheduler (db/migrations/2026_12_22b_trip_reviews.sql).
export async function GET(request: NextRequest) {
  if (!(await isSchedulerCall(request, "review-requests"))) {
    logWarn("Review requests: refused a call without a valid token", {});
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const run = await runReviewRequests();
  return NextResponse.json({ success: true, ...run }, { headers: { "Cache-Control": "no-store" } });
}
