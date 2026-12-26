import assert from "node:assert/strict";
import test from "node:test";
import { bookingFigures } from "./bookingFigures.ts";

const NOW = Date.parse("2027-01-04T10:00:00Z");
const one = (change: object) => ({ phone: "+265991000001", status: "Booked", seats: 1, fare: 45000, bookingFeeAmount: 5000, bookingFeeStatus: "unpaid" as const, fareStatus: "unpaid" as const, ...change });

test("money still to come leaves out cancelled bookings and people who ran out of time", () => {
  const figures = bookingFigures([
    one({ bookingExpiresAt: "2027-01-05T10:00:00Z" }),
    one({ status: "Expired" }),
    one({ status: "Cancelled" }),
    one({ bookingExpiresAt: "2027-01-03T10:00:00Z" }),
  ], NOW);
  assert.equal(figures.toCollect, 50000);
  assert.equal(figures.notPaidInTime, 2);
  assert.equal(figures.cancelled, 1);
  assert.equal(figures.seats, 1);
});

test("money we have counts, whatever happened to the booking later", () => {
  const figures = bookingFigures([
    one({ status: "Completed", bookingFeeStatus: "paid", fareStatus: "cash_collected", seats: 2, bookingFeeAmount: 10000 }),
    one({ status: "Cancelled", bookingFeeStatus: "paid" }),
  ], NOW);
  assert.equal(figures.collected, 10000 + 90000 + 5000);
  assert.equal(figures.toCollect, 0);
  assert.equal(figures.finished, 1);
});

test("the same phone number is one traveller, and money given back needs a look", () => {
  const figures = bookingFigures([one({}), one({ phone: "0991000001" }), one({ phone: "0881000002", bookingFeeStatus: "refunded" })], NOW);
  assert.equal(figures.travellers, 2);
  assert.equal(figures.fees.look.bookings, 1);
  assert.equal(figures.fees.waiting.bookings, 2);
});
