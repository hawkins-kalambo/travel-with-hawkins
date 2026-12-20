import assert from "node:assert/strict";
import test from "node:test";
import { isCityTaxi } from "./serviceKinds.ts";

test("isCityTaxi keeps city trips and old rows without a trip kind", () => {
  assert.equal(isCityTaxi({ tripKind: "city" }), true);
  assert.equal(isCityTaxi({}), true);
  assert.equal(isCityTaxi({ tripKind: null }), true);
});

test("isCityTaxi leaves airport and tourist trips to the Visit Malawi flow", () => {
  assert.equal(isCityTaxi({ tripKind: "airport_pickup" }), false);
  assert.equal(isCityTaxi({ tripKind: "airport_dropoff" }), false);
  assert.equal(isCityTaxi({ tripKind: "destination_trip" }), false);
});
