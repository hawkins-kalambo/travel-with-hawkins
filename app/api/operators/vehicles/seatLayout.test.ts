import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";
import { buildTemplate, toggleCell, addRow } from "../../../../lib/seatLayout.ts";

// Seat layouts: an operator saves how a bus's seats are arranged, the bus and
// its upcoming trips sell that many seats, and seats already sold can't move.
// The public seat map shows the layout and the taken seats, nothing else.

let db: FakeDb;
let rpcResult: { data: unknown; error: unknown };
const auth = { authorized: true, operatorId: "op-1", user: { id: "user-1" }, staffRole: "owner" };

mock.module("@/lib/supabaseAdmin", {
  exports: { supabaseAdmin: { from: (t: string) => db.from(t), rpc: async () => rpcResult } },
});
mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => auth } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-21" } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });

const layoutRoute = await import("./[id]/seat-layout/route.ts");
const seatsRoute = await import("../../departures/[id]/seats/route.ts");

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const put = (layout: unknown) =>
  layoutRoute.PUT(new Request("https://x/y", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ layout }) }) as never, ctx("bus-1"));

const future = new Date(Date.now() + 86_400_000).toISOString();
const DEP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

beforeEach(() => {
  rpcResult = { data: [], error: null };
  db = createFakeDb({
    vehicles: [
      { id: "bus-1", operator_id: "op-1", service_type: "intercity", status: "active", capacity: 15, seat_layout: buildTemplate("minibus") },
      { id: "bus-2", operator_id: "op-2", service_type: "intercity", status: "active", capacity: 30, seat_layout: null },
    ],
    departure_vehicles: [{ departure_id: "dep-1", vehicle_id: "bus-1" }, { departure_id: "dep-old", vehicle_id: "bus-1" }],
    route_departures: [
      { id: "dep-1", travel_date: "2026-12-24", status: "published", capacity: 15 },
      { id: "dep-old", travel_date: "2026-12-01", status: "published", capacity: 15 },
    ],
    booking_seats: [
      { booking_id: "b-1", departure_id: "dep-1", seat_label: "3" },
      { booking_id: "b-gone", departure_id: "dep-1", seat_label: "1" },
    ],
    bookings: [
      { id: "b-1", departure_id: "dep-1", status: "Booked", booking_fee_status: "unpaid", booking_expires_at: future },
      { id: "b-gone", departure_id: "dep-1", status: "Cancelled", booking_fee_status: "unpaid", booking_expires_at: future },
    ],
    audit_logs: [],
  });
});

test("the operator sees the layout and the seats sold on upcoming trips", async () => {
  const res = await layoutRoute.GET(new Request("https://x/y") as never, ctx("bus-1"));
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.layout.rows.length, 5);
  assert.deepEqual(body.reservedSeats, ["3"], "a cancelled booking's seat isn't counted");
});

test("saving a bigger layout sets the seat count on the bus and its upcoming trips", async () => {
  const res = await put(addRow(buildTemplate("minibus")));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.capacity, 18);
  assert.equal(db.tables.vehicles[0].capacity, 18);
  assert.equal(db.tables.route_departures.find((d) => d.id === "dep-1")?.capacity, 18);
  assert.equal(db.tables.route_departures.find((d) => d.id === "dep-old")?.capacity, 15, "past trips are left alone");
  assert.equal(db.tables.audit_logs.length, 1);
});

test("a layout that would move a sold seat is refused", async () => {
  // Removing seat 1 renumbers everything after it, so sold seat 3 would move.
  const res = await put(toggleCell(buildTemplate("minibus"), 0, 0));
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /Seat 3 is already booked/);
  assert.equal(db.tables.vehicles[0].capacity, 15);
});

test("another operator's bus and broken layouts are refused", async () => {
  const other = await layoutRoute.GET(new Request("https://x/y") as never, ctx("bus-2"));
  assert.equal(other.status, 404);
  const broken = await put({ rows: [["1", "2"], ["3"]] });
  assert.equal(broken.status, 400);
});

test("the public seat map shows the layout and taken seats only", async () => {
  db.tables.route_departures.push({ id: DEP, travel_date: "2099-01-01", departure_time: "06:00:00", status: "published" });
  rpcResult = { data: [{ layout: buildTemplate("minibus"), taken: ["3", "99"] }], error: null };
  const res = await seatsRoute.GET(new Request("https://x/y") as never, ctx(DEP));
  const body = await res.json();
  assert.equal(body.layout.rows[0][3], "driver");
  assert.deepEqual(body.taken, ["3"], "numbers not on the bus are dropped");
  assert.equal(JSON.stringify(body).includes("booking"), false);
});

test("a trip without a seat map, or not on sale, says so", async () => {
  db.tables.route_departures.push({ id: DEP, travel_date: "2099-01-01", departure_time: "06:00:00", status: "published" });
  rpcResult = { data: null, error: { message: "function departure_seat_map does not exist" } };
  const noMap = await (await seatsRoute.GET(new Request("https://x/y") as never, ctx(DEP))).json();
  assert.deepEqual(noMap, { success: true, layout: null, taken: [] });

  db.tables.route_departures[db.tables.route_departures.length - 1].status = "cancelled";
  assert.equal((await seatsRoute.GET(new Request("https://x/y") as never, ctx(DEP))).status, 404);
  assert.equal((await seatsRoute.GET(new Request("https://x/y") as never, ctx("not-a-uuid"))).status, 404);
});
