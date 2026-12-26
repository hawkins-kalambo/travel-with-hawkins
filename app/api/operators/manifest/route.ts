import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { canTransitionJourneyStatus, parseJourneyStatus } from "@/lib/bookingLifecycle";
import type { JourneyStatus } from "@/lib/bookingTypes";
import { loadTripManifest } from "@/lib/tripManifest";
import { checkDepartureOwnership } from "@/lib/operatorDepartures";

// D15 (passenger manifest) — the boarding-day passenger list for ONE
// scheduled departure. Only capacity-checked structured-route bookings
// ever get a departure_id (app/api/bookings/route.ts) — taxi, car-hire,
// and unresolved/legacy intercity bookings never do, so this is
// inherently intercity-only.
export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const departureId = new URL(request.url).searchParams.get("departureId")?.trim();
  if (!departureId) return jsonError("departureId is required", 400);

  const result = await loadTripManifest(departureId, (route) => route.operator_id === auth.operatorId);
  if (!result.ok) return jsonError(result.error, result.status);
  return NextResponse.json({ success: true, ...result.manifest });
}

// D16 — the only journey statuses an operator may set. Cancelled (D17),
// Completed and the system-only Expired stay admin/system actions. Which
// move is legal from which status is NOT decided here: it reuses the exact
// admin rules in lib/bookingLifecycle.ts (canTransitionJourneyStatus), so
// e.g. an unpaid "Booked" passenger can't be moved to Boarding by anyone.
const OPERATOR_SETTABLE_STATUSES: readonly JourneyStatus[] = ["Boarding", "Departed", "Arrived"];

// D16 (operator boarding / journey-status actions) — moves every active
// passenger on ONE of the operator's own departures to Boarding, Departed or
// Arrived. All-or-nothing, like the admin trip-level PATCH in
// app/api/admin/bookings/route.ts: if any active booking can't legally make
// the move, nothing is changed and the blockers are returned (409).
// Cancelled/Expired bookings no longer hold a place on the trip and are
// skipped, never moved.
export async function PATCH(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageBoarding");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const departureId = typeof body.departureId === "string" ? body.departureId.trim() : "";
  if (!departureId) return jsonError("departureId is required", 400);

  const requestedStatus = parseJourneyStatus(body.status);
  if (!requestedStatus || !OPERATOR_SETTABLE_STATUSES.includes(requestedStatus)) {
    return jsonError("Operators can only set Boarding, Departed or Arrived", 400);
  }

  const ownership = await checkDepartureOwnership(departureId, auth.operatorId);
  if (ownership === "error") return jsonError("Unable to load departure", 500);
  if (ownership === "not_found") return jsonError("Departure not found", 404);

  const { data: bookingRows, error: bookingsError } = await supabaseAdmin
    .from("bookings")
    .select("*")
    .eq("departure_id", departureId)
    .eq("operator_id", auth.operatorId);

  if (bookingsError) return jsonError("Unable to load passengers", 500);

  const rows = (bookingRows ?? []) as Record<string, unknown>[];
  const active = rows
    .map((row) => ({ raw: row, booking: normalizeBookingRecord(row) }))
    .filter(({ booking }) => booking.status !== "Cancelled" && booking.status !== "Expired");

  if (!active.length) return jsonError("This departure has no active passengers", 409);

  const blockers = active
    .filter(({ booking }) => !canTransitionJourneyStatus(booking.status, requestedStatus))
    .map(({ booking }) => ({ bookingId: booking.bookingId, currentStatus: booking.status }));
  if (blockers.length) {
    return jsonError(`Cannot move every passenger to ${requestedStatus}`, 409, blockers);
  }

  const toMove = active.filter(({ booking }) => booking.status !== requestedStatus);
  if (!toMove.length) {
    return NextResponse.json({ success: true, updatedCount: 0, bookings: [], message: `Already ${requestedStatus}` });
  }

  const bookingIds = toMove.map(({ booking }) => booking.bookingId).filter((id): id is string => Boolean(id));
  // Guard against a race (e.g. an admin cancelling a passenger between the
  // read above and this write): only rows still in the status we validated
  // are moved, so a fresh cancellation is never overwritten.
  const expectedStatuses = Array.from(
    new Set(toMove.map(({ raw }) => raw.status).filter((value): value is string => typeof value === "string"))
  );

  const { data: updatedRows, error: updateError } = await supabaseAdmin
    .from("bookings")
    .update({ status: requestedStatus })
    .in("booking_id", bookingIds)
    .eq("departure_id", departureId)
    .eq("operator_id", auth.operatorId)
    .in("status", expectedStatuses)
    .select();

  if (updateError) {
    console.error("Operator journey-status update failed", { departureId, error: updateError.message });
    return jsonError("Unable to update passengers", 500);
  }

  const updated = ((updatedRows ?? []) as Record<string, unknown>[]).map((row) => normalizeBookingRecord(row));

  await Promise.all(
    updated.map(async (row) => {
      const previous = toMove.find(({ booking }) => booking.bookingId === row.bookingId);
      const { error } = await supabaseAdmin.from("audit_logs").insert({
        actor_user_id: auth.user.id,
        actor_role: "operator_staff",
        action: "operator_update_journey_status",
        entity_type: "booking",
        entity_id: row.bookingId ?? "unknown",
        operator_id: auth.operatorId,
        university_id: row.universityId ?? null,
        previous_value: { status: previous?.booking.status ?? null },
        new_value: { status: row.status },
        ip_address: request.headers.get("x-real-ip"),
        user_agent: request.headers.get("user-agent"),
        metadata: { departureId, staffRole: auth.staffRole },
      });
      // Same posture as the admin route: an audit-write failure must not turn
      // a successful update into a false error, but must stay visible.
      if (error) console.error("Failed to write operator journey-status audit log", error);
    })
  );

  return NextResponse.json({
    success: true,
    updatedCount: updated.length,
    bookings: updated,
    message: `${updated.length} passenger${updated.length === 1 ? "" : "s"} marked ${requestedStatus}`,
  });
}
