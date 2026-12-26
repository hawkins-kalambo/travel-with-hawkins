import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import {
  canRescheduleJourney,
  canTransitionJourneyStatus,
  parseFutureTravelDate,
  parseJourneyStatus,
} from "@/lib/bookingLifecycle";
import { hasCustomerPayment, notifyCustomerOfJourneyChange, reverseCommissionsForCancelledBookings } from "@/lib/bookingCancellation";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { generateTripId, normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { jsonError } from "@/lib/apiResponse";
import {
  requireUniversityOperationsUser,
} from "@/lib/universityAdminAuth";

function getIdentifier(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  return undefined;
}

async function writeBookingAudit(args: {
  request: NextRequest;
  actorUserId: string;
  actorRole: string;
  action: string;
  entityId: string;
  previousValue: unknown;
  newValue: unknown;
  metadata?: Record<string, unknown>;
  universityId?: string;
}) {
  const { error } = await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: args.actorUserId,
    actor_role: args.actorRole,
    action: args.action,
    entity_type: "booking",
    entity_id: args.entityId,
    previous_value: args.previousValue,
    new_value: args.newValue,
    ip_address: args.request.headers.get("x-real-ip"),
    user_agent: args.request.headers.get("user-agent"),
    metadata: args.metadata ?? {},
    university_id: args.universityId ?? null,
  });

  // Auditing must not turn a successful operational update into a false
  // failure, but it must remain visible in server logs for investigation.
  if (error) console.error("Failed to write booking audit log", error);
}


