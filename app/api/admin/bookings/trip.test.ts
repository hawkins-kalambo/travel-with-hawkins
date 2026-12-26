import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

// Changing a whole trip must never touch another company's people, and moving
// one person must change their bus, not only the date on their booking.

const BUS = "d0000000-1111-4111-8111-111111111111";
const NEXT = "d0000000-1111-4111-8111-111111111112";
let db: FakeDb;
let auth: Record<string, unknown>;
let told: { travelDate?: string; reason?: string; before?: string }[];
let rpcs: { name: string; args: Record<string, unknown> }[];
let answer: unknown;

mock.module("@/lib/universityAdminAuth", { exports: { requireUniversityOperationsUser: async () => auth, canAccessUniversity: (context: { isGlobal: boolean; universityIds: string[] }, id: unknown) => context.isGlobal || context.universityIds.includes(String(id)) } });
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (table: string) => db.from(table), rpc: async (name: string, args: Record<string, unknown>) => { rpcs.push({ name, args }); return { data: name === "move_booking" ? answer : [{ outcome: "ready", departure_id: NEXT }], error: null }; } } } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/bookingCancellation", {
  exports: {
    hasCustomerPayment: (row: { bookingFeeStatus?: string }) => row.bookingFeeStatus === "paid",
    reverseCommissionsForCancelledBookings: async () => ({ reversed: 0, needsManualReview: [] }),
    notifyCustomerOfJourneyChange: async (args: { updated: { travelDate?: string }; cancellationReason?: string; previousTravelDate?: string }) => { told.push({ travelDate: args.updated.travelDate, reason: args.cancellationReason, before: args.previousTravelDate }); },
  },
});
const { PATCH } = await import("./route.ts");
const one = await import("./[bookingId]/route.ts");
const call = (body: unknown) => new Request("https://example.com/api/admin/bookings", { method: "PATCH", body: JSON.stringify(body) }) as unknown as Parameters<typeof PATCH>[0];
const params = (bookingId: string) => ({ params: Promise.resolve({ bookingId }) });
const status = (id: string) => db.tables.bookings.find((row) => row.booking_id === id)?.status;

beforeEach(() => {
  auth = { authorized: true, user: { id: "u1" }, role: "super_admin", isGlobal: true, universityIds: [] };
  told = [];
  rpcs = [];
  answer = [{ outcome: "moved", reason: null, seat_labels: ["5"] }];
  const row = (id: string, change: object) => ({ id: `uuid-${id}`, booking_id: id, trip_id: "TRIP-1", departure_id: null, operator_id: "op-1", university_id: "uni-1", route_id: "r1", status: "Confirmed", booking_fee_status: "paid", travel_date: "2099-01-04", destination: "Mzuzu - Lilongwe", ...change });
  db = createFakeDb({
    bookings: [row("A", {}), row("B", { operator_id: "op-2" }), row("C", { departure_id: BUS }), row("D", { departure_id: BUS, status: "Cancelled" }), row("E", { departure_id: BUS, booking_fee_status: "unpaid" })],
    route_departures: [{ id: BUS, travel_date: "2099-01-04", departure_time: "08:00:00" }, { id: NEXT, travel_date: "2099-01-04", departure_time: "13:00:00" }],
    routes: [{ id: "r1", university_id: "uni-1", status: "active" }],
    settings: [], audit_logs: [],
  });
});

test("cancelling people without a bus leaves another company, and people on a bus, alone", async () => {
  const response = await PATCH(call({ tripId: "TRIP-1", companyId: "op-1", status: "Cancelled", cancellationReason: "The bus broke down" }));
  assert.equal(response.status, 200);
  assert.deepEqual(["A", "B", "C"].map(status), ["Cancelled", "Confirmed", "Confirmed"]);
  assert.equal(told.length, 1);
});

test("a change to a bus reaches everyone still on it, and names who had paid", async () => {
  const response = await PATCH(call({ departureId: BUS, status: "Cancelled", cancellationReason: "The bus broke down" }));
  const body = await response.json();
  assert.equal(body.updatedCount, 2);
  assert.deepEqual(body.refundsNeeded, ["C"]);
  assert.equal(status("A"), "Confirmed");
});

test("one question at a time", async () => {
  assert.equal((await PATCH(call({ departureId: BUS, tripId: "TRIP-1", status: "Boarding" }))).status, 400);
  assert.equal((await PATCH(call({ status: "Boarding" }))).status, 400);
});

test("someone on a bus can't get only a new date", async () => {
  assert.equal((await PATCH(call({ bookingId: "C", travelDate: "2099-01-09" }))).status, 409);
  assert.equal(db.tables.bookings.find((row) => row.booking_id === "C")?.travel_date, "2099-01-04");
});

test("moving goes through the database step, is written down, and the traveller hears the new time", async () => {
  const response = await one.PATCH(call({ departureId: NEXT }), params("C"));
  assert.equal(response.status, 200);
  assert.equal(rpcs[0].name, "move_booking");
  assert.equal(rpcs[0].args.p_departure_id, NEXT);
  assert.equal(db.tables.audit_logs[0].action, "move_booking");
  assert.deepEqual(told, [{ travelDate: "2099-01-04 at 13:00", reason: undefined, before: "2099-01-04 at 08:00" }]);
});

test("a full bus changes nothing and tells nobody", async () => {
  answer = [{ outcome: "rejected", reason: "insufficient_seats", seat_labels: null }];
  const response = await one.PATCH(call({ departureId: NEXT }), params("C"));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /free seats/);
  assert.equal(told.length + db.tables.audit_logs.length, 0);
});

test("a day without a bus is only for university roads", async () => {
  assert.equal((await one.PATCH(call({ travelDate: "2099-01-20" }), params("C"))).status, 200);
  assert.equal(rpcs[0].name, "get_or_create_route_departure");
  db.tables.routes[0].university_id = null;
  assert.equal((await one.PATCH(call({ travelDate: "2099-01-20" }), params("C"))).status, 409);
});

test("someone who looks after one university can't reach another's booking", async () => {
  auth = { ...auth, role: "university_admin", isGlobal: false, universityIds: ["uni-2"] };
  assert.equal((await one.PATCH(call({ departureId: NEXT }), params("C"))).status, 404);
  assert.equal((await PATCH(call({ departureId: BUS, status: "Boarding" }))).status, 404);
});
