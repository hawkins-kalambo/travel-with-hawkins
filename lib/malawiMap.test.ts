import assert from "node:assert/strict";
import { test } from "node:test";
import { MAP_TOWNS, bookingTown, mapTown, roadPath, roadPoints } from "./malawiMap.ts";
import { MALAWI_TOWNS } from "./tripSearchData.ts";

test("every town on the map can be booked", () => {
  for (const town of MAP_TOWNS) assert.ok(MALAWI_TOWNS.includes(bookingTown(town)), town);
});

test("place names find their town on the map", () => {
  assert.equal(mapTown("Mzuzu City"), "Mzuzu");
  assert.equal(mapTown(" karonga "), "Karonga");
  assert.equal(mapTown("Mchinji"), null);
});

test("the road runs through the places in between, both ways", () => {
  const north = roadPoints("Karonga", "Mzuzu");
  assert.ok(north.includes("Chiweta") && north.includes("Ekwendeni"));
  assert.deepEqual(roadPoints("Mzuzu", "Karonga"), [...north].reverse());
  const south = roadPoints("Lilongwe", "Blantyre");
  assert.ok(south.includes("Dedza") && south.includes("Ntcheu"));
  assert.ok(roadPoints("Mzuzu", "Salima").includes("Nkhotakota"));
  assert.ok(roadPoints("Zomba", "Blantyre").includes("Thondwe"));
});

test("every pair of towns has a road that starts and ends at them", () => {
  for (const a of MAP_TOWNS) for (const b of MAP_TOWNS) {
    if (a === b) continue;
    const points = roadPoints(a, b);
    assert.equal(points[0], bookingTown(a));
    assert.equal(points.at(-1), bookingTown(b));
    assert.match(roadPath(a, b), /^M[\d. ]+C/);
  }
});
