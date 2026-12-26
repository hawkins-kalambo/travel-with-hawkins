import assert from "node:assert/strict";
import test from "node:test";
import { addMinutesToTime, expandWeeklyDates, formatDuration, operatorCanEditRoute, parseOperatorRoute } from "./routeStops.ts";

const good = {
  origin: " Karonga ",
  destination: "Mzuzu City",
  fare: 45000,
  arrivalMinutes: 210,
  stops: [{ label: "Karonga bus depot" }, { label: "Uliwa", minutesAfterStart: 40 }, { label: "Chiweta", minutesAfterStart: "90" }],
};

test("a complete route is accepted and cleaned", () => {
  const r = parseOperatorRoute(good);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.route.origin, "Karonga");
  assert.deepEqual(r.route.stops.map((s) => s.minutesAfterStart), [0, 40, 90]);
  assert.equal(r.route.arrivalMinutes, 210);
});

test("a route can start and end at trading centres", () => {
  const r = parseOperatorRoute({ ...good, origin: "jenda", destination: "Ponela" });
  assert.equal(r.ok && r.route.origin, "Jenda");
  assert.equal(r.ok && r.route.destination, "Mponela");
});

test("the first stop always starts at minute 0", () => {
  const r = parseOperatorRoute({ ...good, stops: [{ label: "Depot", minutesAfterStart: 30 }] });
  assert.equal(r.ok && r.route.stops[0].minutesAfterStart, 0);
});

test("route problems are explained in plain words", () => {
  const cases: [Record<string, unknown>, RegExp][] = [
    [{ ...good, origin: "" }, /starts from/],
    [{ ...good, origin: "Karonga Boma" }, /starts from/],
    [{ ...good, destination: "Likoma" }, /goes to/],
    [{ ...good, destination: "karonga" }, /different town/],
    [{ ...good, fare: 0 }, /fare per seat/],
    [{ ...good, stops: [] }, /at least the stop/],
    [{ ...good, stops: [{ label: "A1" }, { label: "B2", minutesAfterStart: 0 }] }, /later than/],
    [{ ...good, stops: [{ label: "Depot" }, { label: "depot", minutesAfterStart: 10 }] }, /listed twice/],
    [{ ...good, stops: [{ label: "Depot" }, { label: "Uliwa" }] }, /how long after the start/],
    [{ ...good, arrivalMinutes: 90 }, /arrives in Mzuzu City/],
  ];
  for (const [body, message] of cases) {
    const r = parseOperatorRoute(body);
    assert.equal(r.ok, false, JSON.stringify(body));
    if (!r.ok) assert.match(r.error, message);
  }
});

test("stop times are worked out from the trip's departure time", () => {
  assert.equal(addMinutesToTime("05:00", 40), "05:40");
  assert.equal(addMinutesToTime("05:00:00", 90), "06:30");
  assert.equal(addMinutesToTime("23:30", 60), "00:30");
  assert.equal(addMinutesToTime("bad", 10), "");
});

test("durations read naturally", () => {
  assert.equal(formatDuration(0), "start");
  assert.equal(formatDuration(40), "40 min");
  assert.equal(formatDuration(90), "1 h 30 min");
  assert.equal(formatDuration(120), "2 h");
});

test("a weekly timetable expands to its dates, Monday = 0", () => {
  // Mon 21 Dec 2026, Mon/Wed/Fri, 2 weeks.
  const dates = expandWeeklyDates("2026-12-21", [0, 2, 4], 2, "2026-12-20");
  assert.deepEqual(dates, ["2026-12-21", "2026-12-23", "2026-12-25", "2026-12-28", "2026-12-30", "2027-01-01"]);
  // Starting mid-week counts from the start date.
  assert.deepEqual(expandWeeklyDates("2026-12-23", [0], 1, "2026-12-20"), ["2026-12-28"]);
  // Past dates are dropped; nothing chosen gives nothing.
  assert.deepEqual(expandWeeklyDates("2026-12-14", [0], 2, "2026-12-20"), ["2026-12-21"]);
  assert.deepEqual(expandWeeklyDates("2026-12-21", [], 4, "2026-12-20"), []);
});

test("8 weeks of Mon, Wed and Fri is 24 trips", () => {
  assert.equal(expandWeeklyDates("2026-12-21", [0, 2, 4], 8, "2026-12-20").length, 24);
});

test("approved routes are locked; drafts and sent-back routes can be edited", () => {
  assert.equal(operatorCanEditRoute("draft"), true);
  assert.equal(operatorCanEditRoute("changes_requested"), true);
  assert.equal(operatorCanEditRoute("submitted"), true);
  assert.equal(operatorCanEditRoute("approved", true), false);
  // Approved but not on sale (e.g. set up by Travel with Hawkins before): editable, goes back to review.
  assert.equal(operatorCanEditRoute("approved", false), true);
});

test("towns are matched to the list travellers search", () => {
  const r = parseOperatorRoute({ ...good, origin: "mzuzu", destination: "  LILONGWE " });
  assert.equal(r.ok && `${r.route.origin} → ${r.route.destination}`, "Mzuzu City → Lilongwe");
});
