import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { getClientIp } from "@/lib/clientIp";
import { resendOperatorEmailCode } from "@/lib/operatorEmailCode";
import { isRateLimited } from "@/lib/rateLimit";

// Public. The answer is the same whether or not the account exists, so it
// can't be used to find out who has registered.
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim() : "";
  if (!email) return jsonError("Enter your email address.", 400);

  if (await isRateLimited(`operator-resend:ip:${getClientIp(req)}`, 300, 10)) {
    return jsonError("Too many requests. Please wait a few minutes and try again.", 429);
  }

  await resendOperatorEmailCode(email);
  return NextResponse.json({ success: true, message: "If this account needs a code, we've sent a new one." });
}
