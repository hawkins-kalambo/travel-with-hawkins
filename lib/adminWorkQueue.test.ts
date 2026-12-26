import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../test/support/fakeSupabase.ts";

let db: FakeDb;
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-21" } });
mock.module("@/lib/operatorEarnings", { exports: { loadAllBalances: async () => new Map([["op-1", { due: 90000, earned: 90000, paidOut: 0, lastPayoutAt: null }], ["op-2", { due: 0, earned: 0, paidOut: 0, lastPayoutAt: null }]]) } });

const { buildWorkQueue } = await import("./adminWorkQueue.ts");
const NOW = new Date("2026-12-21T08:00:00Z");

beforeEach(() => {
  db = createFakeDb({
    operators: [
      { id: "op-1", display_name: "Chigwanya Shutter", application_status: "approved", logo_status: "pending" },
      { id: "op-2", display_name: "Sososo Coaches", application_status: "submitted", logo_status: "none" },
    ],
    website_chat_conversations: [{ conversation_id: "w1", status: "waiting", updated_at: "2026-12-21T07:50:00Z" }, { conversation_id: "w2", status: "resolved" }],
    whatsapp_conversations: [],
    operator_conversations: [
      { operator_id: "op-1", last_sender_kind: "operator", last_message_at: "2026-12-21T07:00:00Z", admin_last_read_at: "2026-12-20T07:00:00Z", last_message_preview: "Here it is." },
      { operator_id: "op-2", last_sender_kind: "operator", last_message_at: "2026-12-20T07:00:00Z", admin_last_read_at: "2026-12-21T07:00:00Z", last_message_preview: "Thanks" },
    ],
    routes: [
      { id: "r1", operator_id: "op-1", origin_district: "Karonga", destination_district: "Mzuzu City", review_status: "submitted", pending_fare: null, submitted_at: "2026-12-20T10:00:00Z" },
      { id: "r2", operator_id: "op-1", origin_district: "Karonga", destination_district: "Lilongwe", review_status: "approved", pending_fare: 75000, submitted_at: "2026-12-20T11:00:00Z" },
      { id: "r3", operator_id: "op-1", origin_district: "Mzuzu City", destination_district: "Karonga", review_status: "approved", pending_fare: null },
    ],
    service_approvals: [],
    vehicles: [{ id: "v1", operator_id: "op-1", registration_number: "KA 1234", display_name: "Toyota Quantum", status: "pending", created_at: "2026-12-19" }],
    vehicle_photos: [{ id: "p1", operator_id: "op-1", status: "pending" }, { id: "p2", operator_id: "op-1", status: "pending" }],
    drivers: [],
    operator_documents: [
      { id: "d1", operator_id: "op-1", document_type: "road_permit", status: "verified", expires_at: "2027-01-05T23:59:59+02:00" },
      { id: "d2", operator_id: "op-1", document_type: "insurance", status: "verified", expires_at: "2027-06-01T23:59:59+02:00" },
    ],
    bookings: [
      { booking_id: "TWH-1", name: "Grace", destination: "Karonga - Mzuzu", travel_date: "2026-12-22", seats: 2, status: "Booked", booking_fee_status: "unpaid", created_at: "2026-12-20T09:00:00Z" },
      { booking_id: "TWH-2", name: "Joe", destination: "Karonga - Mzuzu", travel_date: "2026-12-22", seats: 1, status: "Cancelled", booking_fee_status: "unpaid", created_at: "2026-12-20T09:00:00Z" },
      { booking_id: "TWH-3", name: "Ann", destination: "Karonga - Mzuzu", travel_date: "2026-12-30", seats: 1, status: "Booked", booking_fee_status: "unpaid", created_at: "2026-12-20T09:00:00Z" },
      { booking_id: "TWH-4", name: "Ben", destination: "Karonga - Mzuzu", travel_date: "2026-12-22", seats: 1, status: "Confirmed", booking_fee_status: "paid", booking_fee_amount: 5000, booking_fee_paid_at: "2026-12-20T10:00:00Z", created_at: "2026-12-20T09:00:00Z", departure_id: "dep-1" },
    ],
    incidents: [],
    ambassador_applications: [{ id: "a1", full_name: "Thoko", university: "Mzuni", status: "pending", created_at: "2026-12-18" }],
    route_requests: [],
    route_departures: [{ id: "dep-1", status: "published", travel_date: "2026-12-22", capacity: 30 }],
  });
});

