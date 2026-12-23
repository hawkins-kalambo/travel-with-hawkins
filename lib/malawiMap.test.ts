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

test("the road runs through the towns in between, both ways", () => {
  assert.deepEqual(roadPoints("Karonga", "Mzuzu"), ["Karonga", "Chiweta", "Rumphi", "Mzuzu"]);
  assert.deepEqual(roadPoints("Mzuzu", "Karonga"), ["Mzuzu", "Rumphi", "Chiweta", "Karonga"]);
  const south = roadPoints("Lilongwe", "Blantyre");
  assert.ok(south.includes("Dedza") && south.includes("Ntcheu"));
  assert.deepEqual(roadPoints("Zomba", "Blantyre"), ["Zomba", "Blantyre"]);
  assert.equal(roadPoints("Zomba", "Kasungu")[0], "Zomba");
});

test("every pair of towns has a road that starts and ends at them", () => {
  for (const a of MAP_TOWNS) for (const b of MAP_TOWNS) {
    if (a === b) continue;
    const points = roadPoints(a, b);
    assert.equal(points[0], a);
    assert.equal(points.at(-1), b);
    assert.match(roadPath(a, b), /^M[\d. ]+C/);
  }
});
