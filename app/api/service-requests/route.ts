import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { malawiToday } from "@/lib/documentExpiry";
import { parseServiceRequest } from "@/lib/serviceRequests";
import { createServiceRequest } from "@/lib/serviceRequestsServer";

// Public: the request forms for a taxi, an airport pickup or drop-off, car
// hire and tours. Saves the request and alerts the admin by SMS and email at
// once. Rate-limited per IP.
export async function POST(request: NextRequest) {
  if (await isRateLimited(`service-request:${getClientIp(request)}`, 600, 6)) {
    return jsonError("Too many requests. Please wait a few minutes, or message us on WhatsApp.", 429);
  }
  const body = await request.json().catch(() => null);
  const parsed = parseServiceRequest(body, malawiToday());
  if (!parsed.ok) return jsonError(parsed.error, 400);

  const saved = await createServiceRequest(parsed.request, "web");
  if (!saved) return jsonError("We couldn't send your request right now. Please try again, or message us on WhatsApp.", 500);
  return NextResponse.json({ success: true, reference: saved.reference }, { status: 201 });
}