test("the queue lists what is waiting, most pressing first, and skips what isn't", async () => {
  const queue = await buildWorkQueue(NOW);
  assert.deepEqual(queue.groups.map((g) => g.key), [
    "website-chat", "operator-messages", "unpaid-soon", "route-reviews", "applications", "vehicles", "media", "ambassador-applications", "payouts", "expiring-documents",
  ]);
  const byKey = Object.fromEntries(queue.groups.map((g) => [g.key, g]));
  assert.equal(byKey["website-chat"].entries[0].href, "/admin/communication?tab=website&conversation=w1");
  assert.equal(byKey["operator-messages"].count, 1, "only operators the team hasn't read");
  assert.equal(byKey["operator-messages"].title, "1 operator waiting for a reply");
  assert.equal(byKey["unpaid-soon"].count, 1, "cancelled and later bookings left out");
  assert.equal(byKey["route-reviews"].title, "2 routes or fare changes to review");
  assert.equal(byKey["route-reviews"].entries[1].detail, "New fare MWK 75,000");
  assert.equal(byKey["media"].count, 3);
  assert.equal(byKey["media"].title, "3 photos and logos to check");
  assert.equal(byKey["expiring-documents"].count, 1);
  assert.match(byKey["expiring-documents"].entries[0].label, /road permit/);
  assert.equal(byKey["vehicles"].title, "1 bus waiting for approval");
  assert.equal(byKey["payouts"].title, "1 operator to pay");
  assert.equal(byKey["payouts"].entries[0].detail, "MWK 90,000 due");
});

test("the summary counts this week's bookings, fees and next week's seats", async () => {
  const { summary } = await buildWorkQueue(NOW);
  assert.deepEqual(summary, { bookingsWeek: 3, seatsWeek: 4, feesWeek: 5000, tripsNextWeek: 1, seatsSoldNextWeek: 1 });
});

test("test companies never count as business", async () => {
  Object.assign(db.tables.operators[0], { is_test: true });
  db.tables.bookings.forEach((row) => { row.operator_id = "op-1"; });
  db.tables.route_departures[0].route_id = "r1";
  const { summary, days, groups } = await buildWorkQueue(NOW);
  assert.deepEqual(summary, { bookingsWeek: 0, seatsWeek: 0, feesWeek: 0, tripsNextWeek: 0, seatsSoldNextWeek: 0 });
  assert.equal(days.length, 14);
  assert.equal(days.reduce((sum, day) => sum + day.paid + day.unpaid, 0), 0);
  assert.ok(!groups.some((group) => group.key === "unpaid-soon"));
});

test("one table failing shows as 'couldn't check' and the rest still loads", async () => {
  const realFrom = db.from.bind(db);
  db.from = ((t: string) => {
    if (t === "vehicles") {
      const broken = { select: () => broken, eq: () => broken, order: () => broken, limit: () => Promise.resolve({ data: null, error: { message: "boom" } }) };
      return broken;
    }
    return realFrom(t);
  }) as typeof db.from;
  const queue = await buildWorkQueue(NOW);
  const vehicles = queue.groups.find((g) => g.key === "vehicles");
  assert.equal(vehicles?.failed, true);
  assert.equal(vehicles?.title, "Couldn't check buses");
  assert.ok(queue.groups.some((g) => g.key === "route-reviews"));
});
