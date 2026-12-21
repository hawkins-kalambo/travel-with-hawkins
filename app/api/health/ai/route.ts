import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { getClientIp } from "@/lib/clientIp";
import { isRateLimited } from "@/lib/rateLimit";
import { checkAiServices } from "@/lib/whatsapp/ai/chatClient";

// GET /api/health/ai — is the chat assistant's AI answering? Checks each
// AI service (Gemini, then the Groq fallback) with a tiny request and says
// which ones work. Returns no keys and no customer data. Tightly limited, as
// each check is a (very small) paid or quota-counted request.
export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  if (await isRateLimited(`ai-health:${ip}`, 600, 3)) return jsonError("Too many checks. Try again in a few minutes.", 429);
  if (await isRateLimited("ai-health:all", 3600, 30)) return jsonError("Too many checks this hour.", 429);

  const result = await checkAiServices();
  const working = result.services.find((s) => s.ok)?.provider ?? null;
  return NextResponse.json(
    { success: true, configured: result.configured, answeringWith: working, services: result.services },
    { headers: { "Cache-Control": "no-store" } }
  );
}