// Operator names and scheduled-bus details for the grouped Bookings view.
// Best-effort: if any lookup fails the page still gets its bookings.
async function loadBookingContext(bookings: { operatorId?: string; departureId?: string }[]) {
  const operatorNames: Record<string, string> = {};
  // Companies we only try things out with, so pages can leave them out of the money.
  const testOperators: string[] = [];
  const departures: Record<string, { departureTime: string | null; busName: string | null; registration: string | null }> = {};

  try {
    const { data: operators } = await supabaseAdmin.from("operators").select("id, display_name, is_test");
    for (const operator of operators ?? []) {
      operatorNames[operator.id as string] = String(operator.display_name ?? "");
      if (operator.is_test === true) testOperators.push(String(operator.id));
    }

    const departureIds = [...new Set(bookings.map((booking) => booking.departureId).filter((id): id is string => Boolean(id)))];
    if (departureIds.length > 0) {
      const [{ data: slots }, { data: links }] = await Promise.all([
        supabaseAdmin.from("route_departures").select("id, departure_time").in("id", departureIds),
        supabaseAdmin.from("departure_vehicles").select("departure_id, vehicle_id").in("departure_id", departureIds),
      ]);
      const vehicleIds = [...new Set((links ?? []).map((link) => link.vehicle_id as string))];
      const { data: vehicles } = vehicleIds.length
        ? await supabaseAdmin.from("vehicles").select("id, display_name, make, model, registration_number").in("id", vehicleIds)
        : { data: [] as Record<string, unknown>[] };
      const vehicleById = new Map((vehicles ?? []).map((vehicle) => [vehicle.id as string, vehicle]));
      const vehicleByDeparture = new Map((links ?? []).map((link) => [link.departure_id as string, vehicleById.get(link.vehicle_id as string)]));

      for (const slot of slots ?? []) {
        const vehicle = vehicleByDeparture.get(slot.id as string);
        const busName = vehicle
          ? String(vehicle.display_name || [vehicle.make, vehicle.model].filter(Boolean).join(" ") || "") || null
          : null;
        departures[slot.id as string] = {
          departureTime: (slot.departure_time as string | null) ?? null,
          busName,
          registration: vehicle ? ((vehicle.registration_number as string | null) ?? null) : null,
        };
      }
    }
  } catch (error) {
    console.error("Failed to load booking context", error);
  }

  return { operatorNames, testOperators, departures };
}

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireUniversityOperationsUser(request, response, "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  try {
    const auditBookingId = new URL(request.url).searchParams.get("auditBookingId")?.trim();
    if (auditBookingId) {
      let bookingScopeQuery = supabaseAdmin
        .from("bookings")
        .select("booking_id")
        .eq("booking_id", auditBookingId);
      if (!auth.isGlobal) bookingScopeQuery = bookingScopeQuery.in("university_id", auth.universityIds);
      const { data: scopedBooking, error: scopedBookingError } = await bookingScopeQuery.maybeSingle();
      if (scopedBookingError) return jsonError("Unable to verify booking access", 500);
      if (!scopedBooking) return jsonError("Booking not found", 404);

      const { data: history, error: historyError } = await supabaseAdmin
        .from("audit_logs")
        .select("id, actor_role, action, previous_value, new_value, metadata, created_at")
        .eq("entity_type", "booking")
        .eq("entity_id", auditBookingId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (historyError) return jsonError("Unable to load booking history", 500);
      return NextResponse.json({ success: true, history: history ?? [] });
    }

    let bookingsQuery = supabaseAdmin
      .from("bookings")
      .select("*")
      .order("created_at", { ascending: false });
    // A university-scoped admin's `.in("university_id", auth.universityIds)`
    // filter matches only rows with a non-null university_id, so taxi and
    // car-hire bookings (which never set university_id) are invisible to
    // them here. This is intentional, not a bug: a university admin's role
    // is scoped to "my university's intercity operations," not the national
    // marketplace — taxi/car-hire are surfaced to global admins only. See
    // docs/marketplace-expansion/phase3-gap-and-continuation-plan.md (A11).
    if (!auth.isGlobal) bookingsQuery = bookingsQuery.in("university_id", auth.universityIds);
    const { data, error } = await bookingsQuery;

    if (error) {
      console.error("Failed to load admin bookings", error);
      return jsonError("Unable to load bookings", 500);
    }

    const bookings = (data ?? []).map((row) => normalizeBookingRecord(row as Record<string, unknown>));
    const context = await loadBookingContext(bookings);

    return NextResponse.json({
      success: true,
      bookings,
      ...context,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unknown error");
  }
}

export async function PATCH(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireUniversityOperationsUser(request, response, "manageBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const bookingId = getIdentifier(body.bookingId);
    // Everyone on one trip: a bus, or the people of one company who have none.
    const departureId = getIdentifier(body.departureId);
    const tripId = getIdentifier(body.tripId);
    const companyId = getIdentifier(body.companyId);
    const requestedStatus = body.status === undefined ? undefined : parseJourneyStatus(body.status);
    const requestedTravelDate = body.travelDate === undefined ? undefined : parseFutureTravelDate(body.travelDate);
    const cancellationReason = typeof body.cancellationReason === "string" ? body.cancellationReason.trim() : "";
    const paymentNotes = typeof body.paymentNotes === "string" ? body.paymentNotes.trim() : undefined;
    const requestedFare = body.fare === undefined ? undefined : body.fare;

    if ([bookingId, departureId, tripId].filter(Boolean).length !== 1) {
      return jsonError("Provide exactly one of bookingId, departureId or tripId", 400);
    }
    if (body.status !== undefined && !requestedStatus) {
      return jsonError("Unsupported journey status", 400);
    }
    // "Expired" is system-only (see expire_overdue_bookings() in
    // db/migrations/2026_08_19_web_capacity_and_booking_expiry.sql) — an
    // admin's manual equivalent is already "Cancelled", so this is
    // deliberately excluded from the manual transition set even though
    // canTransitionJourneyStatus would otherwise permit it.
    if (requestedStatus === "Expired") {
      return jsonError("Expired is a system-only status and cannot be set manually", 400);
    }
    if (body.travelDate !== undefined && !requestedTravelDate) {
      return jsonError("Travel date must be a valid date that is not in the past", 400);
    }
    if (requestedStatus === "Cancelled" && (cancellationReason.length < 5 || cancellationReason.length > 500)) {
      return jsonError("Cancellation reason must be between 5 and 500 characters", 400);
    }
    if (requestedTravelDate && !bookingId) {
      return jsonError("Rescheduling requires a single bookingId", 400);
    }
    if (requestedFare !== undefined && !(typeof requestedFare === "number" && Number.isFinite(requestedFare) && requestedFare > 0)) {
      return jsonError("Fare must be a positive number", 400);
    }
    if (requestedFare !== undefined && !bookingId) {
      return jsonError("Setting a fare requires a single bookingId", 400);
    }
    if (!requestedStatus && !requestedTravelDate && paymentNotes === undefined && requestedFare === undefined) {
      return jsonError("No supported update fields provided", 400);
    }

    let lookup = supabaseAdmin.from("bookings").select("*");
    if (bookingId) lookup = lookup.eq("booking_id", bookingId);
    else if (departureId) lookup = lookup.eq("departure_id", departureId);
    else {
      // The same road on the same day gives the same trip number to every
      // company, so the company is part of the question. People on a bus are
      // reached through their bus.
      lookup = lookup.eq("trip_id", tripId!).is("departure_id", null);
      lookup = companyId ? lookup.eq("operator_id", companyId) : lookup.is("operator_id", null);
    }
    if (!auth.isGlobal) lookup = lookup.in("university_id", auth.universityIds);
    const { data: foundRows, error: lookupError } = await lookup;

    if (lookupError) {
      console.error("Failed to load booking before admin update", lookupError);
      return jsonError("Unable to load booking", 500);
    }
    if (!foundRows?.length) return jsonError(bookingId ? "Booking not found" : "Nobody is booked on this trip", 404);
    // Cancelled and expired bookings hold no seat, so a change to the trip skips them.
    const existingRows = bookingId ? foundRows : foundRows.filter((row) => row.status !== "Cancelled" && row.status !== "Expired");
    if (!existingRows.length) return jsonError("Nobody is booked on this trip", 409);

    if (requestedStatus) {
      const invalidRows = existingRows
        .map((row) => normalizeBookingRecord(row as Record<string, unknown>))
        .filter((booking) => !canTransitionJourneyStatus(booking.status, requestedStatus))
        .map((booking) => ({ bookingId: booking.bookingId, currentStatus: booking.status }));

      if (invalidRows.length) {
        return jsonError(`Cannot move every selected booking to ${requestedStatus}`, 409, invalidRows);
      }
    }

    const existingBookings = existingRows.map((row) => normalizeBookingRecord(row as Record<string, unknown>));
    if (requestedTravelDate && !canRescheduleJourney(existingBookings[0]?.status)) {
      return jsonError("Only booked or confirmed journeys can be rescheduled", 409);
    }
    // Changing only the date would leave the person on the old bus.
    if (requestedTravelDate && existingBookings[0]?.departureId) {
      return jsonError("Choose the bus this person moves to", 409);
    }
    if (requestedFare !== undefined) {
      const fareStatus = existingBookings[0]?.fareStatus;
      if (fareStatus === "paid" || fareStatus === "cash_collected") {
        return jsonError("Fare is already settled and cannot be edited", 409);
      }
    }

    const updatePayload: Record<string, unknown> = {};
    if (requestedStatus) updatePayload.status = requestedStatus;
    if (paymentNotes !== undefined) updatePayload.payment_notes = paymentNotes;
    if (requestedFare !== undefined) updatePayload.fare = requestedFare;
    if (requestedTravelDate) {
      updatePayload.travel_date = requestedTravelDate;
      updatePayload.trip_id = generateTripId(existingBookings[0]?.destination, requestedTravelDate);
    }

    let update = supabaseAdmin.from("bookings").update(updatePayload);
    // Only the bookings checked above, and only if nobody changed them since.
    update = update.in("booking_id", existingRows.map((row) => String(row.booking_id))).in("status", [...new Set(existingRows.map((row) => String(row.status)))]);
    if (!auth.isGlobal) update = update.in("university_id", auth.universityIds);
    const { data: updatedRows, error: updateError } = await update.select();

    if (updateError) {
      console.error("Admin booking update failed", updateError);
      return jsonError("Unable to update booking", 500);
    }

    const normalizedRows = (updatedRows ?? []).map((row) => normalizeBookingRecord(row as Record<string, unknown>));
    let commissionReversal: { reversed: number; needsManualReview: string[] } | undefined;

    if (requestedStatus === "Cancelled") {
      const bookingIds = normalizedRows.map((row) => row.bookingId).filter((id): id is string => Boolean(id));
      if (bookingIds.length) {
        commissionReversal = await reverseCommissionsForCancelledBookings(bookingIds, cancellationReason);
      }
    }

    await Promise.all(
      normalizedRows.map((row) => {
        const previous = existingRows.find((item) => String(item.booking_id) === row.bookingId);
        return writeBookingAudit({
          request,
          actorUserId: auth.user!.id,
          actorRole: auth.role!,
          action:
            requestedStatus === "Cancelled"
              ? "cancel_booking"
              : requestedTravelDate
                ? "reschedule_booking"
                : "update_booking",
          entityId: row.bookingId ?? departureId ?? tripId ?? "unknown",
          previousValue: previous ?? null,
          newValue: row,
          metadata: {
            scope: bookingId ? "booking" : "trip",
            refundRequired: requestedStatus === "Cancelled" ? hasCustomerPayment(row) : undefined,
            previousTripId: previous?.trip_id ?? null,
            tripId: row.tripId,
            previousTravelDate: previous?.travel_date ?? null,
            travelDate: row.travelDate,
            cancellationReason: requestedStatus === "Cancelled" ? cancellationReason : undefined,
          },
          universityId: row.universityId,
        });
      })
    );

    if (requestedStatus === "Cancelled" || requestedTravelDate) {
      await Promise.allSettled(normalizedRows.map((row) => {
        const previous = existingRows.find((item) => String(item.booking_id) === row.bookingId) as Record<string, unknown> | undefined;
        if (!previous) return Promise.resolve();
        return notifyCustomerOfJourneyChange({
          previous,
          updated: row,
          cancellationReason: requestedStatus === "Cancelled" ? cancellationReason : undefined,
          previousTravelDate: typeof previous.travel_date === "string" ? previous.travel_date : undefined,
        });
      }));
    }

    return NextResponse.json({
      success: true,
      booking: bookingId ? normalizedRows[0] : undefined,
      bookings: normalizedRows,
      updatedCount: normalizedRows.length,
      commissionReversal,
      refundsNeeded: requestedStatus === "Cancelled" ? normalizedRows.filter((row) => hasCustomerPayment(row)).map((row) => row.bookingId) : [],
      message: bookingId ? "Booking updated" : `${normalizedRows.length} trip bookings updated`,
    });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unknown error");
  }
}

export async function DELETE(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireUniversityOperationsUser(request, response, "manageBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  if (auth.role !== "super_admin") {
    return jsonError("Only super admins can permanently delete bookings", 403);
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const bookingId = getIdentifier(body.bookingId);
    if (!bookingId) return jsonError("bookingId is required", 400);

    const { data: existing, error: lookupError } = await supabaseAdmin
      .from("bookings")
      .select("*")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (lookupError) {
      console.error("Failed to load booking before permanent deletion", lookupError);
      return jsonError("Unable to load booking", 500);
    }
    if (!existing) return jsonError("Booking not found", 404);

    const booking = normalizeBookingRecord(existing as Record<string, unknown>);
    if (booking.status !== "Cancelled") {
      return jsonError("Only cancelled bookings can be permanently deleted", 409);
    }

    const { data: deleted, error: deleteError } = await supabaseAdmin
      .from("bookings")
      .delete()
      .eq("booking_id", bookingId)
      .eq("status", existing.status)
      .select("booking_id")
      .maybeSingle();

    if (deleteError) {
      console.error("Failed to permanently delete cancelled booking", deleteError);
      return jsonError("Unable to delete booking", 500);
    }
    if (!deleted) return jsonError("Booking changed before it could be deleted", 409);

    await writeBookingAudit({
      request,
      actorUserId: auth.user.id,
      actorRole: auth.role,
      action: "permanently_delete_booking",
      entityId: bookingId,
      previousValue: existing,
      newValue: null,
      metadata: { previousStatus: booking.status },
      universityId: booking.universityId,
    });

    return NextResponse.json({ success: true, message: "Cancelled booking permanently deleted" });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Unknown error");
  }
}
