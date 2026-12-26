import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { BOARD_COUNTS_FROM, boardHasStarted, isMonth, malawiDay } from "@/lib/board";
import { boardNumbers } from "@/lib/boardNumbers";
import { loadBoardRecords, requireAdvisor } from "@/lib/boardServer";
import { logError } from "@/lib/logger";
import { requireAdminUser } from "@/lib/supabaseServer";

export const runtime = "nodejs";

// Totals for the board: ?month=2027-01&span=1|3|12. Advisors see them, and
// admins too, so the team knows exactly what the board sees.
export async function GET(request: NextRequest) {
  const access = await requireAdvisor(request);
  if (!access.ok && !(await requireAdminUser(request, NextResponse.next())).authorized) return jsonError(access.error, access.status);

  const now = Date.now();
  const headers = { "Cache-Control": "private, no-store" };
  if (!boardHasStarted(now)) return NextResponse.json({ success: true, startsOn: BOARD_COUNTS_FROM, numbers: null }, { headers });

  const params = new URL(request.url).searchParams;
  const current = malawiDay(now).slice(0, 7);
  const asked = params.get("month");
  const month = isMonth(asked) && asked <= current && asked >= BOARD_COUNTS_FROM.slice(0, 7) ? asked : current;
  const span = [1, 3, 12].includes(Number(params.get("span"))) ? Number(params.get("span")) : 1;
  try {
    const numbers = boardNumbers(await loadBoardRecords(month, span), { month, span, now });
    return NextResponse.json({ success: true, startsOn: BOARD_COUNTS_FROM, numbers }, { headers });
  } catch (error) {
    logError("Board numbers could not load", { error: error instanceof Error ? error.message : String(error) });
    return jsonError("We could not load the numbers. Try again shortly.", 500);
  }
}
