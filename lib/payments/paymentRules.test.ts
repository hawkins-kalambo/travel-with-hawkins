import assert from "node:assert/strict";
import test from "node:test";
import { getExpectedAmount, paymentIneligibility } from "./paymentRules.ts";

const NOW = new Date("2026-12-06T10:00:00Z");
const LATER = "2026-12-06T11:00:00Z";

test("visitor transfer: whole-vehicle price charged once, no booking fee needed", () => {
  const booking = { status: "Booked", paymentMode: "full_upfront" as const, fare: 60000, seats: 4, bookingFeeStatus: "unpaid" as const, fareStatus: "unpaid" as const, bookingExpiresAt: LATER };
  assert.equal(getExpectedAmount(booking, "transport_fare"), 60000, "not 4 x 60000");
  assert.equal(paymentIneligibility(booking, "transport_fare", NOW), null);
});

test("visitor transfer: an expired hold or an already-paid fare can't start a payment", () => {
  const base = { status: "Booked", paymentMode: "full_upfront" as const, fare: 60000 };
  assert.equal(paymentIneligibility({ ...base, bookingExpiresAt: "2026-12-06T09:59:00Z" }, "transport_fare", NOW), "booking_expired");
  assert.equal(paymentIneligibility({ ...base, status: "Expired" }, "transport_fare", NOW), "booking_expired");
  assert.equal(paymentIneligibility({ ...base, fareStatus: "paid" as const }, "transport_fare", NOW), "fare_already_paid");
  assert.equal(paymentIneligibility({ ...base, status: "Cancelled" }, "transport_fare", NOW), "booking_cancelled");
});

test("normal bus booking is unchanged: fee first, then fare x seats", () => {
  const booking = { status: "Booked", fare: 15000, seats: 2, bookingFeeStatus: "unpaid" as const, fareStatus: "unpaid" as const, bookingFeeAmount: 2000 };
  assert.equal(paymentIneligibility(booking, "transport_fare", NOW), "booking_fee_not_paid");
  assert.equal(paymentIneligibility(booking, "booking_fee", NOW), null);
  assert.equal(getExpectedAmount(booking, "booking_fee"), 2000);
  assert.equal(paymentIneligibility({ ...booking, bookingFeeStatus: "paid" as const }, "transport_fare", NOW), null);
  assert.equal(getExpectedAmount(booking, "transport_fare"), 30000);
  assert.equal(paymentIneligibility({ ...booking, bookingFeeStatus: "paid" as const, fareStatus: "cash_collected" as const }, "transport_fare", NOW), "fare_already_paid");
});
