import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { buildOperatorOverview } from "@/lib/operatorOverview";

// What the operator's Home screen needs: the setup checklist (who each step
// waits on) and the next trips with seats sold.

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response);
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const overview = await buildOperatorOverview(auth.operatorId, auth.operatorStatus, 6);
  if (!overview) return jsonError("Unable to load your overview", 500);
  return NextResponse.json({ success: true, ...overview });
}
