import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { BOARD_COUNTS_FROM, isMonth } from "@/lib/board";
import { dueMonth, fullMonth, headline, readCosts, readyDay, sendDay } from "@/lib/boardReport";
import { costMonths, makeReport, openReport, REPORT_COLUMNS, sendReport, type ReportRow } from "@/lib/boardReportServer";
import { logError } from "@/lib/logger";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const maxDuration = 60;

// Admin side of the monthly reports.
//   GET                                          -> the report that is waiting, sent ones and costs
//   POST { action: "comment", month, comment }   -> the founders' comment in the report
//   POST { action: "costs", month, costs }       -> what the month cost
//   POST { action: "hold", month, onHold }       -> stops it from going by itself
//   POST { action: "send", month }               -> sends it now

const failed = (error: unknown, message: string) => {
  logError(message, { error: error instanceof Error ? error.message : String(error) });
  return jsonError(message, 500);
};

export async function GET(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const now = Date.now();
  const [rows, reads, board] = await Promise.all([
    supabaseAdmin.from("board_reports").select(REPORT_COLUMNS).order("month", { ascending: false }).limit(24),
    supabaseAdmin.from("board_report_reads").select("month").limit(1000),
    supabaseAdmin.from("board_advisors").select("id", { count: "exact", head: true }).eq("status", "active"),
  ]);
  const error = rows.error ?? reads.error ?? board.error;
  if (error) return failed(error.message, ["42P01", "PGRST205"].includes(error.code) ? "The database update for monthly reports hasn't been applied yet" : "Unable to load the reports");
  const reports = (rows.data ?? []) as ReportRow[];
  const month = dueMonth(now);
  const row = reports.find((r) => r.month === month);
  const waiting = month && row?.status !== "sent" ? month : null;
  const next = waiting ?? (month ? costMonths(now)[0] : BOARD_COUNTS_FROM.slice(0, 7));
  let line: string | null = null;
  try {
    if (waiting) line = headline(await makeReport(waiting, now));
  } catch (problem) {
    logError("Report headline could not be made", { error: problem instanceof Error ? problem.message : String(problem) });
  }
  return NextResponse.json(
    {
      success: true,
      advisorCount: board.count ?? 0,
      waiting: waiting && { month: waiting, headline: line, onHold: row?.on_hold ?? false, comment: row?.comment ?? "", commentBy: row?.comment_by ?? null },
      next: { month: next, readyOn: readyDay(next), sendsOn: sendDay(next) },
      costs: costMonths(now).map((m) => ({ month: m, costs: readCosts(reports.find((r) => r.month === m)?.costs), sent: reports.some((r) => r.month === m && r.status === "sent") })),
      sent: reports.filter((r) => r.status === "sent").map((r) => ({ month: r.month, sentAt: r.sent_at, emailed: r.emailed_count ?? 0, openedBy: (reads.data ?? []).filter((x) => x.month === r.month).length })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminUser(request, NextResponse.next());
  if (!auth.authorized || !auth.user) return jsonError(auth.error ?? "Admin access required", 403);
  const user = auth.user;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const now = Date.now();
  const month = isMonth(body.month) ? body.month : "";
  const log = (action: string, value: Record<string, unknown> = {}) =>
    supabaseAdmin.from("audit_logs").insert({ actor_user_id: user.id, actor_role: auth.role ?? "admin", action, entity_type: "board_report", entity_id: month, new_value: value });

  try {
    if (body.action === "costs") {
      if (!costMonths(now).includes(month)) return jsonError("Choose a month we count", 400);
      const costs = readCosts(body.costs);
      await openReport(month);
      const { error } = await supabaseAdmin.from("board_reports").update({ costs }).eq("month", month);
      if (error) throw new Error(error.message);
      await log("board_report_costs", { costs });
      return NextResponse.json({ success: true });
    }

    if (!month || month !== dueMonth(now)) return jsonError(month ? `The ${fullMonth(month)} report is not waiting to be sent` : "Report not found", 409);
    if (body.action === "send") {
      const sent = await sendReport(month, now);
      if (!sent) return jsonError("This report has already been sent", 409);
      await log("board_report_send", { emailed: sent.emailed });
      return NextResponse.json({ success: true, emailed: sent.emailed });
    }

    const change: Record<string, unknown> = {};
    if (body.action === "comment") {
      const comment = typeof body.comment === "string" ? body.comment.trim() : "";
      if (comment.length > 600) return jsonError("Please keep it under 600 letters", 400);
      const { data: me } = await supabaseAdmin.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
      change.comment = comment || null;
      change.comment_by = comment ? String(me?.full_name ?? "").trim().slice(0, 80) || "The team" : null;
    } else if (body.action === "hold" && typeof body.onHold === "boolean") change.on_hold = body.onHold;
    else return jsonError("Unknown action", 400);

    await openReport(month);
    const { data, error } = await supabaseAdmin.from("board_reports").update(change).eq("month", month).eq("status", "draft").select("month");
    if (error) throw new Error(error.message);
    if (!data?.length) return jsonError("This report has already been sent", 409);
    await log(`board_report_${body.action}`, body.action === "hold" ? change : {});
    return NextResponse.json({ success: true });
  } catch (error) {
    return failed(error, body.action === "send" ? "The report was not sent. Try again." : "That did not save. Try again.");
  }
}
