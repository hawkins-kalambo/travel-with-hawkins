import assert from "node:assert/strict";
import test from "node:test";
import { boardingChoices, routePoints, segmentBetween, segmentForStops, type SegmentStop } from "./routeSegments.ts";

const route = { origin: "Mzuzu City", destination: "Lilongwe", fare: 45000, arrivalMinutes: 330 };
const stop = (id: string, place: string | null, minutes: number, fare: number | null, label = place ?? id): SegmentStop => ({ id, label, place, minutesAfterStart: minutes, fareFromStart: fare });
const stops = [
  stop("s1", "Mzuzu City", 0, null, "Mzuzu depot"),
  stop("s2", null, 15, null, "Luwinga"),
  stop("s3", "Jenda", 130, 15000),
  stop("s4", "Kasungu", 200, 25000),
  stop("s5", "Mponela", 270, 36000),
];
const points = routePoints(route, stops);

test("the price between two stops is the difference from the start", () => {
  assert.equal(segmentBetween(points, "Jenda", "Kasungu")?.fare, 10000);
  assert.equal(segmentBetween(points, "Mzuzu City", "Jenda")?.fare, 15000);
  assert.equal(segmentBetween(points, "Kasungu", "Lilongwe")?.fare, 20000);
  const whole = segmentBetween(points, "Mzuzu City", "Lilongwe");
  assert.equal(whole?.fare, 45000);
  assert.equal(whole?.whole, true);
  assert.equal(segmentBetween(points, "Jenda", "Lilongwe")?.whole, false);
});

test("a bus is only found the way it is going, and only at its own stops", () => {
  assert.equal(segmentBetween(points, "Kasungu", "Jenda"), null);
  assert.equal(segmentBetween(points, "Jenda", "Jenda"), null);
  assert.equal(segmentBetween(points, "Jenda", "Madisi"), null);
  assert.equal(segmentBetween(points, "Karonga", "Lilongwe"), null);
});

test("a stop without a price only picks people up, at the price before it", () => {
  const luwinga = segmentForStops(route, stops, "s2", "s4");
  assert.equal(luwinga?.fare, 25000);
  assert.equal(luwinga?.boarding?.label, "Luwinga");
  assert.equal(segmentForStops(route, stops, "s1", "s2"), null);
});

test("a booking's stops give its price; missing stops mean the start and the end", () => {
  assert.equal(segmentForStops(route, stops, "s3", "s4")?.fare, 10000);
  assert.equal(segmentForStops(route, stops, "s3", null)?.fare, 30000);
  assert.equal(segmentForStops(route, stops, null, "s3")?.fare, 15000);
  assert.equal(segmentForStops(route, stops, null, null)?.fare, 45000);
  assert.equal(segmentForStops(route, stops, "s4", "s3"), null);
  assert.equal(segmentForStops(route, stops, "other-route", null), null);
  assert.equal(segmentForStops(route, stops, null, "other-route"), null);
});

test("a route with no prices works as before: full fare from any stop", () => {
  const old = [stop("a", null, 0, null, "Karonga depot"), stop("b", null, 40, null, "Uliwa")];
  assert.equal(segmentForStops(route, old, "b", null)?.fare, 45000);
  assert.equal(segmentForStops(route, [], null, null)?.fare, 45000);
  assert.deepEqual(boardingChoices(routePoints(route, old), old, routePoints(route, old)[0]).map((s) => s.id), ["a", "b"]);
});

test("a stop priced at or above the whole fare is never sold", () => {
  const cheaper = routePoints({ ...route, fare: 30000 }, stops);
  assert.deepEqual(cheaper.map((point) => point.place), ["Mzuzu City", "Jenda", "Kasungu", "Lilongwe"]);
});

test("people wait at the stop or a pick-up spot before the next priced stop", () => {
  assert.deepEqual(boardingChoices(points, stops, points[0]).map((s) => s.id), ["s1", "s2"]);
  assert.deepEqual(boardingChoices(points, stops, points[1]).map((s) => s.id), ["s3"]);
});
