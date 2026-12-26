import assert from "node:assert/strict";
import test from "node:test";
import { daysAway, isUpcoming, sortTrips, tripPlaces, tripState, whenText, type CustomerTrip } from "./customerTrips.ts";

const today = "2027-01-04";
const trip = (over: Partial<CustomerTrip>): CustomerTrip => ({ bookingId: "TWH-1", status: "Booked", travelDate: "2027-01-10", bookingFeeStatus: "unpaid", ...over });

test("a trip stays upcoming on the day of travel", () => {
  assert.equal(isUpcoming(trip({ travelDate: today }), today), true);
  assert.equal(isUpcoming(trip({ travelDate: "2027-01-03" }), today), false);
});

test("cancelled, expired and completed bookings are never upcoming", () => {
  for (const status of ["Cancelled", "Expired", "Completed"]) assert.equal(isUpcoming(trip({ status }), today), false);
});

test("upcoming trips come soonest first and earlier trips newest first", () => {
  const list = [trip({ bookingId: "c", travelDate: "2027-01-20" }), trip({ bookingId: "b", travelDate: "2027-01-05", departureTime: "13:00" }), trip({ bookingId: "a", travelDate: "2027-01-05", departureTime: "06:30" }), trip({ bookingId: "x", travelDate: "2026-11-01" }), trip({ bookingId: "y", travelDate: "2026-12-01" })];
  const { upcoming, earlier } = sortTrips(list, today);
  assert.deepEqual(upcoming.map((t) => t.bookingId), ["a", "b", "c"]);
  assert.deepEqual(earlier.map((t) => t.bookingId), ["y", "x"]);
});

test("the label says what the traveller needs to know", () => {
  assert.equal(tripState(trip({}), today).label, "Not paid yet");
  assert.equal(tripState(trip({ bookingFeeStatus: "paid" }), today).label, "Confirmed");
  assert.equal(tripState(trip({ status: "Expired" }), today).label, "Not paid in time");
  assert.equal(tripState(trip({ travelDate: "2026-12-01", bookingFeeStatus: "paid" }), today).label, "Travelled");
  assert.equal(tripState(trip({ travelDate: "2026-12-01" }), today).label, "Not paid");
});

test("places come from the journey, or from the destination text on older bookings", () => {
  assert.deepEqual(tripPlaces(trip({ destination: "Mzuzu City - Karonga" })), { from: "Mzuzu City", to: "Karonga" });
  assert.deepEqual(tripPlaces(trip({ destination: "Lilongwe" })), { from: "", to: "Lilongwe" });
  assert.deepEqual(tripPlaces(trip({ destination: "x", journeyOrigin: "Jenda", journeyDestination: "Kasungu" })), { from: "Jenda", to: "Kasungu" });
});

test("how far away a trip is", () => {
  assert.equal(whenText(daysAway(trip({ travelDate: today }), today)), "today");
  assert.equal(whenText(daysAway(trip({ travelDate: "2027-01-05" }), today)), "tomorrow");
  assert.equal(whenText(daysAway(trip({}), today)), "in 6 days");
});
