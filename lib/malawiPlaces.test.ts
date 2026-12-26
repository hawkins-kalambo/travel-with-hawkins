import assert from "node:assert/strict";
import test from "node:test";
import { findPlace, MALAWI_PLACES, MALAWI_ROADS, placesAlong } from "./malawiPlaces.ts";
import { MALAWI_TOWNS } from "./tripSearchData.ts";

test("every town we already book is in the list, and no name is there twice", () => {
  for (const town of MALAWI_TOWNS) assert.ok(findPlace(town), `${town} is missing`);
  assert.equal(new Set(MALAWI_PLACES.map((place) => place.name)).size, MALAWI_PLACES.length);
});

test("roads only name places in the list, and every place but Likoma is on a road", () => {
  const onRoad = new Set(MALAWI_ROADS.flatMap((road) => road.places));
  for (const name of onRoad) assert.ok(findPlace(name), `${name} is not in the list`);
  assert.deepEqual(MALAWI_PLACES.map((place) => place.name).filter((name) => !onRoad.has(name)), ["Likoma"]);
});

test("every place is inside Malawi", () => {
  for (const { name, at } of MALAWI_PLACES) assert.ok(at[0] < -9.3 && at[0] > -17.2 && at[1] > 32.6 && at[1] < 36, name);
});

test("the M1 passes the trading centres between Lilongwe and Blantyre", () => {
  const road = placesAlong("Lilongwe", "Blantyre");
  assert.equal(road[0], "Lilongwe");
  assert.equal(road.at(-1), "Blantyre");
  for (const stop of ["Nathenje", "Dedza", "Lizulu", "Ntcheu", "Kampepuza", "Chingeni", "Zalewa", "Lunzu"]) assert.ok(road.includes(stop), stop);
});

test("the lakeshore road is used where it is the way to go", () => {
  const road = placesAlong("Mzuzu City", "Salima");
  for (const stop of ["Nkhata Bay", "Chintheche", "Dwangwa", "Nkhotakota", "Benga"]) assert.ok(road.includes(stop), stop);
  assert.ok(!road.includes("Kasungu"));
  assert.ok(placesAlong("Mzuzu City", "Mangochi").includes("Nkhotakota"));
});

test("both ways round give the same road", () => {
  assert.deepEqual(placesAlong("Karonga", "Nsanje"), placesAlong("Nsanje", "Karonga").reverse());
});

test("a long journey stays on the main road", () => {
  const m1 = MALAWI_ROADS.find((road) => road.id === "m1")!.places;
  assert.deepEqual(placesAlong("Songwe Border", "Marka"), [...m1]);
  const zomba = placesAlong("Lilongwe", "Zomba");
  assert.ok(zomba.includes("Ntcheu") && zomba.includes("Balaka") && zomba.includes("Liwonde"));
});

test("stops are in the order the map shows", () => {
  const inOrder = (from: string, to: string, stops: string[]) => assert.deepEqual(placesAlong(from, to).filter((place) => stops.includes(place)), stops);
  inOrder("Karonga", "Mzuzu City", ["Ngara", "Nyungwe", "Uliwa", "Chitimba", "Chiweta", "Phwezi"]);
  inOrder("Lilongwe", "Blantyre", ["Kampepuza", "Nsipe", "Salima Turn-off", "Chingeni", "Manjawira", "Senzani", "Phalula", "Zalewa"]);
  inOrder("Salima", "Golomoti", ["Chipoka", "Mtakataka", "Mua"]);
  inOrder("Zomba", "Liwonde", ["Songani", "Domasi", "Malosa", "Machinga"]);
});

test("the island and unknown places have no road", () => {
  assert.deepEqual(placesAlong("Likoma", "Mzuzu City"), []);
  assert.deepEqual(placesAlong("Atlantis", "Mzuzu City"), []);
  assert.deepEqual(placesAlong("Mzuzu City", "Mzuzu City"), []);
});
