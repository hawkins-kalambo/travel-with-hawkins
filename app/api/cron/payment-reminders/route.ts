import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { runPaymentReminders } from "@/lib/paymentReminders";
import { logWarn } from "@/lib/logger";

export const runtime = "nodejs";

function same(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

// GET /api/cron/payment-reminders — texts customers whose booking fee is
// still unpaid (see lib/paymentReminders.ts). Called every 10 minutes by
// Supabase's scheduler with its own token (db/migrations/2026_12_21d), or by
// Vercel Cron with CRON_SECRET.
export async function GET(request: NextRequest) {
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  let allowed = Boolean(cronSecret && bearer && same(bearer, cronSecret));

  if (!allowed) {
    const token = request.headers.get("x-scheduler-token")?.trim() ?? "";
    if (/^[0-9a-f]{64}$/.test(token)) {
      const { data, error } = await supabaseAdmin.rpc("scheduler_token_matches", { p_name: "payment-reminders", p_token: token });
      allowed = !error && data === true;
    }
  }
  if (!allowed) {
    logWarn("Payment reminders: refused a call without a valid token", {});
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const run = await runPaymentReminders();
  return NextResponse.json({ success: true, ...run }, { headers: { "Cache-Control": "no-store" } });
}
