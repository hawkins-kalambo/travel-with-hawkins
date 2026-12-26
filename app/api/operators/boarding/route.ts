import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jsonError } from "@/lib/apiResponse";
import { requireOperatorUser } from "@/lib/operatorAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { malawiToday } from "@/lib/documentExpiry";
import { checkDepartureOwnership } from "@/lib/operatorDepartures";
import { addDays } from "@/lib/tripReviews";
import { countOfficeSeats, loadOfficeSeats } from "@/lib/officeSeatsServer";
import { isOfficeCode, OFFICE_SEAT_COLUMNS, officeSales, toBoardingPassenger, toOfficeSeat } from "@/lib/officeSeats";
import { loadStops } from "@/lib/operatorRoutes";
import { routeLabel, type NamedRoute } from "@/lib/routeNames";
import { checkBoarding, farePaid, parseBoardingActions, type BoardingPassenger } from "@/lib/tickets";

// Conductor mode.
//   GET                      -> the operator's trips from yesterday to tomorrow
//   GET ?departureId=        -> that trip's passengers with their ticket codes,
//                               saved on the conductor's phone for offline scanning
//   POST { actions: [...] }  -> boarding and cash taps, sent in a batch when
//                               there is signal; safe to send twice

const PASSENGER_COLUMNS =
  "id, booking_id, ticket_code, name, seats, pickup, journey_destination, dropoff_stop_id, status, booking_fee_status, payment_mode, fare_status, fare, boarded_at, departure_id, operator_id";

type Row = Record<string, unknown>;

function toPassenger(row: Row, seatNumbers: string[]): BoardingPassenger {
  return {
    bookingId: String(row.booking_id),
    ticketCode: (row.ticket_code as string | null) ?? null,
    name: String(row.name ?? "").trim() || "Passenger",
    seats: Number(row.seats) || 1,
    seatNumbers,
    boardingStop: (row.pickup as string | null) ?? null,
    getsOff: row.dropoff_stop_id ? (row.journey_destination as string | null) ?? null : null,
    status: String(row.status ?? "Booked"),
    bookingFeeStatus: String(row.booking_fee_status ?? "unpaid"),
    paymentMode: (row.payment_mode as string | null) ?? null,
    fareStatus: String(row.fare_status ?? "unpaid"),
    fare: Number(row.fare) || 0,
    boardedAt: (row.boarded_at as string | null) ?? null,
  };
}

export async function GET(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageBoarding");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const departureId = new URL(request.url).searchParams.get("departureId")?.trim() ?? "";

  if (!departureId) {
    const today = malawiToday();
    const { data: routes, error: routeError } = await supabaseAdmin
      .from("routes")
      .select("id, origin_district, destination_district, direction, university:universities(name)")
      .eq("operator_id", auth.operatorId);
    if (routeError) return jsonError("Unable to load trips", 500);
    const routeById = new Map((routes ?? []).map((r) => [String(r.id), r]));
    if (!routeById.size) return NextResponse.json({ success: true, today, trips: [] });

    const { data: deps, error } = await supabaseAdmin
      .from("route_departures")
      .select("id, route_id, travel_date, departure_time, capacity, status")
      .in("route_id", [...routeById.keys()])
      .gte("travel_date", addDays(today, -1))
      .lte("travel_date", addDays(today, 1))
      .eq("status", "published")
      .order("travel_date", { ascending: true })
      .order("departure_time", { ascending: true });
    if (error) return jsonError("Unable to load trips", 500);
    const ids = (deps ?? []).map((d) => String(d.id));
    const { data: bookings } = ids.length
      ? await supabaseAdmin.from("bookings").select("departure_id, seats, status, boarded_at").in("departure_id", ids)
      : { data: [] as Row[] };

    const office = await countOfficeSeats(ids);
    const { data: officeOn } = ids.length ? await supabaseAdmin.from("office_seats").select("departure_id").in("departure_id", ids).not("boarded_at", "is", null) : { data: [] as Row[] };

    const trips = (deps ?? []).map((d) => {
      const route = routeById.get(String(d.route_id));
      const live = (bookings ?? []).filter((b) => b.departure_id === d.id && !["Cancelled", "Expired"].includes(String(b.status)));
      return {
        id: d.id,
        label: route ? routeLabel(route as NamedRoute) : "Trip",
        travelDate: d.travel_date,
        departureTime: d.departure_time ? String(d.departure_time).slice(0, 5) : null,
        capacity: d.capacity,
        passengers: live.reduce((n, b) => n + (Number(b.seats) || 1), 0) + (office.get(String(d.id))?.sold ?? 0),
        boarded: live.filter((b) => b.boarded_at).reduce((n, b) => n + (Number(b.seats) || 1), 0) + (officeOn ?? []).filter((o) => o.departure_id === d.id).length,
      };
    });
    return NextResponse.json({ success: true, today, trips });
  }

  const ownership = await checkDepartureOwnership(departureId, auth.operatorId);
  if (ownership === "error") return jsonError("Unable to load the trip", 500);
  if (ownership === "not_found") return jsonError("Trip not found", 404);

  const [{ data: rows, error }, { data: seatRows }] = await Promise.all([
    supabaseAdmin.from("bookings").select(PASSENGER_COLUMNS).eq("departure_id", departureId).eq("operator_id", auth.operatorId),
    supabaseAdmin.from("booking_seats").select("booking_id, seat_label").eq("departure_id", departureId),
  ]);
  if (error) return jsonError("Unable to load passengers", 500);
  const seatsByBooking = new Map<string, string[]>();
  for (const s of seatRows ?? []) {
    const list = seatsByBooking.get(String(s.booking_id)) ?? [];
    list.push(String(s.seat_label));
    seatsByBooking.set(String(s.booking_id), list);
  }
  // People who bought at the office are on the conductor's list too.
  const [office, { data: trip }] = await Promise.all([loadOfficeSeats(departureId), supabaseAdmin.from("route_departures").select("route_id").eq("id", departureId).maybeSingle()]);
  if (!office) return jsonError("Unable to load passengers", 500);
  const stops = trip ? new Map((await loadStops([String(trip.route_id)])).map((stop) => [stop.id, stop.label])) : new Map<string, string>();

  const passengers = ((rows ?? []) as Row[])
    .map((row) => toPassenger(row, (seatsByBooking.get(String(row.id)) ?? []).sort((a, b) => Number(a) - Number(b))))
    .concat(officeSales(office).map((sale) => toBoardingPassenger(sale, stops)))
    .sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({ success: true, departureId, savedAt: new Date().toISOString(), passengers });
}

