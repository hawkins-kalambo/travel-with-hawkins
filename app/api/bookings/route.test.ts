import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Guards the actual runtime mechanism behind every Phase 3 launch-safety
// kill switch (feature flags, operator pause): each check must reject
// BEFORE any database or RPC call happens. Every stub below throws on any
// access it doesn't expect, so an accidental DB/RPC call surfaces as a
// loud test failure rather than silently passing.

let flagState: Record<string, boolean> = {};

mock.module("@/lib/featureFlags", {
  exports: {
    isFeatureEnabled: async (key: string) => Boolean(flagState[key]),
  },
});

type RouteRow = Record<string, unknown> | null;
let routesRow: RouteRow = null;
let carHireListingRow: RouteRow = null;
// Set by the fare-per-seat test: lets a booking go all the way to being saved.
let insertedBooking: Record<string, unknown> | null = null;
let allowInsert = false;
// Set by the boarding-stop tests: the chosen trip and the stop asked for.
let departureRow: Record<string, unknown> | null = null;
let stopRow: Record<string, unknown> | null = null;
let rpcPickup: unknown = null;

// settings is the only table read before the branch dispatch (see
// app/api/bookings/route.ts's unconditional `.from("settings")...` call
// right after validation) — every test needs it to resolve. `routes` is
// only needed by the operator-pause tests below.
function makeSettingsBuilder() {
  const builder = {
    select: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: async () => ({ data: { booking_fee: 5000, max_seats: 14 }, error: null }),
  };
  return builder;
}

function makeRoutesBuilder() {
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: async () => ({ data: routesRow, error: null }),
  };
  return builder;
}

function fromImpl(table: string): unknown {
  if (table === "settings") return makeSettingsBuilder();
  if (allowInsert && table === "bookings") {
    // The database function saved the row with the per-seat fare; the
    // route's follow-up update must leave it per seat.
    const saved = { booking_id: "TWH-TEST", seats: 2, fare: 35000, booking_fee_amount: 5000 };
    const builder = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: async () => ({ data: saved, error: null }),
      update: (patch: Record<string, unknown>) => {
        insertedBooking = { ...saved, ...patch };
        return builder;
      },
      single: async () => ({ data: insertedBooking, error: null }),
    };
    return builder;
  }
  if (table === "routes" && routesRow) return makeRoutesBuilder();
  if (table === "route_departures" && departureRow) {
    const builder = { select: () => builder, eq: () => builder, maybeSingle: async () => ({ data: departureRow, error: null }) };
    return builder;
  }
  if (table === "route_stops") {
    const builder = { select: () => builder, eq: () => builder, maybeSingle: async () => ({ data: stopRow, error: null }) };
    return builder;
  }
  if (table === "car_hire_listings" && carHireListingRow) {
    const builder = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: async () => ({ data: carHireListingRow, error: null }),
    };
    return builder;
  }
  throw new Error(`unexpected table access in this test: ${table}`);
}

mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => fromImpl(table),
      rpc: async (name: string, args?: Record<string, unknown>) => {
        if (name === "create_capacity_checked_booking") {
          rpcPickup = args?.p_pickup;
          rpcSeatLabels = args?.p_seat_labels;
          if (seatTaken) return { data: [{ outcome: "rejected", reason: "seat_taken", seat_labels: ["4"] }], error: null };
        }
        // A dedupe outage fails open (see the route), which is all the
        // fare-per-seat test needs to reach the insert.
        if (allowInsert && name === "claim_booking_dedupe") return { data: null, error: { message: "not in this test" } };
        if (allowInsert && name === "get_or_create_route_departure") return { data: [{ outcome: "ready", departure_id: "dep-1" }], error: null };
        if (allowInsert && name === "create_capacity_checked_booking") return { data: [{ outcome: "created", booking_id: "TWH-TEST", fare: 35000, booking_fee: 5000, seat_labels: args?.p_seat_labels ?? [] }], error: null };
        throw new Error(`unexpected rpc call in this test: ${name}`);
      },
    },
  },
});

let rpcSeatLabels: unknown = undefined;
let seatTaken = false;

const { POST } = await import("./route.ts");

