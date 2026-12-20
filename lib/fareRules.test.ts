import assert from "node:assert/strict";
import test from "node:test";
import { busFareForSeats } from "./fareRules.ts";

test("bus fare is charged per seat", () => {
  assert.equal(busFareForSeats(35000, 1), 35000);
  assert.equal(busFareForSeats(35000, 2), 70000);
  assert.equal(busFareForSeats("32000", 3), 96000);
});

test("a route without a usable fare has no fare", () => {
  assert.equal(busFareForSeats(0, 2), undefined);
  assert.equal(busFareForSeats(null, 2), undefined);
  assert.equal(busFareForSeats("abc", 2), undefined);
});

test("odd seat values count as one seat rather than zero or a fraction", () => {
  assert.equal(busFareForSeats(35000, 0), 35000);
  assert.equal(busFareForSeats(35000, undefined), 35000);
  assert.equal(busFareForSeats(35000, 1.5), 35000);
});
