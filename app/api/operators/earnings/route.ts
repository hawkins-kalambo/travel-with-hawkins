import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { loadOperatorEarnings } from "@/lib/operatorEarnings";

// GET /api/operators/earnings — the operator's account: amount due, weekly
// statements for the last 8 weeks, and payouts received.
export async function GET(request: NextRequest) {
  const auth = await requireOperatorUser(request, NextResponse.next(), "manageFinance");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const earnings = await loadOperatorEarnings(auth.operatorId);
  if (!earnings) return jsonError("Unable to load your earnings", 500);
  return NextResponse.json({ success: true, ...earnings }, { headers: { "Cache-Control": "no-store" } });
}
