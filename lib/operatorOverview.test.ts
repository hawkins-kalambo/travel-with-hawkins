import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createFakeDb } from "../test/support/fakeSupabase.ts";

const db = createFakeDb();
mock.module("server-only", { exports: {} });
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: db } });
const { buildOperatorOverview } = await import("./operatorOverview.ts");

const day = (days: number) => new Date(Date.now() + 2 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

test("student trips show on Today with a real name, and never as a route the company must add", async () => {
  Object.assign(db.tables, {
    service_approvals: [{ operator_id: "op", service_type: "intercity", status: "approved" }],
    vehicles: [],
    routes: [{ id: "r1", operator_id: "op", route_type: "student", direction: "to_university", origin_district: "Lilongwe", destination_district: null, university_id: "u1", university: { name: "Mzuzu University (MZUNI)" }, status: "active", review_status: "approved", pending_fare: null, pending_stops: null }],
    universities: [{ id: "u1", name: "Mzuzu University (MZUNI)" }],
    route_departures: [
      { id: "d1", route_id: "r1", travel_date: day(2), departure_time: "06:30:00", capacity: 30, status: "published" },
      { id: "d2", route_id: "r1", travel_date: day(9), departure_time: "06:30:00", capacity: 30, status: "published" },
    ],
    bookings: [
      { booking_id: "B1", operator_id: "op", departure_id: "d1", seats: 2, status: "Confirmed", booking_fee_status: "paid", boarded_at: "2026-12-26T04:00:00Z" },
      { booking_id: "B2", operator_id: "op", departure_id: "d1", seats: 1, status: "Confirmed", booking_fee_status: "paid", boarded_at: null },
      { booking_id: "B3", operator_id: "op", departure_id: "d1", seats: 4, status: "Cancelled", booking_fee_status: "paid", boarded_at: "2026-12-26T04:00:00Z" },
      { booking_id: "B4", operator_id: "op", payment_mode: "full_upfront", fare_status: "paid", partner_status: "pending" },
      { booking_id: "B5", operator_id: "other", payment_mode: "full_upfront", fare_status: "paid", partner_status: "pending" },
    ],
    operator_documents: [{ operator_id: "op", status: "expired" }, { operator_id: "op", status: "verified" }, { operator_id: "other", status: "expired" }],
  });
  const overview = await buildOperatorOverview("op", "active");
  assert.ok(overview);
  assert.equal(overview.upcoming[0].label, "Lilongwe → Mzuzu University (MZUNI)");
  assert.equal(overview.upcoming[0].seatsSold, 3);
  assert.equal(overview.upcoming[0].seatsOnBoard, 2, "a cancelled booking is not on board");
  assert.equal(overview.lastTripDate, day(9));
  assert.equal(overview.checklist.routesDraft, 0);
  assert.deepEqual(overview.papers, { expired: 1, expiring: 0 });
  assert.equal(overview.transfersWaiting, 1, "only this company's own");
});
