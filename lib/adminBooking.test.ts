import assert from "node:assert/strict";
import test from "node:test";
import { bookingNext, bookingState, historyLine, needsCompany, needsPayment } from "./adminBooking.ts";

const TODAY = "2027-01-04";
const NOW = Date.parse("2027-01-04T10:00:00Z");
const base = { status: "Booked", bookingFeeStatus: "unpaid" as const, fareStatus: "unpaid" as const, travelDate: "2027-01-09", bookingExpiresAt: "2027-01-05T10:00:00Z", fare: 45000, seats: 2 };
const state = (change: object) => bookingState({ ...base, ...change }, TODAY, NOW).text;
const next = (change: object) => bookingNext({ ...base, ...change }, TODAY, NOW);

test("one word says how a booking is", () => {
  assert.equal(state({}), "Not paid yet");
  assert.equal(state({ bookingExpiresAt: "2027-01-04T09:00:00Z" }), "Not paid in time");
  assert.equal(state({ status: "Confirmed", bookingFeeStatus: "paid" }), "Seat paid");
  assert.equal(state({ status: "Confirmed", bookingFeeStatus: "paid", fareStatus: "cash_collected" }), "All paid");
  assert.equal(state({ status: "Confirmed", bookingFeeStatus: "paid", travelDate: "2027-01-02" }), "Trip is over");
  assert.equal(state({ status: "Cancelled", bookingFeeStatus: "paid" }), "Cancelled");
  assert.equal(state({ paymentMode: "full_upfront", fareStatus: "paid", partnerStatus: "declined" }), "Company said no");
});

test("what happens next names the money and the time, and never says a cancelled booking is fine", () => {
  assert.match(next({}).note, /until Tue 5 Jan 12:00/);
  assert.match(next({ status: "Confirmed", bookingFeeStatus: "paid" }).note, /MWK 90,000 for the fare is still to pay/);
  assert.match(next({ status: "Cancelled", bookingFeeStatus: "paid" }).note, /money went back/);
  assert.match(next({ status: "Confirmed", bookingFeeStatus: "paid", travelDate: "2027-01-02" }).title, /passed/);
});

test("who to call: only people who can still pay", () => {
  assert.equal(needsPayment(base, TODAY, NOW), true);
  assert.equal(needsPayment({ ...base, bookingExpiresAt: "2027-01-04T09:00:00Z" }, TODAY, NOW), false);
  assert.equal(needsPayment({ ...base, travelDate: "2027-01-01" }, TODAY, NOW), false);
  assert.equal(needsPayment({ ...base, bookingFeeStatus: "paid" }, TODAY, NOW), false);
  assert.equal(needsCompany({ ...base, paymentMode: "full_upfront", fareStatus: "paid", partnerStatus: "timed_out" }), true);
});

test("history in plain words", () => {
  assert.equal(historyLine({ action: "update_booking", previous_value: { status: "Confirmed" }, new_value: { status: "Departed" } }), "Marked as on the road");
  assert.equal(historyLine({ action: "update_booking", previous_value: { fare: null }, new_value: { fare: 45000 } }), "Fare set to MWK 45,000");
  assert.equal(historyLine({ action: "move_booking" }), "Moved to another bus");
  assert.equal(historyLine({ action: "something_new" }), "Something new");
});
