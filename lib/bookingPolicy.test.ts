import assert from "node:assert/strict";
import test from "node:test";
import { bookingFeeTotal } from "./bookingPolicy.ts";

test("the booking fee is charged for each seat", () => {
  assert.equal(bookingFeeTotal(5000, 1), 5000);
  assert.equal(bookingFeeTotal(5000, 3), 15000);
  assert.equal(bookingFeeTotal(0, 3), 0);
  assert.equal(bookingFeeTotal(5000, 0), 5000);
});
