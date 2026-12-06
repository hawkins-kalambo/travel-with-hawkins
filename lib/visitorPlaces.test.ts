import assert from "node:assert/strict";
import test from "node:test";
import { AIRPORTS, TOWNS, commissionSplit, placeByCode, validateTransfer } from "./visitorPlaces.ts";

test("catalogue has both international airports and Mzuzu as a town", () => {
  assert.deepEqual(AIRPORTS.map((airport) => airport.code), ["LLW", "BLZ"]);
  assert.ok(TOWNS.some((town) => town.label === "Mzuzu" && town.region === "North"));
  assert.equal(placeByCode("cape-maclear")?.label, "Cape Maclear (Lake Malawi)");
  assert.equal(placeByCode("nope"), undefined);
});

test("validateTransfer uses the standard name for catalogue places and keeps free text for hotels", () => {
  const result = validateTransfer({
    tripKind: "airport_pickup", originCode: "LLW", originLabel: "ignored", destinationLabel: "  Sunbird Capital Hotel ",
    fare: 60000, maxPassengers: "6", maxBags: 8, travelMinutes: 40, description: "Meet & greet with name sign",
  });
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.value.origin_label, "Kamuzu International Airport (LLW)");
  assert.equal(result.value.origin_place_code, "LLW");
  assert.equal(result.value.destination_label, "Sunbird Capital Hotel");
  assert.equal(result.value.destination_place_code, null);
  assert.equal(result.value.max_passengers, 6);
});

test("validateTransfer enforces airport ends, passengers and sensible numbers", () => {
  assert.equal(validateTransfer({ tripKind: "airport_pickup", originLabel: "Lilongwe", destinationLabel: "Hotel", fare: 1, maxPassengers: 4 }).ok, false);
  assert.equal(validateTransfer({ tripKind: "airport_dropoff", originCode: "town-lilongwe", destinationCode: "BLZ", fare: 50000, maxPassengers: 4 }).ok, true);
  assert.equal(validateTransfer({ tripKind: "destination_trip", originCode: "town-lilongwe", destinationCode: "cape-maclear", fare: 250000 }).ok, false, "passengers required");
  assert.equal(validateTransfer({ tripKind: "destination_trip", originCode: "town-lilongwe", destinationCode: "town-lilongwe", fare: 5, maxPassengers: 4 }).ok, false);
  assert.equal(validateTransfer({ tripKind: "destination_trip", originCode: "town-lilongwe", destinationCode: "cape-maclear", fare: 0, maxPassengers: 4 }).ok, false);
  assert.equal(validateTransfer({ tripKind: "destination_trip", originCode: "town-lilongwe", destinationCode: "cape-maclear", fare: 9, maxPassengers: 0 }).ok, false);
  assert.equal(validateTransfer({ tripKind: "spaceship", originLabel: "A", destinationLabel: "B", fare: 9 }).ok, false);
  assert.equal(validateTransfer({ originLabel: "Mzuzu CBD", destinationLabel: "Mzuzu Airport", fare: 9000 }).ok, true, "old-style city taxi still works");
});

test("commissionSplit takes a whole-kwacha percentage, capped at 50%", () => {
  assert.deepEqual(commissionSplit(60000, 10), { commission: 6000, partner: 54000 });
  assert.deepEqual(commissionSplit(55555, 12.5), { commission: 6944, partner: 48611 });
  assert.deepEqual(commissionSplit(1000, 80), { commission: 500, partner: 500 });
});
