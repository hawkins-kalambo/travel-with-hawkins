import assert from "node:assert/strict";
import test from "node:test";
import { isChosenDepartureBookable, isDepartureInPast, nextDepartureStatus, parseDepartureAction, parseDepartureTime, validateTravelDate } from "./departureSchedule.ts";

const NOW = new Date("2026-12-05T10:00:00Z");

test("parseDepartureTime accepts HH:MM only", () => {
  assert.equal(parseDepartureTime("07:30"), "07:30:00");
  assert.equal(parseDepartureTime("23:59"), "23:59:00");
  assert.equal(parseDepartureTime("24:00"), null);
  assert.equal(parseDepartureTime("7:30"), null);
  assert.equal(parseDepartureTime(""), null);
  assert.equal(parseDepartureTime(undefined), null);
});

test("validateTravelDate: today up to 180 days ahead, real dates only", () => {
  assert.equal(validateTravelDate("2026-12-05", NOW).ok, true);
  assert.equal(validateTravelDate("2026-12-04", NOW).ok, false);
  assert.equal(validateTravelDate("2027-06-03", NOW).ok, true);
  assert.equal(validateTravelDate("2027-06-04", NOW).ok, false);
  assert.equal(validateTravelDate("2027-02-30", NOW).ok, false);
  assert.equal(validateTravelDate("05/12/2026", NOW).ok, false);
});

test("stop and reopen sales", () => {
  assert.deepEqual(nextDepartureStatus("published", "stop", 5), { ok: true, status: "closed" });
  assert.deepEqual(nextDepartureStatus("closed", "reopen", 5), { ok: true, status: "published" });
  assert.equal(nextDepartureStatus("closed", "stop", 0).ok, false);
  assert.equal(nextDepartureStatus("published", "reopen", 0).ok, false);
});

test("a trip can only be cancelled once nobody holds a seat", () => {
  assert.equal(nextDepartureStatus("published", "cancel", 2).ok, false);
  assert.deepEqual(nextDepartureStatus("published", "cancel", 0), { ok: true, status: "cancelled" });
  assert.deepEqual(nextDepartureStatus("closed", "cancel", 0), { ok: true, status: "cancelled" });
  assert.equal(nextDepartureStatus("completed", "cancel", 0).ok, false);
});

test("parseDepartureAction", () => {
  assert.equal(parseDepartureAction("stop"), "stop");
  assert.equal(parseDepartureAction("delete"), null);
});

// Bus choice part 3.

const NOW3 = new Date("2026-12-10T08:00:00+02:00");

test("isDepartureInPast reads date + time in Malawi time", () => {
  assert.equal(isDepartureInPast("2026-12-10", "07:30:00", NOW3), true);
  assert.equal(isDepartureInPast("2026-12-10", "09:00:00", NOW3), false);
  assert.equal(isDepartureInPast("2026-12-11", "06:00:00", NOW3), false);
  assert.equal(isDepartureInPast("bad", "09:00:00", NOW3), true);
});

test("isChosenDepartureBookable: right route, date, published, future time", () => {
  const ok = { route_id: "r1", travel_date: "2026-12-12", departure_time: "07:30:00", status: "published" };
  const expected = { routeId: "r1", travelDate: "2026-12-12" };
  assert.equal(isChosenDepartureBookable(ok, expected, NOW3), true);
  assert.equal(isChosenDepartureBookable(null, expected, NOW3), false);
  assert.equal(isChosenDepartureBookable({ ...ok, route_id: "other" }, expected, NOW3), false, "another route");
  assert.equal(isChosenDepartureBookable({ ...ok, travel_date: "2026-12-13" }, expected, NOW3), false, "another date");
  assert.equal(isChosenDepartureBookable({ ...ok, status: "closed" }, expected, NOW3), false, "sales stopped");
  assert.equal(isChosenDepartureBookable({ ...ok, departure_time: null }, expected, NOW3), false, "untimed web slot");
  assert.equal(
    isChosenDepartureBookable({ ...ok, travel_date: "2026-12-10", departure_time: "07:00:00" }, { routeId: "r1", travelDate: "2026-12-10" }, NOW3),
    false,
    "already left"
  );
});
