import assert from "node:assert/strict";
import test from "node:test";
import { routeEnds, routeLabel } from "./routeNames.ts";

test("a town to town route", () => {
  assert.equal(routeLabel({ origin_district: "Karonga", destination_district: "Mzuzu City" }), "Karonga → Mzuzu City");
});

test("a student route ends at the university, in either direction", () => {
  const university = { name: "Mzuzu University (MZUNI)" };
  assert.deepEqual(routeEnds({ origin_district: "Lilongwe", destination_district: null, direction: "to_university", university }), { from: "Lilongwe", to: university.name });
  assert.deepEqual(routeEnds({ origin_district: "Lilongwe", destination_district: null, direction: "from_university", university: [university] }), { from: university.name, to: "Lilongwe" });
});

test("a missing name never shows as null", () => {
  assert.doesNotMatch(routeLabel({ origin_district: "Lilongwe", destination_district: null }), /null|undefined/);
});
