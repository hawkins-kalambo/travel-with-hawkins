import assert from "node:assert/strict";
import { test } from "node:test";
import { nextSky, sceneFor, skyAt, universityTown } from "./journeyScene.ts";
import { MALAWI_PUBLIC_UNIVERSITIES, MALAWI_TOWNS } from "./tripSearchData.ts";

test("the sky follows Malawi time", () => {
  assert.equal(skyAt(new Date("2026-12-23T03:00:00Z")), "morning"); // 05:00
  assert.equal(skyAt(new Date("2026-12-23T10:00:00Z")), "day"); // 12:00
  assert.equal(skyAt(new Date("2026-12-23T15:30:00Z")), "sunset"); // 17:30
  assert.equal(skyAt(new Date("2026-12-23T17:00:00Z")), "night"); // 19:00
  assert.equal(skyAt(new Date("2026-12-23T22:30:00Z")), "night"); // 00:30
});

test("tapping the sun goes round the four skies", () => {
  assert.equal(nextSky("morning"), "day");
  assert.equal(nextSky("night"), "morning");
  assert.equal(nextSky(undefined), "morning");
});

test("the backdrop and road sign follow the destination", () => {
  assert.deepEqual(sceneFor("Zomba"), { backdrop: "plateau", sign: "Zomba" });
  assert.deepEqual(sceneFor("Mzuzu City"), { backdrop: "pines", sign: "Mzuzu" });
  assert.deepEqual(sceneFor("Mzuzu University (MZUNI)"), { backdrop: "pines", sign: "MZUNI" });
  assert.deepEqual(sceneFor("Salima"), { backdrop: "lake", sign: "Salima" });
  assert.deepEqual(sceneFor(""), { backdrop: "lake", sign: "Karonga" });
});

test("every university has a town we can book", () => {
  for (const name of MALAWI_PUBLIC_UNIVERSITIES) assert.ok(MALAWI_TOWNS.includes(universityTown(name) ?? ""), name);
  assert.equal(universityTown("Lilongwe"), null);
});
