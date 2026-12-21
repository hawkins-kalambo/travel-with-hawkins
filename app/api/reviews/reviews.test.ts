import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../test/support/fakeSupabase.ts";

// Operator ratings end to end: the hourly job texts a paid traveller a
// private link the day after the trip, the traveller rates once, the stars
// reach the bus choices from 3 ratings, the operator sees the comments, and
// the admin can hide one.

let db: FakeDb;
const sms: { phone: string; message: string }[] = [];
const operatorAuth = { authorized: true, operatorId: "op-1", user: { id: "u-op" }, staffRole: "owner" };
const adminAuth = { authorized: true, user: { id: "u-admin" }, role: "super_admin" };

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t), rpc: async () => ({ data: null, error: null }) } } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });
mock.module("@/lib/documentExpiry", { exports: { malawiToday: () => "2026-12-21" } });
mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => operatorAuth } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => adminAuth } });
mock.module("@/lib/africasTalking", {
  exports: {
    sendReviewRequestSms: async ({ phone, message }: { phone: string; message: string }) => {
      sms.push({ phone, message });
      return { attempted: true, success: true, outcome: "sent", status: "Success" };
    },
  },
});

const { runReviewRequests, loadRatingSummaries } = await import("../../../lib/tripReviewsServer.ts");
const reviewByToken = await import("./[token]/route.ts");
const operatorReviews = await import("../operators/reviews/route.ts");
const adminReviews = await import("../admin/reviews/route.ts");
const adminReview = await import("../admin/reviews/[id]/route.ts");

const DAYTIME = new Date("2026-12-21T08:00:00Z"); // 10:00 in Malawi

function booking(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    booking_id: `TWH-${id}`,
    name: "Grace Banda",
    phone: "0991234567",
    status: "Booked",
    service_type: "intercity",
    travel_date: "2026-12-20",
    destination: "Karonga - Mzuzu City",
    operator_id: "op-1",
    route_id: "r-1",
    booking_fee_status: "paid",
    review_requested_at: null,
    review_token: null,
    ...extra,
  };
}

const ctx = (token: string) => ({ params: Promise.resolve({ token }) });
const post = (token: string, body: unknown) =>
  reviewByToken.POST(new Request("https://x/y", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as never, ctx(token));

beforeEach(() => {
  sms.length = 0;
  db = createFakeDb(
    {
      operators: [{ id: "op-1", display_name: "Lakeside Coaches" }],
      bookings: [
        booking("b1"),
        booking("b2", { booking_fee_status: "unpaid" }),
        booking("b3", { travel_date: "2026-12-10" }),
        booking("b4", { status: "Cancelled" }),
        booking("b5", { travel_date: "2026-12-25" }),
      ],
      trip_reviews: [],
      audit_logs: [],
    },
    { trip_reviews: [["booking_id"]] }
  );
});

test("the job texts only paid travellers from recent trips, once", async () => {
  const run = await runReviewRequests(DAYTIME);
  assert.equal(run.sent, 1);
  assert.equal(sms.length, 1);
  assert.match(sms[0].message, /how was your trip with Lakeside Coaches\? Rate it in 1 minute: https:\/\/[^ ]+\/rate\/[A-Za-z0-9_-]{22} /);
  const b1 = db.tables.bookings.find((b) => b.id === "b1")!;
  assert.ok(b1.review_requested_at && b1.review_token);

  const again = await runReviewRequests(DAYTIME);
  assert.equal(again.sent, 0, "never twice");
  const night = await runReviewRequests(new Date("2026-12-21T20:00:00Z"));
  assert.equal(night.outsideHours, true);
});

test("the traveller rates once through the private link", async () => {
  await runReviewRequests(DAYTIME);
  const token = String(db.tables.bookings.find((b) => b.id === "b1")!.review_token);

  const view = await (await reviewByToken.GET(new Request("https://x/y") as never, ctx(token))).json();
  assert.equal(view.trip.operatorName, "Lakeside Coaches");
  assert.equal(view.trip.label, "Karonga → Mzuzu City");
  assert.equal(view.trip.firstName, "Grace");
  assert.equal(view.canRate, true);
  assert.equal(JSON.stringify(view).includes("0991234567"), false, "no phone number on the page");

  assert.equal((await post(token, { rating: 7 })).status, 400);
  const saved = await post(token, { rating: 4, comment: "On time and clean" });
  assert.equal(saved.status, 201);
  assert.deepEqual(
    { rating: db.tables.trip_reviews[0].rating, name: db.tables.trip_reviews[0].reviewer_name, op: db.tables.trip_reviews[0].operator_id },
    { rating: 4, name: "Grace", op: "op-1" }
  );
  const twice = await post(token, { rating: 1 });
  assert.equal(twice.status, 409);

  const after = await (await reviewByToken.GET(new Request("https://x/y") as never, ctx(token))).json();
  assert.deepEqual(after.rated, { rating: 4, comment: "On time and clean" });
});

test("a made-up or unknown link opens nothing", async () => {
  assert.equal((await reviewByToken.GET(new Request("https://x/y") as never, ctx("short"))).status, 404);
  assert.equal((await reviewByToken.GET(new Request("https://x/y") as never, ctx("AAAAAAAAAAAAAAAAAAAAAA"))).status, 404);
});

test("stars count once an operator has 3 ratings; the operator sees comments; the admin can hide one", async () => {
  db.tables.trip_reviews.push(
    { id: "rv1", booking_id: "x1", operator_id: "op-1", rating: 5, comment: "Great", reviewer_name: "Ana", status: "published", created_at: "2026-12-19" },
    { id: "rv2", booking_id: "x2", operator_id: "op-1", rating: 4, comment: null, reviewer_name: "Ben", status: "published", created_at: "2026-12-20" }
  );
  assert.equal((await loadRatingSummaries(["op-1"])).get("op-1")?.count, 2);

  const mine = await (await operatorReviews.GET(new Request("https://x/y") as never)).json();
  assert.equal(mine.summary.average, 4.5);
  assert.equal(mine.reviews.length, 2);

  const hide = await adminReview.PATCH(
    new Request("https://x/y", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "hidden", reason: "Phone number in comment" }) }) as never,
    { params: Promise.resolve({ id: "rv1" }) }
  );
  assert.equal(hide.status, 200);
  const afterHide = await (await operatorReviews.GET(new Request("https://x/y") as never)).json();
  assert.equal(afterHide.reviews.length, 1, "hidden review leaves the operator's list and the stars");
  const admin = await (await adminReviews.GET(new Request("https://x/y?operatorId=op-1") as never)).json();
  assert.equal(admin.reviews.length, 2, "the admin still sees it");
  assert.equal(db.tables.audit_logs.length, 1);

  const noReason = await adminReview.PATCH(
    new Request("https://x/y", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "hidden" }) }) as never,
    { params: Promise.resolve({ id: "rv2" }) }
  );
  assert.equal(noReason.status, 400);
});