function makeRequest(body: Record<string, unknown>) {
  return new Request("https://example.com/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];
}

const SERVICE_UNAVAILABLE_MESSAGE = "This service is temporarily unavailable. Please try again later or contact support.";

const baseBody = {
  name: "Test User",
  phone: "0991234567",
  destination: "Somewhere",
  travelDate: "2026-09-01",
  seats: 1,
};

test.beforeEach(() => {
  flagState = {};
  routesRow = null;
  carHireListingRow = null;
  insertedBooking = null;
  allowInsert = false;
  departureRow = null;
  stopRow = null;
  rpcPickup = null;
  rpcSeatLabels = undefined;
  seatTaken = false;
});

function generalRoute() {
  return {
    id: "route-1", fare: 35000, status: "active", operator_id: "op-1", university_id: null, route_type: "general",
    destination_district: "Mzuzu City", pickup_point_id: null, district_pickup_point_id: null, origin_district: "Karonga",
    direction: null, commission_amount: 0, commission_type: "fixed", operator: { status: "active" }, university: null,
    pickupPoint: null, districtPickupPoint: null,
  };
}

test("POST saves the boarding stop and builds the pickup time from the trip", async () => {
  flagState.public_intercity_enabled = true;
  allowInsert = true;
  routesRow = generalRoute();
  departureRow = { id: "11111111-1111-1111-1111-111111111111", route_id: "route-1", travel_date: "2027-01-15", departure_time: "05:00:00", status: "published" };
  stopRow = { id: "stop-2", route_id: "route-1", label: "Uliwa", minutes_after_start: 40 };
  const res = await POST(makeRequest({ ...baseBody, travelDate: "2027-01-15", routeId: "route-1", departureId: departureRow.id, boardingStopId: "stop-2", pickup: "anything the browser says" }));
  assert.ok(insertedBooking, `booking was not saved (status ${res.status}: ${JSON.stringify(await res.clone().json())})`);
  assert.equal(insertedBooking.boarding_stop_id, "stop-2");
  assert.equal(rpcPickup, "Uliwa, 05:40");
});

test("POST passes the chosen seats to the booking function", async () => {
  flagState.public_intercity_enabled = true;
  allowInsert = true;
  routesRow = generalRoute();
  departureRow = { id: "11111111-1111-1111-1111-111111111111", route_id: "route-1", travel_date: "2027-01-15", departure_time: "05:00:00", status: "published" };
  await POST(makeRequest({ ...baseBody, seats: 2, travelDate: "2027-01-15", routeId: "route-1", departureId: departureRow.id, seatLabels: ["3", "4"] }));
  assert.deepEqual(rpcSeatLabels, ["3", "4"]);
  assert.ok(insertedBooking, "booking was saved");
});

test("POST without chosen seats doesn't send seat numbers, and a taken seat is a 409", async () => {
  flagState.public_intercity_enabled = true;
  allowInsert = true;
  routesRow = generalRoute();
  departureRow = { id: "11111111-1111-1111-1111-111111111111", route_id: "route-1", travel_date: "2027-01-15", departure_time: "05:00:00", status: "published" };
  await POST(makeRequest({ ...baseBody, travelDate: "2027-01-15", routeId: "route-1", departureId: departureRow.id }));
  assert.equal(rpcSeatLabels, undefined);

  const wrongCount = await POST(makeRequest({ ...baseBody, seats: 2, travelDate: "2027-01-15", routeId: "route-1", departureId: departureRow.id, seatLabels: ["3"] }));
  assert.equal(wrongCount.status, 400);

  seatTaken = true;
  const taken = await POST(makeRequest({ ...baseBody, travelDate: "2027-01-15", routeId: "route-1", departureId: departureRow.id, seatLabels: ["4"] }));
  assert.equal(taken.status, 409);
  assert.match((await taken.json()).error, /Seat 4 was just taken/);
});

test("POST refuses a boarding stop from another route", async () => {
  flagState.public_intercity_enabled = true;
  allowInsert = true;
  routesRow = generalRoute();
  departureRow = { id: "11111111-1111-1111-1111-111111111111", route_id: "route-1", travel_date: "2027-01-15", departure_time: "05:00:00", status: "published" };
  stopRow = { id: "stop-x", route_id: "some-other-route", label: "Elsewhere", minutes_after_start: 10 };
  const res = await POST(makeRequest({ ...baseBody, travelDate: "2027-01-15", routeId: "route-1", departureId: departureRow.id, boardingStopId: "stop-x" }));
  assert.equal(res.status, 400);
  assert.equal(insertedBooking, null);
});

test("POST stores the per-seat fare, and payment charges it for every seat", async () => {
  flagState.public_intercity_enabled = true;
  allowInsert = true;
  routesRow = {
    id: "route-1",
    fare: 35000,
    status: "active",
    operator_id: "op-1",
    university_id: null,
    route_type: "general",
    destination_district: "Mzuzu City",
    pickup_point_id: null,
    district_pickup_point_id: null,
    origin_district: "Lilongwe",
    direction: null,
    commission_amount: 0,
    commission_type: "fixed",
    operator: { status: "active" },
    university: null,
    pickupPoint: null,
    districtPickupPoint: null,
  };

  const res = await POST(makeRequest({ ...baseBody, seats: 2, routeId: "route-1" }));
  assert.ok(insertedBooking, `booking was not saved (status ${res.status}: ${JSON.stringify(await res.clone().json())})`);
  assert.equal(insertedBooking.seats, 2);
  // Stored per seat: payment, receipts and the admin multiply by seats.
  assert.equal(insertedBooking.fare, 35000);
  const { getExpectedAmount } = await import("@/lib/payments/paymentRules");
  assert.equal(getExpectedAmount({ seats: 2, fare: 35000 } as never, "transport_fare" as never), 70000);
});

test("POST rejects a car-hire booking with the customer-safe message when car_hire_enabled is off, before touching the database", async () => {
  const res = await POST(makeRequest({ ...baseBody, carHireListingId: "listing-1" }));
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error, SERVICE_UNAVAILABLE_MESSAGE);
});

