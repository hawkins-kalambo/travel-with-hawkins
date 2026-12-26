import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isEmail, normaliseEmail, sendBoardCode, signInWithBoardCode } from "@/lib/boardServer";
import { getClientIp } from "@/lib/clientIp";
import { isRateLimited } from "@/lib/rateLimit";

export const runtime = "nodejs";

// Sign in to the board portal with a code sent by email.
//   POST { email }        -> sends a code, if the address is on the board
//   POST { email, code }  -> checks it and signs in
// The first answer is the same for every address, so nobody can find out who
// the advisors are.
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const email = normaliseEmail(body.email);
  if (!isEmail(email)) return jsonError("Please enter your email address", 400);
  const ip = getClientIp(request);

  if (body.code === undefined) {
    const [byEmail, byIp] = await Promise.all([isRateLimited(`board-code:${email}`, 600, 4), isRateLimited(`board-code-ip:${ip}`, 600, 12)]);
    if (byEmail || byIp) return jsonError("You asked for several codes. Wait 10 minutes and try again.", 429);
    await sendBoardCode(email);
    return NextResponse.json({ success: true });
  }

  const code = typeof body.code === "string" ? body.code.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) return jsonError("The code has 6 numbers", 400);
  const [byEmail, byIp] = await Promise.all([isRateLimited(`board-verify:${email}`, 600, 15), isRateLimited(`board-verify-ip:${ip}`, 600, 30)]);
  if (byEmail || byIp) return jsonError("Too many tries. Wait 10 minutes and try again.", 429);

  // The sign-in writes its cookies onto this response.
  const response = NextResponse.json({ success: true });
  const result = await signInWithBoardCode(request, response, email, code);
  return result.ok ? response : jsonError(result.error, 401);
}
