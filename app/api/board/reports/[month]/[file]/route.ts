import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isMonth } from "@/lib/board";
import { dueMonth, fullMonth, type BoardReport } from "@/lib/boardReport";
import { financialReport, progressReport } from "@/lib/boardReportExcel";
import { boardReportPdf } from "@/lib/boardReportPdf";
import { makeReport, sentReport } from "@/lib/boardReportServer";
import { requireAdvisor } from "@/lib/boardServer";
import { logError } from "@/lib/logger";
import { requireAdminUser } from "@/lib/supabaseServer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const maxDuration = 60;

const EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FILES: Record<string, { name: string; type: string; draw: (report: BoardReport) => Buffer }> = {
  "report.pdf": { name: "Monthly report", type: "application/pdf", draw: boardReportPdf },
  "financial.xlsx": { name: "Financial report", type: EXCEL, draw: financialReport },
  "progress.xlsx": { name: "Progress report", type: EXCEL, draw: progressReport },
};

// One file of a monthly report. Advisors can open a report once it has been
// sent; admins can also open the one that is still waiting to go.
export async function GET(request: NextRequest, { params }: { params: Promise<{ month: string; file: string }> }) {
  const access = await requireAdvisor(request);
  const isAdmin = !access.ok && (await requireAdminUser(request, NextResponse.next())).authorized;
  if (!access.ok && !isAdmin) return access.status === 401 ? NextResponse.redirect(new URL("/board/login", request.url)) : jsonError(access.error, access.status);

  const { month, file } = await params;
  const wanted = Object.hasOwn(FILES, file) ? FILES[file] : null;
  if (!wanted || !isMonth(month)) return jsonError("Report not found", 404);
  try {
    const now = Date.now();
    const report = (await sentReport(month)) ?? (isAdmin && month === dueMonth(now) ? { ...(await makeReport(month, now)), draft: true } : null);
    if (!report) return jsonError("Report not found", 404);
    const bytes = wanted.draw(report);
    if (access.ok) await supabaseAdmin.from("board_report_reads").upsert({ month, advisor_id: access.advisor.id }, { onConflict: "month,advisor_id" });
    const extension = file.split(".")[1];
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": wanted.type,
        "Content-Disposition": `${extension === "pdf" ? "inline" : "attachment"}; filename="Travel with Hawkins - ${wanted.name} ${fullMonth(month)}.${extension}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    logError("Board report could not be made", { month, file, error: error instanceof Error ? error.message : String(error) });
    return jsonError("We could not make this report. Try again shortly.", 500);
  }
}
