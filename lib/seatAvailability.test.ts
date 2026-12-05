import assert from "node:assert/strict";
import test from "node:test";
import { countReservedSeats, holdsSeat, resolveDefaultCapacity, seatsLeft } from "./seatAvailability.ts";

const NOW = new Date("2026-12-05T12:00:00Z");

test("cancelled and expired bookings hold no seat", () => {
  assert.equal(holdsSeat({ seats: 2, status: "Cancelled" }, NOW), false);
  assert.equal(holdsSeat({ seats: 2, status: "Expired" }, NOW), false);
});

test("an unpaid hold past its deadline holds no seat; a paid one still does", () => {
  assert.equal(holdsSeat({ status: "Booked", bookingFeeStatus: "unpaid", bookingExpiresAt: "2026-12-05T11:00:00Z" }, NOW), false);
  assert.equal(holdsSeat({ status: "Booked", bookingFeeStatus: "unpaid", bookingExpiresAt: "2026-12-05T13:00:00Z" }, NOW), true);
  assert.equal(holdsSeat({ status: "Confirmed", bookingFeeStatus: "paid", bookingExpiresAt: "2026-12-05T11:00:00Z" }, NOW), true);
  assert.equal(holdsSeat({ status: "Booked", bookingFeeStatus: "unpaid" }, NOW), true);
});

test("countReservedSeats sums seats of bookings that hold a place", () => {
  const reserved = countReservedSeats(
    [
      { seats: 2, status: "Confirmed", bookingFeeStatus: "paid" },
      { seats: 3, status: "Cancelled" },
      { seats: 1, status: "Booked", bookingFeeStatus: "unpaid", bookingExpiresAt: "2026-12-01T00:00:00Z" },
      { seats: null, status: "Boarding" },
    ],
    NOW
  );
  assert.equal(reserved, 3);
});

test("default capacity: route capacity, then settings.max_seats, then 15", () => {
  assert.equal(resolveDefaultCapacity(70, 14), 70);
  assert.equal(resolveDefaultCapacity(null, 14), 14);
  assert.equal(resolveDefaultCapacity(0, "nope"), 15);
});

test("seatsLeft never goes below zero", () => {
  assert.equal(seatsLeft(14, 3), 11);
  assert.equal(seatsLeft(14, 20), 0);
});
