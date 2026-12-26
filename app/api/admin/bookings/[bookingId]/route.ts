import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { logError } from "@/lib/logger";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { historyLine } from "@/lib/adminBooking";
import { moveProblem } from "@/lib/adminTrips";
import { loadBusNames, loadCompanies } from "@/lib/adminTripsServer";
import { notifyCustomerOfJourneyChange } from "@/lib/bookingCancellation";
import { canRescheduleJourney, parseFutureTravelDate } from "@/lib/bookingLifecycle";
import { generateTripId, normalizeBookingRecord } from "@/lib/bookingServerUtils";
import { isDepartureInPast } from "@/lib/departureSchedule";
import { malawiToday } from "@/lib/documentExpiry";
import { countOfficeSeats, NO_OFFICE_SEATS } from "@/lib/officeSeatsServer";
import { payLink } from "@/lib/paymentReminders";
import { countReservedSeats } from "@/lib/seatAvailability";
import { canAccessUniversity, requireUniversityOperationsUser, type UniversityOperationsContext } from "@/lib/universityAdminAuth";

type Params = { params: Promise<{ bookingId: string }> };
type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" && value ? value : null);

async function findBooking(bookingId: string, auth: UniversityOperationsContext): Promise<Row | null> {
  const { data, error } = await supabaseAdmin.from("bookings").select("*").eq("booking_id", bookingId).maybeSingle();
  if (error) throw error;
  return data && canAccessUniversity(auth, (data as Row).university_id) ? (data as Row) : null;
}

/** Other buses on the same road this person could take, with the seats still free. */
async function otherBuses(booking: Row) {
  const routeId = text(booking.route_id);
  if (!routeId || !booking.departure_id || !canRescheduleJourney(booking.status)) return { buses: [], anyDay: false };
  const [{ data: route }, { data: trips }] = await Promise.all([
    supabaseAdmin.from("routes").select("id, status, university_id").eq("id", routeId).maybeSingle(),
    supabaseAdmin.from("route_departures").select("id, travel_date, departure_time, capacity, status").eq("route_id", routeId).in("status", ["published", "closed"]).gte("travel_date", malawiToday()).order("travel_date", { ascending: true }).order("departure_time", { ascending: true }).limit(60),
  ]);
  const open = ((trips ?? []) as Row[]).filter((trip) => trip.id !== booking.departure_id && !isDepartureInPast(String(trip.travel_date), text(trip.departure_time)));
  const ids = open.map((trip) => String(trip.id));
  const [{ data: taken }, office, names] = await Promise.all([
    ids.length ? supabaseAdmin.from("bookings").select("departure_id, seats, status, booking_fee_status, booking_expires_at").in("departure_id", ids) : Promise.resolve({ data: [] as Row[] }),
    countOfficeSeats(ids),
    loadBusNames(ids),
  ]);
  return {
    // A university road runs on any day a student asks for, so a day without a bus is fine.
    anyDay: Boolean(route?.university_id) && route?.status === "active",
    buses: open.map((trip) => {
      const held = countReservedSeats(((taken ?? []) as Row[]).filter((row) => row.departure_id === trip.id).map((row) => ({ seats: Number(row.seats) || 1, status: text(row.status), bookingFeeStatus: text(row.booking_fee_status), bookingExpiresAt: text(row.booking_expires_at) })));
      const own = office.get(String(trip.id)) ?? NO_OFFICE_SEATS;
      return { id: String(trip.id), travelDate: String(trip.travel_date).slice(0, 10), time: text(trip.departure_time)?.slice(0, 5) ?? null, bus: names.get(String(trip.id)) ?? null, stopped: trip.status === "closed", free: Math.max(0, Number(trip.capacity) - held - own.sold - own.kept) };
    }),
  };
}

