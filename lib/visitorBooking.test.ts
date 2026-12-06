import assert from "node:assert/strict";
import test from "node:test";
import { approxUsd, normalizeInternationalPhone, partnerRespondBy, pickupAtIso, validateVisitorBooking } from "./visitorBooking.ts";

const NOW = new Date("2026-12-06T08:00:00Z"); // 10:00 in Malawi
const pickup = { tripKind: "airport_pickup", maxPassengers: 6, maxBags: 8, fare: 60000 };
const good = {
  name: "Jane Smith", email: "Jane@Example.com", phone: "+44 7700 900123", country: "United Kingdom",
  pickupDate: "2026-12-20", pickupTime: "14:30", passengers: 3, bags: 4, flightNumber: "et 877", pickupDetails: "Sunbird Capital",
};

test("phone numbers: international kept, Malawian local given +265, junk refused", () => {
  assert.equal(normalizeInternationalPhone("+44 7700 900123"), "+447700900123");
  assert.equal(normalizeInternationalPhone("0044 7700 900123"), "+447700900123");
  assert.equal(normalizeInternationalPhone("0999 123 456"), "+265999123456");
  assert.equal(normalizeInternationalPhone("12345"), null);
});

test("pickupAtIso is Malawi time and refuses impossible dates", () => {
  assert.equal(pickupAtIso("2026-12-20", "14:30"), "2026-12-20T14:30:00+02:00");
  assert.equal(pickupAtIso("2026-02-30", "10:00"), null);
  assert.equal(pickupAtIso("2026-12-20", "25:00"), null);
});

test("validateVisitorBooking accepts a normal airport pickup", () => {
  const result = validateVisitorBooking(good, pickup, NOW);
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.value.email, "jane@example.com");
  assert.equal(result.value.flightNumber, "ET877");
  assert.equal(result.value.pickupAt, "2026-12-20T14:30:00+02:00");
});

test("validateVisitorBooking enforces lead time, sizes, email and flight number", () => {
  assert.equal(validateVisitorBooking({ ...good, pickupDate: "2026-12-06", pickupTime: "16:00" }, pickup, NOW).ok, false, "only 6h ahead");
  assert.equal(validateVisitorBooking({ ...good, passengers: 7 }, pickup, NOW).ok, false);
  assert.equal(validateVisitorBooking({ ...good, bags: 9 }, pickup, NOW).ok, false);
  assert.equal(validateVisitorBooking({ ...good, email: "nope" }, pickup, NOW).ok, false);
  assert.equal(validateVisitorBooking({ ...good, flightNumber: "" }, pickup, NOW).ok, false, "airport pickup needs a flight");
  assert.equal(validateVisitorBooking({ ...good, flightNumber: "" }, { ...pickup, tripKind: "destination_trip" }, NOW).ok, true);
  assert.equal(validateVisitorBooking({ ...good, country: "" }, pickup, NOW).ok, false);
});

test("partnerRespondBy is 6h after payment, but never later than 3h before pickup", () => {
  assert.equal(partnerRespondBy("2026-12-06T08:00:00Z", "2026-12-20T12:30:00Z").toISOString(), "2026-12-06T14:00:00.000Z");
  assert.equal(partnerRespondBy("2026-12-06T08:00:00Z", "2026-12-06T16:00:00Z").toISOString(), "2026-12-06T13:00:00.000Z");
});

test("approxUsd shows a rounded dollar price only when a rate is set", () => {
  assert.equal(approxUsd(60000, 1750), "≈ US$34");
  assert.equal(approxUsd(350000, 1750), "≈ US$200");
  assert.equal(approxUsd(60000, null), null);
});
