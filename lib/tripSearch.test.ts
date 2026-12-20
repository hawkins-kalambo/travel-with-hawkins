import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBookHref,
  buildBookingPayload,
  busHighlights,
  dateWindow,
  formatTripDate,
  isIsoDate,
  isUuid,
  parseBusesResponse,
  seatsLeftLabel,
  sortBuses,
  type BusOption,
} from "./tripSearch.ts";

const ROUTE = "11111111-1111-4111-8111-111111111111";

function bus(id: string, time: string, fare: number, seatsLeft: number): BusOption {
  return {
    departureId: id,
    routeId: ROUTE,
    departureTime: time,
    fare,
    capacity: 60,
    seatsLeft,
    available: seatsLeft > 0,
    operator: { name: "Op", logoUrl: null },
    vehicle: null,
    stops: [],
    arrivalTime: null,
  };
}

test("parseBusesResponse keeps well-formed buses and drops broken rows", () => {
  const buses = parseBusesResponse({
    success: true,
    buses: [
      { departureId: "d1", routeId: ROUTE, departureTime: "06:00", fare: 35000, capacity: 65, seatsLeft: 23, available: true, operator: { name: "TWH", logoUrl: null }, vehicle: { name: "Coach", features: ["AC"], photos: [] } },
      { departureId: "d2", routeId: ROUTE, departureTime: "bad", fare: 1 },
      { routeId: ROUTE, departureTime: "07:00" },
    ],
  });
  assert.equal(buses.length, 1);
  assert.equal(buses[0].operator.name, "TWH");
  assert.deepEqual(buses[0].vehicle?.features, ["AC"]);
  assert.deepEqual(parseBusesResponse({ success: false }), []);
  assert.deepEqual(parseBusesResponse(null), []);
});

test("parseBusesResponse never treats a bus with no seats as available", () => {
  const [only] = parseBusesResponse({ success: true, buses: [{ departureId: "d", routeId: ROUTE, departureTime: "06:00", seatsLeft: 0, available: true }] });
  assert.equal(only.available, false);
  assert.equal(only.operator.name, "Bus company");
});

test("sortBuses puts full buses last and sorts by time or fare", () => {
  const list = [bus("a", "13:00", 30000, 10), bus("b", "06:00", 35000, 0), bus("c", "08:30", 32000, 4)];
  assert.deepEqual(sortBuses(list, "earliest").map((b) => b.departureId), ["c", "a", "b"]);
  assert.deepEqual(sortBuses(list, "cheapest").map((b) => b.departureId), ["a", "c", "b"]);
});

test("busHighlights tags the earliest and a cheaper bus only when they differ", () => {
  const tags = busHighlights([bus("a", "06:00", 35000, 5), bus("b", "08:30", 32000, 5), bus("c", "05:00", 40000, 0)]);
  assert.equal(tags.get("a"), "Earliest");
  assert.equal(tags.get("b"), "Cheapest");
  assert.equal(tags.has("c"), false);
  assert.equal(busHighlights([bus("a", "06:00", 35000, 5)]).size, 0);
});

test("dateWindow shows two days before the chosen date but never the past", () => {
  assert.deepEqual(dateWindow("2026-12-24", "2026-12-20"), [
    "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28",
  ]);
  assert.equal(dateWindow("2026-12-21", "2026-12-20")[0], "2026-12-20");
  assert.equal(dateWindow("", "2026-12-20")[0], "2026-12-20");
  assert.equal(dateWindow("2026-12-01", "2026-12-20")[0], "2026-12-20");
  assert.equal(dateWindow("2026-12-30", "2026-12-20")[6], "2027-01-03");
});

test("formatTripDate reads well and ignores bad input", () => {
  assert.equal(formatTripDate("2026-12-22"), "Tue 22 Dec");
  assert.equal(formatTripDate("2026-12-22", "parts"), "Tue|22 Dec");
  assert.equal(formatTripDate("22/12/2026"), "");
});

test("seatsLeftLabel warns when few seats remain", () => {
  assert.equal(seatsLeftLabel({ seatsLeft: 23, available: true }), "23 seats left");
  assert.equal(seatsLeftLabel({ seatsLeft: 1, available: true }), "Only 1 seat left");
  assert.equal(seatsLeftLabel({ seatsLeft: 0, available: false }), "Full for this date");
});

test("isUuid and isIsoDate validate query values", () => {
  assert.equal(isUuid(ROUTE), true);
  assert.equal(isUuid("abc"), false);
  assert.equal(isIsoDate("2026-12-22"), true);
  assert.equal(isIsoDate("2026-13-45"), false);
});

test("buildBookHref carries the trip, route and bus", () => {
  assert.equal(
    buildBookHref({ from: "Lilongwe", to: "Mzuzu City", date: "2026-12-22", seats: 2, routeId: ROUTE, departureId: "d1" }),
    `/book?from=Lilongwe&to=Mzuzu+City&date=2026-12-22&seats=2&route=${ROUTE}&bus=d1`
  );
  assert.equal(buildBookHref({ from: "A", to: "B", seats: 1 }), "/book?from=A&to=B&seats=1");
});

test("buildBookingPayload matches the home page pop-up for a campus trip", () => {
  const body = buildBookingPayload({
    trip: { kind: "campus", homeDistrict: "Lilongwe", university: "Mzuzu University (MZUNI)", universityId: "u1", direction: "to_university" },
    name: " Hawkins ",
    phone: "0991234567",
    email: "",
    studentId: "BRESE",
    seats: 1,
    travelDate: "2026-12-22",
    routeId: ROUTE,
    departureId: "d1",
    referralCode: "",
  });
  assert.deepEqual(body, {
    name: "Hawkins",
    studentId: "BRESE",
    phone: "0991234567",
    email: "",
    seats: 1,
    travelDate: "2026-12-22",
    referralCode: undefined,
    destination: "Lilongwe - Mzuzu University (MZUNI)",
    pickup: "Lilongwe",
    location: "Home district",
    bookingType: "custom",
    routeId: ROUTE,
    departureId: "d1",
    universityId: "u1",
    journeyDirection: "to_university",
    homeDistrict: "Lilongwe",
  });
});

test("buildBookingPayload for a town trip drops student fields and a bus without a route", () => {
  const body = buildBookingPayload({
    trip: { kind: "general", origin: "Lilongwe", destination: "Blantyre" },
    name: "A Traveller",
    phone: "0991234567",
    email: "a@b.mw",
    studentId: "should-not-send",
    seats: 2,
    travelDate: "2026-12-22",
    departureId: "d1",
    referralCode: "AMB1",
  });
  assert.equal(body.destination, "Lilongwe - Blantyre");
  assert.equal(body.studentId, "");
  assert.equal(body.location, "Pickup point");
  assert.equal(body.pickup, "Lilongwe");
  assert.equal(body.departureId, undefined);
  assert.equal(body.universityId, undefined);
  assert.equal(body.journeyDirection, undefined);
  assert.equal(body.referralCode, "AMB1");
});

test("buildBookingPayload going home picks up at the university", () => {
  const body = buildBookingPayload({
    trip: { kind: "campus", homeDistrict: "Blantyre", university: "Mzuzu University (MZUNI)", direction: "from_university" },
    name: "Student",
    phone: "0991234567",
    email: "",
    studentId: "",
    seats: 1,
    travelDate: "2026-12-22",
  });
  assert.equal(body.destination, "Mzuzu University (MZUNI) - Blantyre");
  assert.equal(body.pickup, "Mzuzu University (MZUNI)");
  assert.equal(body.location, "University");
});
