import assert from "node:assert/strict";
import { test } from "node:test";
import { exactPlace, searchPlaces } from "./placeSearch.ts";

const UNIS = ["Mzuzu University (MZUNI)", "University of Malawi (UNIMA)"];
const values = (query: string, exclude?: string) => searchPlaces(query, UNIS, exclude).map((place) => place.value);

test("nothing typed lists the main towns first, then the rest, then universities", () => {
  const all = values("");
  assert.deepEqual(all.slice(0, 3), ["Lilongwe", "Blantyre", "Mzuzu City"]);
  assert.equal(all.at(-1), "University of Malawi (UNIMA)");
  assert.equal(new Set(all).size, all.length);
});

test("part of a name or a university's short name finds it", () => {
  assert.equal(values("de")[0], "Dedza");
  assert.deepEqual(values("nk").slice(0, 2), ["Nkhata Bay", "Nkhotakota"]);
  assert.deepEqual(values("mzuz").slice(0, 2), ["Mzuzu City", "Mzuzu University (MZUNI)"]);
  assert.equal(values("unima")[0], "University of Malawi (UNIMA)");
  assert.ok(values("bay").includes("Nkhata Bay"));
});

test("close spellings are offered when nothing matches", () => {
  assert.equal(values("Deza")[0], "Dedza");
  assert.equal(values("Blantire")[0], "Blantyre");
  assert.equal(values("Kalonga")[0], "Karonga");
  assert.deepEqual(values("Johannesburg"), []);
});

test("trading centres are found, with their district", () => {
  assert.equal(values("jen")[0], "Jenda");
  assert.equal(searchPlaces("jenda", UNIS)[0].detail, "Mzimba");
  assert.equal(values("mpon")[0], "Mponela");
  assert.equal(values("salima")[0], "Salima");
  assert.equal(searchPlaces("Dedza", UNIS)[0].detail, undefined);
});

test("other names and spellings find the place", () => {
  assert.equal(values("Ponela")[0], "Mponela");
  assert.equal(values("Kotakota")[0], "Nkhotakota");
  assert.equal(values("Biriwiri")[0], "Tsangano Turn-off");
  assert.equal(exactPlace("songwe", UNIS), "Songwe Border");
});

test("the other end of the trip is left out", () => {
  assert.ok(!values("", "Lilongwe").includes("Lilongwe"));
});

test("a place typed in full resolves without picking from the list", () => {
  assert.equal(exactPlace("mzuzu", UNIS), "Mzuzu City");
  assert.equal(exactPlace("MZUNI", UNIS), "Mzuzu University (MZUNI)");
  assert.equal(exactPlace(" lilongwe ", UNIS), "Lilongwe");
  assert.equal(exactPlace("Lil", UNIS), null);
});