/** Everything the team needs to answer a question about one booking. */
export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireUniversityOperationsUser(request, NextResponse.next(), "viewBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const bookingId = decodeURIComponent((await params).bookingId).trim();
  try {
    const row = await findBooking(bookingId, auth);
    if (!row) return jsonError("We could not find this booking", 404);
    const departureId = text(row.departure_id);
    // What an ambassador earns is for the head office only.
    const staff = auth.isGlobal && auth.role !== "viewer";
    const stopIds = [row.boarding_stop_id, row.dropoff_stop_id].filter(Boolean).map(String);
    const [companies, trip, seats, stops, payments, history, university, ambassador, commission, moves, buses] = await Promise.all([
      loadCompanies(),
      departureId ? supabaseAdmin.from("route_departures").select("departure_time, status, capacity").eq("id", departureId).maybeSingle() : null,
      supabaseAdmin.from("booking_seats").select("seat_label").eq("booking_id", String(row.id)),
      stopIds.length ? supabaseAdmin.from("route_stops").select("id, label").in("id", stopIds) : null,
      supabaseAdmin.from("payments").select("id, payment_type, provider, status, payment_method, provider_reference, expected_amount, paid_amount, paid_at, refunded_at, failure_reason, created_at").eq("booking_id", bookingId).order("created_at", { ascending: false }).limit(30),
      supabaseAdmin.from("audit_logs").select("id, actor_user_id, actor_role, action, previous_value, new_value, metadata, created_at").eq("entity_type", "booking").eq("entity_id", bookingId).order("created_at", { ascending: false }).limit(50),
      row.university_id ? supabaseAdmin.from("universities").select("name").eq("id", String(row.university_id)).maybeSingle() : null,
      row.ambassador_id && staff ? supabaseAdmin.from("ambassadors").select("full_name, referral_code").eq("id", String(row.ambassador_id)).maybeSingle() : null,
      staff ? supabaseAdmin.from("referrals").select("commission_amount, commission_status").eq("booking_id", bookingId).limit(1).maybeSingle() : null,
      otherBuses(row),
      departureId ? loadBusNames([departureId]) : null,
    ]);
    const entries = (history.data ?? []) as Row[];
    const people = [...new Set(entries.map((entry) => text(entry.actor_user_id)).filter((id): id is string => Boolean(id)))];
    const { data: names } = people.length ? await supabaseAdmin.from("profiles").select("id, full_name").in("id", people) : { data: [] as Row[] };
    const nameOf = new Map(((names ?? []) as Row[]).map((person) => [String(person.id), text(person.full_name)]));
    const stopName = new Map(((stops?.data ?? []) as Row[]).map((stop) => [String(stop.id), String(stop.label)]));
    const booking = normalizeBookingRecord(row);
    return NextResponse.json({
      success: true,
      booking: { ...booking, bookingSource: text(row.booking_source), boardedAt: text(row.boarded_at), serviceType: text(row.service_type) },
      seatNumbers: ((seats.data ?? []) as Row[]).map((seat) => String(seat.seat_label)).sort((a, b) => Number(a) - Number(b)),
      getsOn: stopName.get(String(row.boarding_stop_id)) ?? null,
      getsOff: stopName.get(String(row.dropoff_stop_id)) ?? null,
      company: companies.get(String(row.operator_id)) ?? null,
      university: text(university?.data?.name),
      trip: trip?.data ? { time: text(trip.data.departure_time)?.slice(0, 5) ?? null, status: trip.data.status, bus: buses?.get(departureId!) ?? null } : null,
      payments: ((payments.data ?? []) as Row[]).map((payment) => ({ id: payment.id, what: payment.payment_type, how: payment.provider === "manual" ? payment.payment_method : payment.provider, status: payment.status, amount: Number(payment.paid_amount ?? payment.expected_amount) || 0, reference: text(payment.provider_reference), at: payment.paid_at ?? payment.created_at, refundedAt: payment.refunded_at, problem: text(payment.failure_reason) })),
      history: entries.map((entry) => ({ id: entry.id, what: historyLine({ action: String(entry.action), previous_value: entry.previous_value, new_value: entry.new_value }), who: nameOf.get(String(entry.actor_user_id)) ?? null, reason: text((entry.metadata as Row | null)?.cancellationReason), at: entry.created_at })),
      moved: entries.filter((entry) => entry.action === "move_booking" || entry.action === "reschedule_booking").length,
      ambassador: ambassador?.data ? { name: ambassador.data.full_name, code: ambassador.data.referral_code, amount: Number(commission?.data?.commission_amount) || 0, status: commission?.data?.commission_status ?? null } : null,
      moves,
      payLink: payLink(bookingId),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logError("Admin booking could not be loaded", { bookingId, error: error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error) });
    return jsonError("We could not load this booking. Try again.", 500);
  }
}

// PATCH { departureId } or { travelDate }: moves the person to another bus on
// the same road. The seat, the bus and the date change together in the database
// (move_booking), or nothing changes.
export async function PATCH(request: NextRequest, { params }: Params) {
  const auth = await requireUniversityOperationsUser(request, NextResponse.next(), "manageBookings");
  if (!auth.authorized) return jsonError(auth.error, auth.status);
  const bookingId = decodeURIComponent((await params).bookingId).trim();
  const body = ((await request.json().catch(() => null)) ?? {}) as Row;
  let departureId = text(body.departureId);
  const travelDate = body.travelDate === undefined ? null : parseFutureTravelDate(body.travelDate);
  if (!departureId && !travelDate) return jsonError("Choose the bus or the day", 400);
  if (departureId && !/^[0-9a-f-]{36}$/i.test(departureId)) return jsonError("Choose the bus or the day", 400);

  const before = await findBooking(bookingId, auth).catch(() => undefined);
  if (before === undefined) return jsonError("We could not load this booking. Try again.", 500);
  if (!before) return jsonError("We could not find this booking", 404);
  if (!before.departure_id) return jsonError("This booking has no bus yet", 409);

  if (!departureId) {
    const { data: route } = await supabaseAdmin.from("routes").select("university_id, status").eq("id", String(before.route_id)).maybeSingle();
    if (!route?.university_id || route.status !== "active") return jsonError("Choose one of the buses on this road", 409);
    const { data: settings } = await supabaseAdmin.from("settings").select("max_seats").order("updated_at", { ascending: false }).limit(1).maybeSingle();
    const { data: made, error } = await supabaseAdmin.rpc("get_or_create_route_departure", { p_route_id: before.route_id, p_travel_date: travelDate, p_default_capacity: Number(settings?.max_seats) || null });
    const slot = (Array.isArray(made) ? made[0] : made) as { outcome?: string; departure_id?: string } | null;
    if (error || slot?.outcome !== "ready" || !slot.departure_id) return jsonError("That day is not possible. Choose another day.", 409);
    departureId = slot.departure_id;
  }

  const { data: trips } = await supabaseAdmin.from("route_departures").select("id, travel_date, departure_time").in("id", [departureId, String(before.departure_id)]);
  const when = (id: string) => {
    const trip = ((trips ?? []) as Row[]).find((one) => one.id === id);
    return trip ? `${String(trip.travel_date).slice(0, 10)}${trip.departure_time ? ` at ${String(trip.departure_time).slice(0, 5)}` : ""}` : "";
  };
  const target = ((trips ?? []) as Row[]).find((trip) => trip.id === departureId);
  if (!target) return jsonError(moveProblem("trip_unavailable"), 409);
  const { data, error } = await supabaseAdmin.rpc("move_booking", { p_booking_id: bookingId, p_departure_id: departureId, p_trip_id: generateTripId(String(before.destination ?? ""), String(target.travel_date)) });
  const result = (Array.isArray(data) ? data[0] : data) as { outcome?: string; reason?: string; seat_labels?: string[] | null } | null;
  if (error || !result) {
    logError("Booking could not be moved", { bookingId, error: error?.message ?? "no answer" });
    return jsonError(moveProblem(null), 500);
  }
  if (result.outcome !== "moved") return jsonError(moveProblem(result.reason), 409);

  const { data: row } = await supabaseAdmin.from("bookings").select("*").eq("booking_id", bookingId).single();
  const after = normalizeBookingRecord(row as Row);
  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: auth.user.id,
    actor_role: auth.role,
    action: "move_booking",
    entity_type: "booking",
    entity_id: bookingId,
    operator_id: before.operator_id ?? null,
    university_id: before.university_id ?? null,
    previous_value: { departure_id: before.departure_id, travel_date: before.travel_date },
    new_value: { departure_id: departureId, travel_date: after.travelDate, seats: result.seat_labels ?? [] },
  });
  await Promise.allSettled([notifyCustomerOfJourneyChange({ previous: before, updated: { ...after, travelDate: when(departureId) }, previousTravelDate: when(String(before.departure_id)) || String(before.travel_date ?? "").slice(0, 10) })]);
  return NextResponse.json({ success: true, travelDate: after.travelDate, seatNumbers: result.seat_labels ?? [] });
}
