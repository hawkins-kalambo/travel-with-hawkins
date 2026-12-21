import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

let db: FakeDb;
let adminAuth: Record<string, unknown>;
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => adminAuth } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-21" } });
mock.module("@/lib/africasTalking", { exports: { sendAdminOperatorMessageAlertSms: async () => ({ attempted: false }), sendOperatorMessageAlertSms: async () => ({ attempted: false }) } });

const { GET } = await import("./[operatorId]/route.ts");
const OP = "11111111-1111-4111-8111-111111111111";
const ctx = (id = OP) => ({ params: Promise.resolve({ operatorId: id }) });
const req = () => new Request("https://example.com/x") as never;

beforeEach(() => {
  adminAuth = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  db = createFakeDb({
    operators: [{ id: OP, display_name: "Chigwanya Shutter", legal_name: "Chigwanya Shutter Ltd", status: "active", application_status: "approved", contact_phone: "0991", created_at: "2026-11-01" }],
    service_approvals: [{ id: "s1", operator_id: OP, service_type: "intercity", status: "approved" }],
    vehicles: [{ id: "v1", operator_id: OP, status: "active", service_type: "intercity" }],
    routes: [
      { id: "r1", operator_id: OP, route_type: "general", origin_district: "Karonga", destination_district: "Mzuzu City", fare: 45000, status: "active", review_status: "approved", pending_fare: null, created_at: "2026-12-01" },
      { id: "r2", operator_id: OP, route_type: "general", origin_district: "Mzuzu City", destination_district: "Karonga", fare: 45000, status: "inactive", review_status: "submitted", pending_fare: null, created_at: "2026-12-02" },
    ],
    route_stops: [{ id: "st1", route_id: "r1", position: 1, label: "Karonga depot", minutes_after_start: 0 }],
    route_departures: [{ id: "d1", route_id: "r1", travel_date: "2026-12-22", departure_time: "05:00:00", capacity: 30, status: "published" }],
    bookings: [{ booking_id: "TWH-1", operator_id: OP, departure_id: "d1", name: "Grace", seats: 2, status: "Confirmed", booking_fee_status: "paid", created_at: "2026-12-20" }],
    operator_memberships: [{ id: "m1", operator_id: OP, user_id: "u1", staff_role: "owner", status: "active", created_at: "2026-11-01" }],
    profiles: [{ id: "u1", full_name: "Chikondi Phiri", email: "c@cs.mw", phone: "0991" }],
    operator_conversations: [{ operator_id: OP, admin_last_read_at: null }],
    operator_messages: [{ id: "x", operator_id: OP, sender_kind: "operator", body: "Hi", created_at: "2026-12-21T06:00:00Z" }],
  });
});

test("one operator: checklist, routes with stops, trips with seats sold, bookings, team, unread messages", async () => {
  const res = await GET(req(), ctx());
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.operator.display_name, "Chigwanya Shutter");
  assert.equal(body.overview.checklist.routesLive, 1);
  assert.equal(body.overview.checklist.routesSubmitted, 1);
  assert.equal(body.overview.upcoming[0].seatsSold, 2);
  assert.deepEqual(body.routes.map((r: { origin: string; stops: unknown[] }) => [r.origin, r.stops.length]), [["Karonga", 1], ["Mzuzu City", 0]]);
  assert.equal(body.bookings.length, 1);
  assert.equal(body.team[0].name, "Chikondi Phiri");
  assert.equal(body.unreadMessages, 1);
});

test("admins only; unknown ids are 404", async () => {
  assert.equal((await GET(req(), ctx("not-an-id"))).status, 404);
  assert.equal((await GET(req(), ctx("22222222-2222-4222-8222-222222222222"))).status, 404);
  adminAuth = { authorized: false, error: "Admin access required" };
  assert.equal((await GET(req(), ctx())).status, 403);
});
