import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isSchedulerCall } from "@/lib/cronAuth";
import { runAutomaticMessages } from "@/lib/automaticMessagesServer";
import { logWarn } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 60;

// GET /api/cron/automatic-messages — trip reminders and bus company alerts
// (lib/automaticMessagesServer.ts). Called every 5 minutes by Supabase's
// scheduler (db/migrations/2026_12_29_automatic_messages.sql).
export async function GET(request: NextRequest) {
  if (!(await isSchedulerCall(request, "automatic-messages"))) {
    logWarn("Automatic messages: refused a call without a valid token", {});
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const run = await runAutomaticMessages();
  return NextResponse.json({ success: true, ...run }, { headers: { "Cache-Control": "no-store" } });
}
