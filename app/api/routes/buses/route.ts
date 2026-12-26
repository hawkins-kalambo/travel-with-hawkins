import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { loadBuses } from "@/lib/busesServer";
import { isTown } from "@/lib/places";

// Bus choice part 3: the scheduled buses a traveller can pick for their
// route options on one date. Public; lib/busesServer.ts decides what it shows.
const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest) {
  if (await isRateLimited(`route-buses:${getClientIp(request)}`, 60, 60)) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }

  const params = new URL(request.url).searchParams;
  const routeIds = Array.from(
    new Set((params.get("routeIds") ?? "").split(",").map((id) => id.trim()).filter((id) => UUID.test(id)))
  ).slice(0, 20);
  const travelDate = params.get("travelDate")?.trim() ?? "";
  if (!routeIds.length) return jsonError("routeIds is required", 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate)) return jsonError("travelDate must be YYYY-MM-DD", 400);

  // Only part of the route: times and fares are for the traveller's stops.
  const from = params.get("from")?.trim() ?? "";
  const to = params.get("to")?.trim() ?? "";
  const between = isTown(from) && isTown(to) && from !== to ? { from, to } : undefined;

  const buses = await loadBuses(routeIds, travelDate, between);
  if (!buses) return jsonError("Unable to load buses right now", 500);
  return NextResponse.json({ success: true, buses });
}
