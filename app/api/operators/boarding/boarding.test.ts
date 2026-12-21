import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

// Conductor mode against an in-memory database: the trip list, the
// passenger list with ticket codes, boarding and cash taps (sent twice, as
// happens after a signal drop), and the public ticket page.

let db: FakeDb;
const auth = { authorized: true, operatorId: "op-1", user: { id: "u-conductor" }, staffRole: "dispatcher" };

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => auth } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-21" } });
mock.module("@/lib/operatorDepartures", {
  exports: { checkDepartureOwnership: async (id: string, op: string) => (id === "dep-1" && op === "op-1" ? "ok" : "not_found") },
});
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });

const boarding = await import("./route.ts");
const ticket = await import("../../tickets/[code]/route.ts");

const passenger = (id: string, extra: Record<string, unknown> = {}) => ({
  id: `uuid-${id}`,
  booking_id: id,
  ticket_code: `${id.padEnd(12, "x")}`.slice(0, 12),
  name: "Grace Banda",
  seats: 2,
  pickup: "Uliwa, 05:40",
  status: "Confirmed",
  booking_fee_status: "paid",
  payment_mode: "standard",
  fare_status: "unpaid",
  fare: 30000,
  boarded_at: null,
  departure_id: "dep-1",
  operator_id: "op-1",
  service_type: "intercity",
  travel_date: "2026-12-21",
  destination: "Karonga - Mzuzu City",
  ...extra,
});

beforeEach(() => {
  db = createFakeDb({
    routes: [{ id: "r-1", operator_id: "op-1", origin_district: "Karonga", destination_district: "Mzuzu City" }],
    route_departures: [
      { id: "dep-1", route_id: "r-1", travel_date: "2026-12-21", departure_time: "05:00:00", capacity: 15, status: "published" },
      { id: "dep-old", route_id: "r-1", travel_date: "2026-12-15", departure_time: "05:00:00", capacity: 15, status: "published" },
    ],
    bookings: [
      passenger("BK-AAAA-0001"),
      passenger("BK-BBBB-0002", { fare_status: "paid", seats: 1 }),
      passenger("BK-CCCC-0003", { booking_fee_status: "unpaid", status: "Booked" }),
      passenger("BK-DDDD-0004", { operator_id: "op-2" }),
    ],
    booking_seats: [{ booking_id: "uuid-BK-AAAA-0001", departure_id: "dep-1", seat_label: "4" }, { booking_id: "uuid-BK-AAAA-0001", departure_id: "dep-1", seat_label: "3" }],
    departure_vehicles: [{ departure_id: "dep-1", vehicle_id: "v-1" }],
    vehicles: [{ id: "v-1", display_name: "Scania Touring", registration_number: "KA 1234" }],
    operators: [{ id: "op-1", display_name: "Lakeside Coaches" }],
    audit_logs: [],
  });
});

const get = (q = "") => boarding.GET(new Request(`https://x/api/operators/boarding${q}`) as never);
const post = (actions: unknown[]) =>
  boarding.POST(new Request("https://x/y", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ actions }) }) as never);
const act = (id: string, type: string, bookingId: string) => ({ id, type, bookingId, departureId: "dep-1", at: "2026-12-21T04:55:00Z" });

test("the conductor sees today's trips and the passenger list with ticket codes and seats", async () => {
  const trips = await (await get()).json();
  assert.deepEqual(trips.trips.map((t: { id: string }) => t.id), ["dep-1"], "only yesterday to tomorrow");
  assert.equal(trips.trips[0].label, "Karonga → Mzuzu City");

  const list = await (await get("?departureId=dep-1")).json();
  assert.equal(list.passengers.length, 3, "another operator's booking isn't listed");
  const grace = list.passengers.find((p: { bookingId: string }) => p.bookingId === "BK-AAAA-0001");
  assert.deepEqual(grace.seatNumbers, ["3", "4"]);
  assert.equal(grace.ticketCode, "BK-AAAA-0001".slice(0, 12));
  assert.equal((await get("?departureId=dep-other")).status, 404);
});

test("boarding and cash taps are recorded once, even when sent twice", async () => {
  const batch = [act("tap00001", "board", "BK-AAAA-0001"), act("tap00002", "cash", "BK-AAAA-0001"), act("tap00003", "board", "BK-CCCC-0003")];
  const first = await (await post(batch)).json();
  assert.equal(first.boarded, 1);
  assert.equal(first.cashCollected, 1);
  assert.equal(first.results.find((r: { id: string }) => r.id === "tap00003").ok, false, "unpaid booking can't board");

  const row = db.tables.bookings.find((b) => b.booking_id === "BK-AAAA-0001")!;
  assert.equal(row.boarded_at, "2026-12-21T04:55:00.000Z");
  assert.equal(row.boarded_by, "u-conductor");
  assert.equal(row.fare_status, "cash_collected");
  assert.equal(row.fare_payment_method, "cash");
  assert.equal(row.fare_cash_collected_by, "u-conductor");

  const again = await (await post(batch)).json();
  assert.equal(again.boarded, 0);
  assert.equal(again.cashCollected, 0);
  assert.equal(db.tables.audit_logs.length, 1, "nothing new to log");

  const paidOnline = await (await post([act("tap00004", "cash", "BK-BBBB-0002")])).json();
  assert.equal(paidOnline.cashCollected, 0, "a fare paid online is never marked as cash");
  const other = await (await post([act("tap00005", "board", "BK-DDDD-0004")])).json();
  assert.equal(other.results[0].ok, false, "another operator's passenger");
});

test("the ticket link shows the ticket without the phone number", async () => {
  const res = await ticket.GET(new Request("https://x/y") as never, { params: Promise.resolve({ code: "BK-AAAA-0001".slice(0, 12) }) });
  const body = await res.json();
  assert.equal(body.ticket.state, "valid");
  assert.equal(body.ticket.from, "Karonga");
  assert.equal(body.ticket.to, "Mzuzu City");
  assert.equal(body.ticket.departureTime, "05:00");
  assert.deepEqual(body.ticket.seatNumbers, ["3", "4"]);
  assert.equal(body.ticket.bus.name, "Scania Touring");
  assert.match(body.ticket.link, /\/t\/BK-AAAA-0001$/);
  assert.equal(JSON.stringify(body).includes("phone"), false);

  const unpaid = await (await ticket.GET(new Request("https://x/y") as never, { params: Promise.resolve({ code: "BK-CCCC-0003".slice(0, 12) }) })).json();
  assert.equal(unpaid.ticket.state, "unconfirmed");
  assert.equal((await ticket.GET(new Request("https://x/y") as never, { params: Promise.resolve({ code: "nope" }) })).status, 404);
});
