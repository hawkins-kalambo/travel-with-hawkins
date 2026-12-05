import assert from "node:assert/strict";
import test from "node:test";
import { bookingRoute, bookingsToCsv, dateRangeFor, groupBookings, inDateRange, malawiToday, totalsFor } from "./adminBookingGroups.ts";

const context = {
  operatorNames: { "op-1": "Travel With Hawkins", "op-2": "Sososo Coaches" },
  departures: { "dep-1": { departureTime: "07:30:00", busName: "Blue Liner", registration: "MZ 1234" } },
};

test("dateRangeFor gives Malawi quick ranges", () => {
  // 2026-12-05 is a Saturday.
  assert.deepEqual(dateRangeFor("today", "2026-12-05"), { from: "2026-12-05", to: "2026-12-05" });
  assert.deepEqual(dateRangeFor("tomorrow", "2026-12-31"), { from: "2027-01-01", to: "2027-01-01" });
  assert.deepEqual(dateRangeFor("week", "2026-12-05"), { from: "2026-11-30", to: "2026-12-06" });
  assert.deepEqual(dateRangeFor("month", "2026-02-10"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(dateRangeFor("upcoming", "2026-12-05"), { from: "2026-12-05", to: null });
  assert.deepEqual(dateRangeFor("custom", "2026-12-05", { from: "2026-12-01" }), { from: "2026-12-01", to: null });
  assert.equal(inDateRange("2026-12-06", { from: "2026-12-05", to: null }), true);
  assert.equal(inDateRange("2026-12-04", { from: "2026-12-05", to: null }), false);
  assert.equal(inDateRange(undefined, { from: null, to: null }), true);
  assert.equal(malawiToday(new Date("2026-12-05T22:30:00Z")), "2026-12-06");
});

test("bookingRoute reads new fields and old 'A - B' destinations", () => {
  assert.equal(bookingRoute({ journeyOrigin: "Lilongwe", journeyDestination: "Mzuni", destination: "x" }).label, "Lilongwe → Mzuni");
  assert.deepEqual(bookingRoute({ destination: "Mzuzu - Lilongwe" }), { from: "Mzuzu", to: "Lilongwe", label: "Mzuzu → Lilongwe" });
  assert.equal(bookingRoute({ destination: "Somewhere" }).label, "Somewhere");
});

test("totalsFor counts active seats, collected money and unpaid fares", () => {
  const totals = totalsFor([
    { status: "Confirmed", seats: 2, fare: 20000, fareStatus: "paid", bookingFeeAmount: 1000, bookingFeeStatus: "paid" },
    { status: "Booked", seats: 1, fare: 15000, fareStatus: "unpaid" },
    { status: "Cancelled", seats: 3, fare: 15000, fareStatus: "unpaid" },
  ]);
  assert.deepEqual(totals, { bookings: 2, seats: 3, collected: 41000, fareUnpaid: 15000, cancelled: 1 });
});

test("groupBookings groups by trip, operator and date", () => {
  const bookings = [
    { bookingId: "a", operatorId: "op-1", travelDate: "2026-12-10", destination: "Mzuzu - Lilongwe", status: "Booked", seats: 1 },
    { bookingId: "b", operatorId: "op-1", travelDate: "2026-12-10", destination: "Mzuzu - Lilongwe", status: "Booked", seats: 2 },
    { bookingId: "c", operatorId: "op-2", travelDate: "2026-12-10", departureId: "dep-1", journeyOrigin: "Lilongwe", journeyDestination: "Blantyre", status: "Booked" },
    { bookingId: "d", operatorId: "op-2", travelDate: "2026-12-12", destination: "Mzuzu - Lilongwe", status: "Booked" },
  ];

  const trips = groupBookings(bookings, "trip", context);
  assert.equal(trips.length, 3);
  assert.equal(trips[0].bookings[0].bookingId, "d"); // newest date first
  const bus = trips.find((group) => group.key === "dep:dep-1");
  assert.ok(bus?.subtitle.includes("07:30") && bus.subtitle.includes("Blue Liner") && bus.subtitle.includes("Sososo Coaches"));
  const mzuzu = trips.find((group) => group.bookings.length === 2);
  assert.equal(mzuzu?.totals.seats, 3);

  const operators = groupBookings(bookings, "operator", context);
  assert.deepEqual(operators.map((group) => group.title), ["Sososo Coaches", "Travel With Hawkins"]);

  assert.equal(groupBookings(bookings, "date", context).length, 2);
  assert.deepEqual(groupBookings(bookings, "none", context), []);
});

test("bookingsToCsv escapes values and blocks spreadsheet formulas", () => {
  const csv = bookingsToCsv(
    [{ bookingId: "B1", operatorId: "op-1", name: '=HYPERLINK("x")', phone: "+265 99", destination: "Mzuzu - Lilongwe", seats: 2, fare: 10000, fareStatus: "paid", status: "Confirmed" }],
    context,
  );
  const [header, row] = csv.split("\r\n");
  assert.ok(header.startsWith("Booking ID,Operator,Travel date"));
  assert.ok(row.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(row.includes("'+265 99"));
  assert.ok(row.includes("Travel With Hawkins"));
  assert.ok(row.includes(",20000,"));
});
