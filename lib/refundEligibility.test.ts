import assert from "node:assert/strict";
import test from "node:test";
import { hasCustomerPayment } from "./refundEligibility.ts";

test("a booking with nothing paid is not owed a refund", () => {
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "unpaid", fareStatus: "unpaid" }), false);
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "failed", fareStatus: "cash_selected" }), false);
  assert.equal(hasCustomerPayment({}), false);
});

test("a paid booking fee or any collected fare means a refund is owed", () => {
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "paid", fareStatus: "unpaid" }), true);
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "unpaid", fareStatus: "paid" }), true);
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "unpaid", fareStatus: "partially_paid" }), true);
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "unpaid", fareStatus: "cash_collected" }), true);
});

test("an already fully refunded booking is not flagged again", () => {
  assert.equal(hasCustomerPayment({ bookingFeeStatus: "refunded", fareStatus: "refunded" }), false);
});