export async function POST(request: NextRequest) {
  const response = NextResponse.next();
  const auth = await requireOperatorUser(request, response, "manageBoarding");
  if (!auth.authorized) return jsonError(auth.error, auth.status);

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const actions = parseBoardingActions(body.actions);
  if (!actions) return jsonError("Send 1 to 200 boarding actions", 400);

  const bookingIds = Array.from(new Set(actions.map((a) => a.bookingId)));
  const { data: rows, error } = await supabaseAdmin.from("bookings").select(PASSENGER_COLUMNS).in("booking_id", bookingIds).eq("operator_id", auth.operatorId);
  if (error) return jsonError("Unable to record boarding", 500);
  const byId = new Map(((rows ?? []) as Row[]).map((r) => [String(r.booking_id), r]));

  // Seats sold at the office, by their sale code.
  const officeCodes = bookingIds.filter(isOfficeCode);
  const { data: officeRows, error: officeError } = officeCodes.length
    ? await supabaseAdmin.from("office_seats").select(OFFICE_SEAT_COLUMNS).in("sale_code", officeCodes).eq("operator_id", auth.operatorId)
    : { data: [] as Row[], error: null };
  if (officeError) return jsonError("Unable to record boarding", 500);

  const now = Date.now();
  const results: { id: string; ok: boolean; error?: string }[] = [];
  let boarded = 0;
  let cash = 0;
  let cashTotal = 0;

  for (const action of actions) {
    if (isOfficeCode(action.bookingId)) {
      const own = ((officeRows ?? []) as Row[]).filter((o) => o.sale_code === action.bookingId && String(o.departure_id) === action.departureId);
      if (!own.length) {
        results.push({ id: action.id, ok: false, error: "Not a passenger on this trip" });
        continue;
      }
      const at = new Date(Math.min(Date.parse(action.at), now)).toISOString();
      const column = action.type === "board" ? "boarded_at" : "cash_taken_at";
      const { data: done } = await supabaseAdmin
        .from("office_seats")
        .update(action.type === "board" ? { boarded_at: at, boarded_by: auth.user.id, updated_at: at } : { cash_taken_at: at, updated_at: at })
        .eq("sale_code", action.bookingId)
        .eq("operator_id", auth.operatorId)
        .is(column, null)
        .select("id");
      if (Array.isArray(done) && done.length) {
        if (action.type === "board") boarded += 1;
        else {
          cash += 1;
          cashTotal += officeSales(own.map(toOfficeSeat))[0]?.toPay ?? 0;
        }
      }
      results.push({ id: action.id, ok: true });
      continue;
    }
    const row = byId.get(action.bookingId);
    if (!row || String(row.departure_id) !== action.departureId) {
      results.push({ id: action.id, ok: false, error: "Not a passenger on this trip" });
      continue;
    }
    const passenger = toPassenger(row, []);
    const check = checkBoarding(passenger);
    if (!check.ok) {
      results.push({ id: action.id, ok: false, error: check.reason });
      continue;
    }
    // A phone clock that runs fast must not stamp the future.
    const at = new Date(Math.min(Date.parse(action.at), now)).toISOString();

    if (action.type === "board") {
      if (!passenger.boardedAt) {
        const { data: done } = await supabaseAdmin
          .from("bookings")
          .update({ boarded_at: at, boarded_by: auth.user.id })
          .eq("booking_id", action.bookingId)
          .eq("operator_id", auth.operatorId)
          .is("boarded_at", null)
          .select("booking_id");
        if (Array.isArray(done) && done.length) {
          boarded += 1;
          row.boarded_at = at;
        }
      }
      results.push({ id: action.id, ok: true });
      continue;
    }

    if (!farePaid(passenger)) {
      const { data: done } = await supabaseAdmin
        .from("bookings")
        .update({ fare_status: "cash_collected", fare_payment_method: "cash", fare_cash_collected_by: auth.user.id, fare_cash_collected_at: at })
        .eq("booking_id", action.bookingId)
        .eq("operator_id", auth.operatorId)
        .not("fare_status", "in", "(paid,cash_collected)")
        .select("booking_id");
      if (Array.isArray(done) && done.length) {
        cash += 1;
        cashTotal += check.fareDue;
        row.fare_status = "cash_collected";
      }
    }
    results.push({ id: action.id, ok: true });
  }

  if (boarded || cash) {
    await supabaseAdmin.from("audit_logs").insert({
      actor_user_id: auth.user.id,
      actor_role: "operator_staff",
      action: "operator_boarding_sync",
      entity_type: "route_departure",
      entity_id: actions[0].departureId,
      operator_id: auth.operatorId,
      new_value: { boarded, cashCollected: cash, cashTotal },
      metadata: { staffRole: auth.staffRole, actions: actions.length },
    });
  }

  return NextResponse.json({ success: true, results, boarded, cashCollected: cash });
}
