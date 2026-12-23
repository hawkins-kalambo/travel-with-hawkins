import assert from "node:assert/strict";
import { test } from "node:test";
import { roadInfo } from "./roadInfo.ts";

const active = { status: "active" };
const rows = [
  { id: "1", status: "active", direction: "general", route_type: "general", origin_district: "Mzuzu City", destination_district: "Karonga", fare: 40000, arrival_minutes: 270, operator: { display_name: "Chigwanya Shutter", ...active } },
  { id: "2", status: "active", direction: "from_university", origin_district: "Lilongwe", fare: 70000, university: { name: "Mzuzu University (MZUNI)", short_code: "MZUNI", ...active }, operator: { display_name: "Travel With Hawkins", ...active } },
];

test("a posted road shows who runs it, how long and the price", () => {
  const info = roadInfo(rows, "Mzuzu", "Karonga");
  assert.equal(info.kind, "bus");
  assert.equal(info.text, "Chigwanya Shutter, about 4 h 30 min");
  assert.equal(info.fare, 40000);
});

test("a road with only campus trips searches from the campus", () => {
  const info = roadInfo(rows, "Mzuzu", "Lilongwe");
  assert.deepEqual(info, { kind: "campus", text: "Campus trips with Mzuzu University", fare: 70000, from: "Mzuzu University (MZUNI)", to: "Lilongwe" });
});

test("directions are separate, and an empty road says so", () => {
  assert.equal(roadInfo(rows, "Karonga", "Mzuzu").kind, "none");
  assert.equal(roadInfo(rows, "Lilongwe", "Mzuzu").kind, "none");
  assert.deepEqual(roadInfo([], "Zomba", "Blantyre"), { kind: "none", text: "No bus company has posted this road yet.", fare: null, from: "Zomba", to: "Blantyre" });
});
