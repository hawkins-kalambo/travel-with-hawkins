import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { getClientIp } from "@/lib/clientIp";
import { verifyOperatorEmailCode } from "@/lib/operatorEmailCode";
import { isRateLimited } from "@/lib/rateLimit";

// Public: a new operator has no session until their email is confirmed.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!email || !/^\d{6}$/.test(code)) return jsonError("Enter the 6-digit code from your email.", 400);

  if (await isRateLimited(`operator-verify:ip:${getClientIp(req)}`, 300, 20)) {
    return jsonError("Too many attempts. Please wait a few minutes and try again.", 429);
  }

  const result = await verifyOperatorEmailCode(email, code);
  if (!result.success) return jsonError(result.error, 400);
  return NextResponse.json({ success: true });
}
