import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSchedulerCall } from "@/lib/cronAuth";
import { runPaymentReminders } from "@/lib/paymentReminders";
import { logWarn } from "@/lib/logger";

export const runtime = "nodejs";

// GET /api/cron/payment-reminders — texts customers whose booking fee is
// still unpaid (see lib/paymentReminders.ts). Called every 10 minutes by
// Supabase's scheduler with its own token (db/migrations/2026_12_21d), or by
// Vercel Cron with CRON_SECRET.
export async function GET(request: NextRequest) {
  if (!(await isSchedulerCall(request, "payment-reminders"))) {
    logWarn("Payment reminders: refused a call without a valid token", {});
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const run = await runPaymentReminders();
  return NextResponse.json({ success: true, ...run }, { headers: { "Cache-Control": "no-store" } });
}
