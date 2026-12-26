import assert from "node:assert/strict";
import test from "node:test";
import { addDays, looseKey, moveProblem, readTripKey, seatNumbersFor, tripStatus } from "./adminTrips.ts";

const people = (...statuses: string[]) => statuses.map((status) => ({ status }));

test("a trip says where the bus is only from what was marked", () => {
  assert.equal(tripStatus("published", []), "on_sale");
  assert.equal(tripStatus("closed", people("Confirmed")), "stopped");
  assert.equal(tripStatus("cancelled", people("Confirmed")), "cancelled");
  assert.equal(tripStatus("published", people("Boarding", "Confirmed", "Cancelled")), "boarding");
  assert.equal(tripStatus("published", people("Departed", "Expired")), "on_road");
  assert.equal(tripStatus("published", people("Arrived", "Completed")), "arrived");
  assert.equal(tripStatus("published", people("Completed", "Completed")), "done");
});

test("seats count people who still hold one", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  const rows = [
    { seats: 2, status: "Confirmed", bookingFeeStatus: "paid" },
    { seats: 1, status: "Booked", bookingFeeStatus: "unpaid", bookingExpiresAt: "2027-01-01T12:00:00Z" },
    { seats: 1, status: "Confirmed", bookingFeeStatus: "unpaid", fareStatus: "paid" },
    { seats: 3, status: "Booked", bookingFeeStatus: "unpaid", bookingExpiresAt: "2027-01-01T09:00:00Z" },
    { seats: 4, status: "Cancelled", bookingFeeStatus: "paid" },
  ];
  assert.deepEqual(seatNumbersFor(rows, now), { booked: 4, paid: 3, bookings: 4 });
});

test("people without a bus are kept apart by company", () => {
  const company = "a0000000-1111-4111-8111-111111111111";
  assert.notEqual(looseKey("TRIP-1", company), looseKey("TRIP-1", null));
  assert.deepEqual(readTripKey(looseKey("TRIP-20270104-MZUNI-01", company)), { tripId: "TRIP-20270104-MZUNI-01", companyId: company });
  assert.deepEqual(readTripKey(looseKey("TRIP-1", null)), { tripId: "TRIP-1", companyId: null });
  assert.deepEqual(readTripKey(company), { departureId: company });
  for (const wrong of ["", "x", "loose~", "loose~a,b~none", "loose~TRIP-1~me"]) assert.equal(readTripKey(wrong), null, wrong);
});

test("days and reasons", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.match(moveProblem("insufficient_seats"), /free seats/);
  assert.match(moveProblem(undefined), /Try again/);
});
