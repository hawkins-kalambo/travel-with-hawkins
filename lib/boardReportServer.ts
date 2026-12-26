import "server-only";

import { addMonths, BOARD_COUNTS_FROM, fullDay, malawiDay } from "@/lib/board";
import { buildReport, reportMonths, type ReportRecords } from "@/lib/boardReportBuild";
import { dueMonth, fullMonth, headline, sendDay, type BoardReport } from "@/lib/boardReport";
import { emailTheBoard, loadBoardRecords, sendBoardEmail } from "@/lib/boardServer";
import { logError } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// The monthly report, from the first look by the team to the board's inbox.
// The rules are in db/migrations/2026_12_31_board_reports.sql.

const HOUR = 3600_000;
export const REPORT_COLUMNS = "month, status, on_hold, comment, comment_by, costs, told_team_at, sent_at, emailed_count";
export type ReportRow = { month: string; status: "draft" | "sent"; on_hold: boolean; comment: string | null; comment_by: string | null; costs: unknown; told_team_at: string | null; sent_at: string | null; emailed_count: number | null };

/** Works the report out from today's records. */
export async function makeReport(month: string, now: number): Promise<BoardReport> {
  const db = supabaseAdmin;
  const months = reportMonths(month);
  const [reports, updates, meetings, advice, votes, ballots] = await Promise.all([
    db.from("board_reports").select("month, costs, comment, comment_by, data").gte("month", months[0]).lte("month", month).order("month"),
    db.from("board_updates").select("plan_steps, plan_at, created_at").order("created_at", { ascending: false }).limit(1),
    db.from("board_meetings").select("starts_at, ends_at, agreed, cancelled_at").order("starts_at", { ascending: false }).limit(24),
    db.from("board_advice").select("area, body, status, reply, replied_at, created_at").order("created_at", { ascending: false }).limit(200),
    db.from("board_votes").select("id, question, closes_at, decision, decision_note, decided_at").order("closes_at", { ascending: false }).limit(60),
    db.from("board_ballots").select("vote_id, choice").limit(1000),
  ]);
  const failed = [reports, updates, meetings, advice, votes, ballots].find((result) => result.error);
  if (failed?.error) throw new Error(failed.error.message);
  // Months the board has not seen yet are worked out again, so read far enough back for them.
  const sent = new Set((reports.data ?? []).filter((r) => r.data).map((r) => r.month));
  const oldest = months.find((m) => !sent.has(m)) ?? month;
  const records = await loadBoardRecords(month, months.length - months.indexOf(oldest));
  return buildReport(
    { ...records, reports: (reports.data ?? []) as ReportRecords["reports"], updates: updates.data ?? [], meetings: meetings.data ?? [], advice: advice.data ?? [], votes: votes.data ?? [], ballots: ballots.data ?? [] },
    month,
    now
  );
}

/** The report as the board received it, or null when it has not been sent. */
export async function sentReport(month: string): Promise<BoardReport | null> {
  const { data, error } = await supabaseAdmin.from("board_reports").select("data").eq("month", month).eq("status", "sent").maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.data as BoardReport | undefined) ?? null;
}

/** Adds the month's row when it is missing, and changes nothing when it is there. */
export async function openReport(month: string): Promise<ReportRow> {
  const added = await supabaseAdmin.from("board_reports").upsert({ month }, { onConflict: "month", ignoreDuplicates: true });
  if (added.error) throw new Error(added.error.message);
  const { data, error } = await supabaseAdmin.from("board_reports").select(REPORT_COLUMNS).eq("month", month).single();
  if (error) throw new Error(error.message);
  return data as ReportRow;
}

async function emailBoard(report: BoardReport): Promise<number> {
  const emailed = await emailTheBoard(`Monthly report, ${fullMonth(report.month)}`, {
    title: `The ${fullMonth(report.month)} report is ready`,
    lines: [`${headline(report)}.`, "In the board portal you can open the full report and download the financial and progress reports for Excel."],
    button: { label: "Open the report", path: "/board/reports" },
  });
  const { error } = await supabaseAdmin.from("board_reports").update({ emailed_count: emailed }).eq("month", report.month);
  if (error) logError("Board report email count was not saved", { error: error.message });
  return emailed;
}

/**
 * Keeps the report as it is now and sends it to the board. Only one caller can
 * win, so a report is never sent twice. Returns null when it had already gone.
 */
export async function sendReport(month: string, now: number): Promise<{ emailed: number } | null> {
  await openReport(month);
  const report = await makeReport(month, now);
  const { data, error } = await supabaseAdmin
    .from("board_reports")
    .update({ status: "sent", data: report, sent_at: new Date(now).toISOString(), on_hold: false })
    .eq("month", month)
    .eq("status", "draft")
    .select("month");
  if (error) throw new Error(error.message);
  if (!data?.length) return null;
  return { emailed: await emailBoard(report) };
}

async function tellTeam(month: string): Promise<boolean> {
  const team = process.env.ADMIN_NOTIFICATION_EMAIL?.trim();
  if (!team) return true;
  return sendBoardEmail(team, `Check the ${fullMonth(month)} report for the board`, {
    title: `The ${fullMonth(month)} report is ready for you to check`,
    lines: [`It goes to the board by itself on ${fullDay(`${sendDay(month)}T10:00:00Z`)}.`, "Before then you can read it, add a comment and type in the costs of the month. If something is wrong, put it on hold."],
    button: { label: "Check the report", path: "/admin/board?tab=reports" },
  });
}

/** One run of the daily job. Safe to repeat: each step happens once a month. */
export async function runBoardReports(now: number): Promise<{ month: string | null; did: "nothing" | "told the team" | "sent" | "emailed again"; emailed?: number }> {
  const month = dueMonth(now);
  if (!month) return { month, did: "nothing" };
  const row = await openReport(month);

  if (row.status === "sent") {
    // The report was kept, but the run stopped before anyone had an email.
    if (row.emailed_count || !row.sent_at || now - Date.parse(row.sent_at) > 72 * HOUR) return { month, did: "nothing" };
    if (row.emailed_count === 0) {
      const { count } = await supabaseAdmin.from("board_advisors").select("id", { count: "exact", head: true }).eq("status", "active");
      if (!count) return { month, did: "nothing" };
    }
    const report = await sentReport(month);
    return report ? { month, did: "emailed again", emailed: await emailBoard(report) } : { month, did: "nothing" };
  }

  const today = malawiDay(now);
  if (!row.told_team_at) {
    const told = await tellTeam(month);
    // Try the email again on the next run, but never let it stop the report from going out.
    if (!told && today < sendDay(month)) return { month, did: "nothing" };
    const { error } = await supabaseAdmin.from("board_reports").update({ told_team_at: new Date(now).toISOString() }).eq("month", month);
    if (error) throw new Error(error.message);
    return { month, did: "told the team" };
  }
  // The team always has at least most of a day to look, even when the job was late.
  if (row.on_hold || today < sendDay(month) || now - Date.parse(row.told_team_at) < 20 * HOUR) return { month, did: "nothing" };
  const sent = await sendReport(month, now);
  return sent ? { month, did: "sent", emailed: sent.emailed } : { month, did: "nothing" };
}

/** Months whose costs can be typed in: from the first we count to the current one, the newest first. */
export function costMonths(now: number): string[] {
  const months: string[] = [];
  for (let m = malawiDay(now).slice(0, 7); m >= BOARD_COUNTS_FROM.slice(0, 7) && months.length < 12; m = addMonths(m, -1)) months.push(m);
  return months;
}
