import assert from "node:assert/strict";
import test from "node:test";
import { isTown, legacyToFromTo, planTrip } from "./places.ts";
import { MALAWI_DISTRICTS, MALAWI_TOWNS } from "./tripSearchData.ts";

const UNIS = ["Mzuzu University (MZUNI)", "University of Malawi (UNIMA)"];

test("town -> university is a campus trip going to university", () => {
  assert.deepEqual(planTrip("Lilongwe", "Mzuzu University (MZUNI)", UNIS), {
    kind: "campus",
    direction: "to_university",
    homeDistrict: "Lilongwe",
    university: "Mzuzu University (MZUNI)",
  });
});

test("university -> town is a campus trip going home", () => {
  assert.deepEqual(planTrip("Mzuzu University (MZUNI)", "Blantyre", UNIS), {
    kind: "campus",
    direction: "from_university",
    homeDistrict: "Blantyre",
    university: "Mzuzu University (MZUNI)",
  });
});

test("town -> town is a general route", () => {
  assert.deepEqual(planTrip("Lilongwe", "Blantyre", UNIS), { kind: "general", origin: "Lilongwe", destination: "Blantyre" });
});

test("invalid combinations are explained", () => {
  assert.equal(planTrip("Lilongwe", "Lilongwe", UNIS).kind, "invalid");
  assert.equal(planTrip("", "Blantyre", UNIS).kind, "invalid");
  assert.equal(planTrip("Atlantis", "Blantyre", UNIS).kind, "invalid");
  assert.equal(planTrip(UNIS[0], UNIS[1], UNIS).kind, "invalid");
});

test("old ?departure=&university=&direction= links map onto From/To", () => {
  assert.deepEqual(legacyToFromTo("Lilongwe", UNIS[0], "to_university"), { from: "Lilongwe", to: UNIS[0] });
  assert.deepEqual(legacyToFromTo("Lilongwe", UNIS[0], "from_university"), { from: UNIS[0], to: "Lilongwe" });
});

test("the booking place list is every district plus Mzuzu City, sorted", () => {
  assert.equal(MALAWI_TOWNS.length, MALAWI_DISTRICTS.length + 1);
  assert.ok(MALAWI_TOWNS.includes("Mzuzu City"));
  assert.deepEqual([...MALAWI_TOWNS], [...MALAWI_TOWNS].sort((a, b) => a.localeCompare(b)));
  assert.equal(MALAWI_TOWNS[MALAWI_TOWNS.indexOf("Mzimba") + 1], "Mzuzu City");
});

test("Mzuzu City is a town, so it plans like any other", () => {
  assert.equal(isTown("Mzuzu City"), true);
  assert.deepEqual(planTrip("Mzuzu City", "Lilongwe", UNIS), { kind: "general", origin: "Mzuzu City", destination: "Lilongwe" });
  assert.deepEqual(planTrip("Mzuzu City", "Mzuzu University (MZUNI)", UNIS), {
    kind: "campus",
    direction: "to_university",
    homeDistrict: "Mzuzu City",
    university: "Mzuzu University (MZUNI)",
  });
});