test("POST rejects a taxi booking with the customer-safe message when taxi_enabled is off, before touching the database", async () => {
  const res = await POST(makeRequest({ ...baseBody, taxiFareId: "fare-1" }));
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error, SERVICE_UNAVAILABLE_MESSAGE);
});

test("POST rejects a structured-route booking with the customer-safe message when public_intercity_enabled is off, before touching the database", async () => {
  const res = await POST(makeRequest({ ...baseBody, routeId: "route-1" }));
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error, SERVICE_UNAVAILABLE_MESSAGE);
});

test("POST rejects a university-selected booking with the customer-safe message when student_booking_enabled is off, before touching the database", async () => {
  const res = await POST(makeRequest({ ...baseBody, universityId: "uni-1" }));
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error, SERVICE_UNAVAILABLE_MESSAGE);
});

// This is the branch that had ZERO gating before Step 1's fix — no `else`
// existed at all, so a pure free-text/custom-destination booking (no
// routeId/taxiFareId/carHireListingId/universityId) sailed straight past
// every other check. Regression-protects that fix specifically.
test("POST rejects a free-text/custom-destination booking with the customer-safe message when student_booking_enabled is off, before touching the database", async () => {
  const res = await POST(makeRequest({ ...baseBody }));
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.error, SERVICE_UNAVAILABLE_MESSAGE);
});

// The actual bug Step 1 found and fixed: pausing an operator previously
// blocked their taxi/car-hire bookings but NOT their intercity routes,
// because this branch never joined or checked operator status at all.
test("POST rejects a public-destination route booking when the owning operator is paused, before reaching capacity/dedupe RPCs", async () => {
  flagState.public_intercity_enabled = true;
  routesRow = {
    id: "route-1",
    fare: 5000,
    status: "active",
    operator_id: "op-1",
    university_id: null,
    destination_label: "Test Destination",
    pickup_point_id: null,
    district_pickup_point_id: null,
    origin_district: "Lilongwe",
    direction: "to_university",
    commission_amount: 0,
    commission_type: "fixed",
    operator: { status: "paused" },
    university: null,
    pickupPoint: null,
    districtPickupPoint: null,
  };

  const res = await POST(makeRequest({ ...baseBody, routeId: "route-1", journeyDirection: "to_university" }));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "The selected route is not currently available.");
});

test("POST rejects a university-anchored route booking when the owning operator is paused, before reaching capacity/dedupe RPCs", async () => {
  flagState.public_intercity_enabled = true;
  routesRow = {
    id: "route-2",
    fare: 5000,
    status: "active",
    operator_id: "op-1",
    university_id: "uni-1",
    destination_label: null,
    pickup_point_id: "pickup-1",
    district_pickup_point_id: "district-pickup-1",
    origin_district: "Lilongwe",
    direction: "to_university",
    commission_amount: 0,
    commission_type: "fixed",
    operator: { status: "paused" },
    university: { name: "Test University", status: "active" },
    pickupPoint: { label: "Main Gate", status: "active" },
    districtPickupPoint: { district: "Lilongwe", label: "Town Centre", status: "active" },
  };

  const res = await POST(makeRequest({ ...baseBody, routeId: "route-2", journeyDirection: "to_university" }));
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, "The selected route is not currently available.");
});

// E5: a car whose own status isn't active (e.g. put on hold for expired
// documents by the document-expiry cron) can't be hired, even when the
// listing and operator are both active.
test("POST rejects a car-hire booking when the listed vehicle is on hold for expired documents", async () => {
  flagState = { car_hire_enabled: true };
  carHireListingRow = {
    id: "listing-1",
    daily_rate: 50000,
    status: "active",
    operator_id: "op-A",
    operator: { status: "active" },
    vehicle: { registration_number: "MZ 1234", make: "Toyota", model: "Hiace", status: "expired_documents" },
  };
  const nextYear = new Date().getUTCFullYear() + 1;
  const res = await POST(
    makeRequest({
      ...baseBody,
      travelDate: `${nextYear}-03-01`,
      rentalEndDate: `${nextYear}-03-03`,
      carHireListingId: "listing-1",
    })
  );
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "The selected car hire listing is not currently available.");
});

test("POST rejects a malformed chosen-bus id before touching the database", async () => {
  const res = await POST(makeRequest({ ...baseBody, departureId: "not-a-uuid" }));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, "Invalid trip selected.");
});
