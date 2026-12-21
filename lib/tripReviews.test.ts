import { test } from "node:test";
import assert from "node:assert/strict";
import {
  canReview,
  parseReviewInput,
  publicRating,
  reviewRequestDue,
  reviewRequestMessage,
  summarizeRatings,
  withinSendingHours,
} from "./tripReviews.ts";

test("ratings are averaged per operator, and shown to travellers from 3 ratings", () => {
  const map = summarizeRatings([
    { operator_id: "a", rating: 5 },
    { operator_id: "a", rating: 4 },
    { operator_id: "b", rating: 2 },
    { operator_id: "a", rating: 4 },
    { operator_id: "a", rating: 9 },
  ]);
  assert.deepEqual(map.get("a"), { average: 4.3, count: 3, stars: [0, 0, 0, 2, 1] });
  assert.deepEqual(publicRating(map.get("a")), { average: 4.3, count: 3 });
  assert.equal(publicRating(map.get("b")), null, "one rating isn't shown");
  assert.equal(publicRating(undefined), null);
});

const paid = { status: "Booked", travel_date: "2026-12-20", operator_id: "op", booking_fee_status: "paid", review_requested_at: null, phone: "0991234567" };

test("the rating SMS goes once, 1 to 3 days after a paid trip", () => {
  assert.equal(reviewRequestDue(paid, "2026-12-21"), true);
  assert.equal(reviewRequestDue(paid, "2026-12-23"), true);
  assert.equal(reviewRequestDue(paid, "2026-12-24"), false, "too long ago");
  assert.equal(reviewRequestDue(paid, "2026-12-20"), false, "trip is today");
  assert.equal(reviewRequestDue({ ...paid, review_requested_at: "2026-12-21T10:00:00Z" }, "2026-12-21"), false);
  assert.equal(reviewRequestDue({ ...paid, booking_fee_status: "unpaid" }, "2026-12-21"), false);
  assert.equal(reviewRequestDue({ ...paid, status: "Cancelled" }, "2026-12-21"), false);
  assert.equal(reviewRequestDue({ ...paid, operator_id: null }, "2026-12-21"), false);
});

test("only trips that happened can be rated", () => {
  assert.deepEqual(canReview(paid, "2026-12-20"), { ok: true });
  assert.equal(canReview(paid, "2026-12-19").ok, false);
  assert.equal(canReview({ ...paid, status: "Expired" }, "2026-12-22").ok, false);
});

test("a rating is 1 to 5 stars with an optional short comment", () => {
  assert.deepEqual(parseReviewInput({ rating: 4, comment: "  On time,\n friendly driver " }), { ok: true, rating: 4, comment: "On time, friendly driver" });
  assert.deepEqual(parseReviewInput({ rating: 5 }), { ok: true, rating: 5, comment: null });
  assert.equal(parseReviewInput({ rating: 0 }).ok, false);
  assert.equal(parseReviewInput({ rating: 3.5 }).ok, false);
  assert.equal(parseReviewInput({ rating: 3, comment: "x".repeat(501) }).ok, false);
});

test("the SMS is short and names the bus company", () => {
  const message = reviewRequestMessage("Grace Banda", "Lakeside Coaches", "https://travelwithhawkins.com/rate/abcdefghijklmnopqrstuv");
  assert.match(message, /^Hi Grace, how was your trip with Lakeside Coaches\?/);
  assert.ok(message.length <= 160, `${message.length} characters`);
});

test("rating SMS only go out in the day, Malawi time", () => {
  assert.equal(withinSendingHours(new Date("2026-12-21T07:30:00Z")), true, "09:30 in Malawi");
  assert.equal(withinSendingHours(new Date("2026-12-21T05:30:00Z")), false, "07:30 in Malawi");
  assert.equal(withinSendingHours(new Date("2026-12-21T17:30:00Z")), false, "19:30 in Malawi");
});
