import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { runBoardReports } from "@/lib/boardReportServer";
import { isSchedulerCall } from "@/lib/cronAuth";
import { logError, logWarn } from "@/lib/logger";

export const runtime = "nodejs";
export const maxDuration = 60;

// GET /api/cron/board-reports — tells the team that last month's report is
// ready, and sends it to the board on the 3rd. Called by Supabase's scheduler
// (db/migrations/2026_12_31_board_reports.sql).
export async function GET(request: NextRequest) {
  if (!(await isSchedulerCall(request, "board-reports"))) {
    logWarn("Board reports: refused a call without a valid token", {});
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, ...(await runBoardReports(Date.now())) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("Board reports run failed", { error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ success: false, error: "The run failed" }, { status: 500 });
  }
}
