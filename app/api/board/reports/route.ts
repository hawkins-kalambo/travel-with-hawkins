import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { dueMonth, summarise, type BoardReport } from "@/lib/boardReport";
import { requireAdvisor } from "@/lib/boardServer";
import { logError } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// The monthly reports the board has received, the newest first.
export async function GET(request: NextRequest) {
  const access = await requireAdvisor(request);
  if (!access.ok) return jsonError(access.error, access.status);
  const [reports, reads] = await Promise.all([
    supabaseAdmin.from("board_reports").select("month, data, sent_at").eq("status", "sent").order("month", { ascending: false }).limit(24),
    supabaseAdmin.from("board_report_reads").select("month").eq("advisor_id", access.advisor.id).limit(1000),
  ]);
  if (reports.error || reads.error) {
    logError("Board reports could not load", { error: (reports.error ?? reads.error)?.message });
    return jsonError("We could not load the reports. Try again shortly.", 500);
  }
  const read = new Set((reads.data ?? []).map((r) => r.month));
  return NextResponse.json(
    { success: true, due: dueMonth(Date.now()), reports: (reports.data ?? []).map((r) => ({ ...summarise(r.data as BoardReport), sentAt: r.sent_at, read: read.has(r.month) })) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
