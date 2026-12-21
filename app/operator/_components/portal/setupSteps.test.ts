import { test } from "node:test";
import assert from "node:assert/strict";
import { setupSteps } from "./setupSteps.ts";

const base = {
  companyApproved: true,
  serviceStatus: "approved",
  busesApproved: 0,
  busesWaiting: 0,
  busesWithSeatMap: 0,
  routesLive: 0,
  routesSubmitted: 0,
  routesToFix: 0,
  routesDraft: 0,
  fareChangesWaiting: 0,
  upcomingTrips: 0,
};
const steps = (c: Partial<typeof base>) => setupSteps({ checklist: { ...base, ...c }, upcoming: [] }, true);
const next = (c: Partial<typeof base>) => steps(c).find((s) => !s.done && !s.waiting && s.available !== false)?.key;

test("a new operator is led bus → seats → route → approval → timetable", () => {
  assert.deepEqual(steps({}).map((s) => s.key), ["company", "service", "bus", "seats", "route", "approved", "timetable"]);
  assert.equal(next({}), "bus");
  assert.equal(next({ busesWaiting: 1 }), "seats", "a bus waiting for approval doesn't block drawing its seats");
  assert.equal(next({ busesWaiting: 1, busesWithSeatMap: 1 }), "route");
  assert.equal(next({ busesApproved: 1, busesWithSeatMap: 1, routesSubmitted: 1 }), undefined, "only waiting on us");
  assert.equal(next({ busesApproved: 1, busesWithSeatMap: 1, routesLive: 1 }), "timetable");
  assert.equal(steps({ busesApproved: 1, busesWithSeatMap: 1, routesLive: 1, upcomingTrips: 4 }).every((s) => s.done), true);
});

test("each step to do has a how-to and a button that opens the right form", () => {
  const all = steps({ busesWaiting: 1 });
  const seats = all.find((s) => s.key === "seats")!;
  assert.equal(seats.intent, "seat-layout");
  assert.equal(seats.tab, "buses");
  assert.ok(seats.howTo && seats.howTo.length >= 3);
  assert.equal(all.find((s) => s.key === "route")!.intent, "new-route");
  assert.equal(steps({}).find((s) => s.key === "seats")!.available, false, "no bus yet");
});

test("a route sent back for changes becomes the next step", () => {
  const route = steps({ busesApproved: 1, busesWithSeatMap: 1, routesToFix: 1 }).find((s) => s.key === "route")!;
  assert.equal(route.text, "Fix your route");
  assert.equal(route.done, false);
  assert.equal(next({ busesApproved: 1, busesWithSeatMap: 1, routesToFix: 1 }), "route");
});

test("operators without a bus service only see company approval", () => {
  assert.deepEqual(setupSteps({ checklist: base, upcoming: [] }, false).map((s) => s.key), ["company"]);
});
