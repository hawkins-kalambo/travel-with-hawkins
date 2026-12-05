import assert from "node:assert/strict";
import test from "node:test";
import { nextDepartureStatus, parseDepartureAction, parseDepartureTime, validateTravelDate } from "./departureSchedule.ts";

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
