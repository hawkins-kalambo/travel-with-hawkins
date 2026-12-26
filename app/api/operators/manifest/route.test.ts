import assert from "node:assert/strict";
import test, { mock } from "node:test";

let authResult: unknown;
let departureRow: Record<string, unknown> | null = null;
let bookingRows: Record<string, unknown>[] = [];

mock.module("@/lib/operatorAuth", {
  exports: {
    requireOperatorUser: async () => authResult,
  },
});

function makeDepartureBuilder() {
  const result = { data: departureRow, error: null };
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: async () => result,
  };
  return builder;
}

function makeBookingsBuilder() {
  const result = { data: bookingRows, error: null };
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    then: (resolve: (value: typeof result) => void) => resolve(result),
  };
  return builder;
}

mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) =>
        table === "route_departures"
          ? makeDepartureBuilder()
          : table === "route_stops"
            ? { select: () => ({ in: async () => ({ data: [], error: null }) }) }
            : table === "departure_vehicles"
              ? { select: () => ({ eq: () => ({ limit: async () => ({ data: [{ vehicle_id: "bus-1" }], error: null }) }) }) }
              : table === "vehicles"
                ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { registration_number: "KA 1", display_name: "Coaster" }, error: null }) }) }) }) }
            : makeBookingsBuilder(),
    },
  },
});

const { GET } = await import("./route.ts");

function makeRequest(departureId?: string) {
  const url = departureId
    ? `https://example.com/api/operators/manifest?departureId=${departureId}`
    : "https://example.com/api/operators/manifest";
  return new Request(url) as unknown as Parameters<typeof GET>[0];
}

test.beforeEach(() => {
  departureRow = null;
  bookingRows = [];
});

test("GET returns 401 when the caller is not authenticated", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  const res = await GET(makeRequest("dep-1"));
  assert.equal(res.status, 401);
});

test("GET returns 403 when the caller's staff role lacks viewBookings", async () => {
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  const res = await GET(makeRequest("dep-1"));
  assert.equal(res.status, 403);
});

test("GET returns 400 when departureId is missing", async () => {
  authResult = { authorized: true, operatorId: "operator-A", staffRole: "owner", user: { id: "u-1" } };
  const res = await GET(makeRequest());
  assert.equal(res.status, 400);
});

test("GET returns 404 when the departure belongs to a different operator", async () => {
  authResult = { authorized: true, operatorId: "operator-A", staffRole: "owner", user: { id: "u-1" } };
  departureRow = {
    id: "dep-1",
    capacity: 14,
    travel_date: "2026-09-01",
    departure_time: null,
    route: { operator_id: "operator-B", destination_label: "Somewhere", direction: "to_university" },
  };
  const res = await GET(makeRequest("dep-1"));
  assert.equal(res.status, 404);
});

test("GET returns the manifest with seatsFilled excluding cancelled and expired bookings", async () => {
  authResult = { authorized: true, operatorId: "operator-A", staffRole: "owner", user: { id: "u-1" } };
  departureRow = {
    id: "dep-1",
    capacity: 14,
    travel_date: "2026-09-01",
    departure_time: null,
    route: { operator_id: "operator-A", destination_label: "Somewhere", direction: "to_university" },
  };
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", departure_id: "dep-1", seats: 2, status: "Booked" },
    { booking_id: "BK-2", operator_id: "operator-A", departure_id: "dep-1", seats: 3, status: "Confirmed" },
    { booking_id: "BK-3", operator_id: "operator-A", departure_id: "dep-1", seats: 1, status: "Cancelled" },
    { booking_id: "BK-4", operator_id: "operator-A", departure_id: "dep-1", seats: 4, status: "Expired" },
  ];
  const res = await GET(makeRequest("dep-1"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.passengers.length, 4);
  assert.equal(body.seatsFilled, 5);
  assert.equal(body.departure.capacity, 14);
  assert.deepEqual(body.departure.vehicle, { registrationNumber: "KA 1", displayName: "Coaster" });
  assert.doesNotMatch(`${body.departure.from} ${body.departure.to}`, /null|undefined/);
});
