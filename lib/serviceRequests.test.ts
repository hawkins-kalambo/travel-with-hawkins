import { test } from "node:test";
import assert from "node:assert/strict";
import {
  adminAlertSms,
  customerConfirmationSms,
  detectServiceRequest,
  normalizeRequestPhone,
  parseServiceRequest,
  referenceFrom,
  requestSummary,
  serviceFromSlug,
} from "./serviceRequests.ts";

const TODAY = "2026-12-21";
const base = { name: "Grace Banda", phone: "0991 234 567", travelDate: "2026-12-22", travelTime: "06:30", passengers: 2 };

test("each service asks for what it needs", () => {
  const taxi = parseServiceRequest({ ...base, service: "taxi", pickup: "Area 47", destination: "Old Town" }, TODAY);
  assert.equal(taxi.ok, true);
  if (taxi.ok) assert.equal(taxi.request.phone, "+265991234567");

  const cases: [Record<string, unknown>, RegExp][] = [
    [{ ...base, service: "taxi", destination: "Old Town" }, /pick you up/],
    [{ ...base, service: "taxi", pickup: "A", destination: "B", travelTime: "" }, /pickup time/],
    [{ ...base, service: "airport_pickup", pickup: "Kamuzu", travelTime: "" , destination: "Hotel" }, /flight lands/],
    [{ ...base, service: "airport_dropoff", pickup: "Hotel" }, /Choose the airport/],
    [{ ...base, service: "car_hire", pickup: "Lilongwe" }, /How many days/],
    [{ ...base, service: "tour" }, /Where would you like to go/],
    [{ ...base, service: "taxi", pickup: "A", destination: "B", travelDate: "2026-12-01" }, /already passed/],
    [{ ...base, service: "taxi", pickup: "A", destination: "B", phone: "12345" }, /phone number/],
    [{ ...base, service: "helicopter" }, /Choose a service/],
  ];
  for (const [body, message] of cases) {
    const r = parseServiceRequest(body, TODAY);
    assert.equal(r.ok, false, JSON.stringify(body));
    if (!r.ok) assert.match(r.error, message);
  }
});

test("a taxi now needs no date or time", () => {
  const r = parseServiceRequest({ name: "Peter", phone: "0881234567", service: "taxi", pickup: "Sector 3", destination: "KCH", asSoonAsPossible: true }, TODAY);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.request.travelDate, TODAY);
    assert.match(requestSummary(r.request), /Sector 3 → KCH, now/);
  }
});

test("visitors can leave a foreign number with its country code", () => {
  assert.equal(normalizeRequestPhone("+44 7700 900123"), "+447700900123");
  assert.equal(normalizeRequestPhone("0044 7700 900123"), "+447700900123");
  assert.equal(normalizeRequestPhone("7700900123"), null);
  assert.equal(normalizeRequestPhone("0991234567"), "+265991234567");
});

test("the admin SMS has who, what and when", () => {
  const r = parseServiceRequest({ ...base, service: "airport_pickup", pickup: "Kamuzu International Airport (LLW), Lilongwe", destination: "Sunbird Capital", flightNumber: "et877", bags: 3 }, TODAY);
  assert.ok(r.ok);
  if (!r.ok) return;
  const sms = adminAlertSms("RQ-4821", r.request, "web", "https://x/admin/requests?id=1");
  assert.match(sms, /^New airport pickup request RQ-4821: Grace Banda 0991 234 567\. Kamuzu .* → Sunbird Capital, Tue 22 Dec 06:30, flight ET877, 2 people, 3 bags\. https:/);
  assert.match(customerConfirmationSms("RQ-4821", r.request), /^Hi Grace, we got your airport pickup request \(RQ-4821\)/);
  assert.match(referenceFrom(0), /^RQ-1000$/);
  assert.match(referenceFrom(0.9999), /^RQ-\d{5}$/);
});

test("WhatsApp messages about taxis, airports, cars and tours are recognised; bus questions are not", () => {
  const cases: [string, string | null][] = [
    ["I need a taxi from area 47", "taxi"],
    ["can you pick me up at chileka airport", "airport_pickup"],
    ["I need a ride to the airport tomorrow", "airport_dropoff"],
    ["drop me at KIA for my flight", "airport_dropoff"],
    ["do you have car hire", "car_hire"],
    ["want to rent a car for 3 days", "car_hire"],
    ["safari in liwonde", "tour"],
    ["bus to Zomba tomorrow", null],
    ["how much is the booking fee", null],
  ];
  for (const [message, kind] of cases) assert.equal(detectServiceRequest(message), kind, message);
  assert.equal(serviceFromSlug("airport-dropoff"), "airport_dropoff");
  assert.equal(serviceFromSlug("nope"), null);
});

test("a WhatsApp request with only a message has no made-up summary", () => {
  const empty = { pickup: null, destination: null, travelDate: null, travelTime: null, asSoonAsPossible: false, passengers: null, bags: null, flightNumber: null, days: null, withDriver: null };
  assert.equal(requestSummary({ service: "car_hire", ...empty }), "");
  assert.equal(requestSummary({ service: "taxi", ...empty }), "");
});
