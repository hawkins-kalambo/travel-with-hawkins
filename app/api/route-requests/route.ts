import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { logError } from "@/lib/logger";
import { requireUniversityOperationsUser } from "@/lib/universityAdminAuth";
import { jsonError } from "@/lib/apiResponse";
import { isRateLimited } from "@/lib/rateLimit";
import { getClientIp } from "@/lib/clientIp";
import { normalizeMalawiPhone } from "@/lib/phoneNumbers";
import { isTown } from "@/lib/places";

// Customer-submitted "we don't run this corridor yet" requests (WhatsApp,
// and the website's "Text me when a bus is listed" form via POST below). Reviewed by a global operations admin — the table has no
// university, so a scoped university_admin has nothing to scope to.

const ROUTE_REQUEST_SELECT =
  "id, source, origin, destination, traveller_type, travel_date, requested_by_name, requested_by_phone, note, status, reviewed_by, reviewed_at, created_at, updated_at";

const STATUSES = ["new", "reviewing", "added", "declined"] as const;
type RouteRequestStatus = (typeof STATUSES)[number];

function isStatus(value: unknown): value is RouteRequestStatus {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

export async function GET(req: NextRequest) {
  const response = NextResponse.next();
  const access = await requireUniversityOperationsUser(req, response, "manageRoutes");
  if (!access.authorized) return jsonError(access.error, access.status);
  if (!access.isGlobal) return jsonError("Route requests are reviewed by a global operations admin", 403);

  try {
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    if (status && !isStatus(status)) {
      return jsonError("status must be new, reviewing, added or declined", 400);
    }

    let query = supabaseAdmin
      .from("route_requests")
      .select(ROUTE_REQUEST_SELECT)
      .order("created_at", { ascending: false })
      .limit(200);
    if (status) query = query.eq("status", status);

    const { data, error } = await query;
    if (error) throw error;
    return NextResponse.json({ success: true, requests: data ?? [] });
  } catch (error) {
    logError("Failed to load route requests", { error });
    return jsonError(error instanceof Error ? error.message : "Failed to load route requests");
  }
}

export async function PATCH(req: NextRequest) {
  const response = NextResponse.next();
  const access = await requireUniversityOperationsUser(req, response, "manageRoutes");
  if (!access.authorized) return jsonError(access.error, access.status);
  if (!access.isGlobal) return jsonError("Route requests are reviewed by a global operations admin", 403);

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id.trim() : "";
    const status = body.status;
    if (!id) return jsonError("id is required", 400);
    if (!isStatus(status)) {
      return jsonError("status must be new, reviewing, added or declined", 400);
    }

    const reviewed = status === "added" || status === "declined";
    const { data, error } = await supabaseAdmin
      .from("route_requests")
      .update({
        status,
        reviewed_by: reviewed ? access.user.id : null,
        reviewed_at: reviewed ? new Date().toISOString() : null,
      })
      .eq("id", id)
      .select(ROUTE_REQUEST_SELECT)
      .maybeSingle();

    if (error) throw error;
    if (!data) return jsonError("Route request not found", 404);
    return NextResponse.json({ success: true, request: data });
  } catch (error) {
    logError("Failed to update route request", { error });
    return jsonError(error instanceof Error ? error.message : "Unable to update route request");
  }
}

function cleanPlace(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

// Public: the /trips page's "Text me when a bus is listed" form. Anyone can
// leave a request, so it is rate-limited per IP and only stores what the
// admin queue needs to follow up.
export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  if (await isRateLimited(`route-request:${ip}`, 600, 5)) {
    return jsonError("Too many requests. Please wait a few minutes and try again.", 429);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError("Invalid request", 400);
  }

  const origin = cleanPlace(body.origin);
  const destination = cleanPlace(body.destination);
  const phone = normalizeMalawiPhone(body.phone);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const travelDate = typeof body.travelDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.travelDate) ? body.travelDate : null;

  if (origin.length < 2 || destination.length < 2) return jsonError("Choose where you're travelling from and to.", 400);
  if (origin === destination) return jsonError("From and To must be different places.", 400);
  if (!phone) return jsonError("Please enter a valid Malawi phone number.", 400);

  try {
    const { data, error } = await supabaseAdmin
      .from("route_requests")
      .insert({
        source: "web",
        origin,
        destination,
        traveller_type: isTown(origin) && isTown(destination) ? "general" : "student",
        travel_date: travelDate,
        requested_by_name: name || null,
        requested_by_phone: phone,
        note: null,
      })
      .select("id")
      .maybeSingle();
    if (error) throw error;
    return NextResponse.json({ success: true, id: data?.id ?? null });
  } catch (error) {
    logError("Failed to save route request", { error });
    return jsonError("We couldn't save your request right now. Please try again or message us on WhatsApp.");
  }
}
