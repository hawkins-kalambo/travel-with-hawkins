import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, saveRouteStops, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

// The whole operator route flow against an in-memory database: create and
// send a route, admin approves it, operator adds a weekly timetable.

let db: FakeDb;
let operatorAuth: Record<string, unknown>;
let adminAuth: Record<string, unknown>;
const emails: unknown[] = [];

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t), rpc: async (_name: string, args: Record<string, unknown>) => saveRouteStops(db, args) } } });
mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => operatorAuth } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => adminAuth } });
mock.module("@/lib/operatorNotifications", { exports: { notifyOperatorOfRouteReview: async (...args: unknown[]) => { emails.push(args); } } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-20" } });

const routes = await import("./route.ts");
const routeById = await import("./[id]/route.ts");
const batch = await import("../departures/batch/route.ts");
const reviews = await import("../../admin/route-reviews/route.ts");

function req(body?: unknown, method = "POST") {
  return new Request("https://example.com/x", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as never;
}

const karonga = {
  origin: "Karonga",
  destination: "Mzuzu City",
  fare: 45000,
  arrivalMinutes: 210,
  stops: [{ label: "Karonga bus depot" }, { label: "Uliwa", minutesAfterStart: 40 }, { label: "Chiweta", minutesAfterStart: 90 }],
};

beforeEach(() => {
  emails.length = 0;
  db = createFakeDb(
    {
      operators: [{ id: "op-1", display_name: "Chigwanya Shutter", status: "active" }],
      service_approvals: [{ operator_id: "op-1", service_type: "intercity", status: "approved" }],
      vehicles: [{ id: "bus-1", operator_id: "op-1", status: "active", capacity: 15, service_type: "intercity" }],
      routes: [],
      route_stops: [],
      route_departures: [],
      departure_vehicles: [],
      audit_logs: [],
    },
    {
      routes: [["origin_district", "destination_district", "operator_id"]],
      route_departures: [["route_id", "travel_date", "departure_time"]],
    }
  );
  operatorAuth = { authorized: true, operatorId: "op-1", operatorStatus: "active", staffRole: "owner", user: { id: "u-1" } };
  adminAuth = { authorized: true, user: { id: "admin-1" } };
});

test("an operator creates a route with its stops and sends it for review", async () => {
  const res = await routes.POST(req({ ...karonga, submit: true }));
  const body = await res.json();
  assert.equal(res.status, 201, JSON.stringify(body));
  assert.equal(body.route.reviewStatus, "submitted");
  assert.equal(body.route.live, false);
  assert.deepEqual(body.route.stops.map((s: { label: string }) => s.label), ["Karonga bus depot", "Uliwa", "Chiweta"]);
  assert.equal(db.tables.routes[0].route_type, "general");
  assert.equal(db.tables.routes[0].status, "inactive");
});

test("a route waits until the bus service is approved", async () => {
  db.tables.service_approvals[0].status = "pending";
  const res = await routes.POST(req(karonga));
  assert.equal(res.status, 403);
});

test("the same route twice is refused in plain words", async () => {
  await routes.POST(req(karonga));
  const res = await routes.POST(req(karonga));
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /already have a Karonga to Mzuzu City route/);
});

test("a dispatcher's permission is checked by the shared operator check", async () => {
  operatorAuth = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  assert.equal((await routes.POST(req(karonga))).status, 403);
});

test("full flow: send, admin asks for a change, operator fixes, admin approves, timetable goes live", async () => {
  const created = await (await routes.POST(req({ ...karonga, submit: true }))).json();
  const id = created.route.id;

  // Admin sees it in the queue and sends it back.
  const queue = await (await reviews.GET(req(undefined, "GET"))).json();
  assert.equal(queue.reviews.length, 1);
  assert.equal(queue.reviews[0].operator.name, "Chigwanya Shutter");
  const back = await reviews.PATCH(req({ routeId: id, decision: "changes", note: "Add Chilumba" }, "PATCH"));
  assert.equal(back.status, 200);
  assert.equal(db.tables.routes[0].review_status, "changes_requested");
  assert.equal(emails.length, 1);

  // No timetable on a route that isn't approved.
  const early = await batch.POST(req({ routeId: id, vehicleId: "bus-1", departureTime: "05:00", days: [0, 2, 4], weeks: 2 }));
  assert.equal(early.status, 409);

  // Operator fixes and resends; admin approves.
  const fixed = await routeById.PATCH(req({ ...karonga, stops: [...karonga.stops, { label: "Chilumba", minutesAfterStart: 120 }], submit: true }, "PATCH"), { params: Promise.resolve({ id }) });
  assert.equal(fixed.status, 200);
  assert.equal(db.tables.route_stops.length, 4);
  assert.equal((await reviews.PATCH(req({ routeId: id, decision: "approve" }, "PATCH"))).status, 200);
  assert.equal(db.tables.routes[0].status, "active");
  assert.equal(db.tables.routes[0].review_status, "approved");

  // A live route's stops are locked; its fare changes only through review.
  const locked = await routeById.PATCH(req({ pendingFare: 50000 }, "PATCH"), { params: Promise.resolve({ id }) });
  assert.equal(locked.status, 200);
  assert.equal(db.tables.routes[0].pending_fare, 50000);
  assert.equal(db.tables.routes[0].fare, 45000, "fare unchanged until approved");
  await reviews.PATCH(req({ routeId: id, decision: "approve" }, "PATCH"));
  assert.equal(db.tables.routes[0].fare, 50000);
  assert.equal(db.tables.routes[0].pending_fare, null);

  // Weekly timetable: Mon/Wed/Fri for 2 weeks from Mon 21 Dec = 6 trips with the bus.
  const tt = await batch.POST(req({ routeId: id, vehicleId: "bus-1", departureTime: "05:00", days: [0, 2, 4], weeks: 2, startDate: "2026-12-21" }));
  const ttBody = await tt.json();
  assert.equal(tt.status, 201, JSON.stringify(ttBody));
  assert.equal(ttBody.created, 6);
  assert.equal(db.tables.departure_vehicles.length, 6);
  assert.equal(db.tables.route_departures[0].capacity, 15);

  // Running it again skips every date instead of failing.
  const again = await (await batch.POST(req({ routeId: id, vehicleId: "bus-1", departureTime: "05:00", days: [0, 2, 4], weeks: 2, startDate: "2026-12-21" }))).json();
  assert.equal(again.created, 0);
  assert.equal(again.skipped.length, 6);
});

test("a route sent back can't be approved without stops, and changes need a note", async () => {
  const created = await (await routes.POST(req({ ...karonga, submit: true }))).json();
  const noNote = await reviews.PATCH(req({ routeId: created.route.id, decision: "changes", note: "" }, "PATCH"));
  assert.equal(noNote.status, 400);
  db.tables.route_stops = [];
  const noStops = await reviews.PATCH(req({ routeId: created.route.id, decision: "approve" }, "PATCH"));
  assert.equal(noStops.status, 409);
});

test("a draft can be deleted; a live route can't", async () => {
  const draft = await (await routes.POST(req(karonga))).json();
  assert.equal((await routeById.DELETE(req(undefined, "DELETE"), { params: Promise.resolve({ id: draft.route.id }) })).status, 200);
  assert.equal(db.tables.routes.length, 0);
  const live = await (await routes.POST(req({ ...karonga, submit: true }))).json();
  await reviews.PATCH(req({ routeId: live.route.id, decision: "approve" }, "PATCH"));
  assert.equal((await routeById.DELETE(req(undefined, "DELETE"), { params: Promise.resolve({ id: live.route.id }) })).status, 409);
});

test("an older approved route that isn't on sale gets stops and goes back through review", async () => {
  db.tables.routes.push({
    id: "old-1", operator_id: "op-1", route_type: "general", direction: "general", status: "inactive", review_status: "approved",
    origin_district: "Mzuzu City", destination_district: "Karonga", fare: 45000, pending_fare: null, arrival_minutes: null,
    review_note: null, submitted_at: null, reviewed_at: null, created_at: "2026-11-01T00:00:00Z",
  });
  const params = { params: Promise.resolve({ id: "old-1" }) };
  const body = { origin: "Mzuzu City", destination: "Karonga", fare: 45000, arrivalMinutes: 240, stops: [{ label: "Mzuzu depot" }, { label: "Rumphi", minutesAfterStart: 60 }] };

  // Saving a draft takes it out of "approved", so a change never skips review.
  assert.equal((await routeById.PATCH(req(body, "PATCH"), params)).status, 200);
  assert.equal(db.tables.routes[0].review_status, "draft");
  assert.equal(db.tables.route_stops.length, 2);

  await routeById.PATCH(req({ ...body, submit: true }, "PATCH"), params);
  assert.equal(db.tables.routes[0].review_status, "submitted");
  assert.equal(db.tables.routes[0].status, "inactive");
});

test("a route on sale keeps its towns", async () => {
  const live = await (await routes.POST(req({ ...karonga, submit: true }))).json();
  await reviews.PATCH(req({ routeId: live.route.id, decision: "approve" }, "PATCH"));
  const params = { params: Promise.resolve({ id: live.route.id }) };
  const res = await routeById.PATCH(req({ ...karonga, origin: "Chitipa" }, "PATCH"), params);
  assert.equal(res.status, 400);
  assert.equal(db.tables.routes[0].origin_district, "Karonga");
});

test("a route on sale gets stops with prices only once the admin approves them", async () => {
  const live = await (await routes.POST(req({ ...karonga, submit: true }))).json();
  await reviews.PATCH(req({ routeId: live.route.id, decision: "approve" }, "PATCH"));
  const params = { params: Promise.resolve({ id: live.route.id }) };
  const uliwaId = db.tables.route_stops.find((s) => s.label === "Uliwa")?.id;
  const change = {
    fare: 46000,
    arrivalMinutes: 220,
    stops: [{ label: "Karonga bus depot" }, { label: "Uliwa", place: "Uliwa", minutesAfterStart: 40, fareFromStart: 12000 }, { label: "Chiweta", place: "Chiweta", minutesAfterStart: 90, fareFromStart: 25000 }],
  };

  assert.equal((await routeById.PATCH(req(change, "PATCH"), params)).status, 200);
  assert.equal(db.tables.routes[0].fare, 45000, "still selling at the old fare");
  assert.ok(db.tables.route_stops.every((s) => s.fare_from_start === null), "no stop is sold yet");
  // The two kinds of change can't cross.
  assert.equal((await routeById.PATCH(req({ pendingFare: 50000 }, "PATCH"), params)).status, 409);

  const queue = await (await reviews.GET(req(undefined, "GET"))).json();
  assert.equal(queue.reviews[0].kind, "stops");
  assert.equal(queue.reviews[0].pendingStops.fare, 46000);

  assert.equal((await reviews.PATCH(req({ routeId: live.route.id, decision: "approve" }, "PATCH"))).status, 200);
  assert.equal(db.tables.routes[0].fare, 46000);
  assert.equal(db.tables.routes[0].status, "active");
  assert.equal(db.tables.routes[0].pending_stops, null);
  assert.deepEqual(db.tables.route_stops.map((s) => s.fare_from_start), [null, 12000, 25000]);
  assert.equal(db.tables.route_stops.find((s) => s.label === "Uliwa")?.id, uliwaId, "bookings still point at the same stop");

  // A fare at or below the last stop's price would break the price list.
  assert.equal((await routeById.PATCH(req({ pendingFare: 25000 }, "PATCH"), params)).status, 400);
});

test("prices that don't rise along the road are refused, and a change can be withdrawn or sent back", async () => {
  const live = await (await routes.POST(req({ ...karonga, submit: true }))).json();
  await reviews.PATCH(req({ routeId: live.route.id, decision: "approve" }, "PATCH"));
  const params = { params: Promise.resolve({ id: live.route.id }) };
  const priced = (uliwa: number, chiweta: number) => ({
    fare: 45000,
    arrivalMinutes: 210,
    stops: [{ label: "Karonga bus depot" }, { label: "Uliwa", place: "Uliwa", minutesAfterStart: 40, fareFromStart: uliwa }, { label: "Chiweta", place: "Chiweta", minutesAfterStart: 90, fareFromStart: chiweta }],
  });
  const falling = await routeById.PATCH(req(priced(25000, 12000), "PATCH"), params);
  assert.equal(falling.status, 400);
  assert.match((await falling.json()).error, /must be more than the price to Uliwa/);

  await routeById.PATCH(req(priced(12000, 25000), "PATCH"), params);
  assert.equal((await routeById.PATCH(req({ pendingStops: null }, "PATCH"), params)).status, 200);
  assert.equal(db.tables.routes[0].pending_stops, null);

  await routeById.PATCH(req(priced(12000, 25000), "PATCH"), params);
  await reviews.PATCH(req({ routeId: live.route.id, decision: "changes", note: "Uliwa looks high" }, "PATCH"));
  assert.equal(db.tables.routes[0].pending_stops, null);
  assert.equal(db.tables.routes[0].status, "active", "the route stays on sale");
});
