import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addRow,
  buildTemplate,
  checkChosenSeats,
  DRIVER,
  firstFreeSeats,
  movedReservedSeats,
  nextSeatChoice,
  parseSeatLayout,
  removeLastRow,
  seatCount,
  seatLabels,
  toggleCell,
} from "./seatLayout.ts";

test("the starting shapes give the expected seat counts", () => {
  assert.equal(seatCount(buildTemplate("minibus")), 15);
  assert.equal(seatCount(buildTemplate("coaster")), 29);
  assert.equal(seatCount(buildTemplate("coach-2-2")), 60);
  assert.equal(seatCount(buildTemplate("coach-2-3")), 60);
  assert.equal(seatCount(buildTemplate("coach-2-3", { rows: 13 })), 65);
  assert.equal(seatCount(buildTemplate("coach-2-2", { rows: 15, backRow: true })), 61);
});

test("seats are numbered front to back, left to right, and the driver sits on the right", () => {
  const minibus = buildTemplate("minibus");
  assert.deepEqual(minibus.rows[0], ["1", "2", null, DRIVER]);
  assert.deepEqual(minibus.rows[1], [null, "3", "4", "5"]);
  assert.deepEqual(seatLabels(minibus).slice(-4), ["12", "13", "14", "15"]);
});

test("tapping a seat makes a gap and the seats are renumbered", () => {
  const minibus = toggleCell(buildTemplate("minibus"), 0, 1);
  assert.equal(seatCount(minibus), 14);
  assert.deepEqual(minibus.rows[1], [null, "2", "3", "4"]);
  assert.deepEqual(toggleCell(minibus, 0, 3), minibus, "the driver can't be removed");
});

test("rows are added in front of a full back row", () => {
  const coach = buildTemplate("coach-2-2", { rows: 3, backRow: true });
  const bigger = addRow(coach);
  assert.equal(seatCount(bigger), seatCount(coach) + 4);
  assert.equal(bigger.rows[bigger.rows.length - 1].every((cell) => cell !== null), true);
  assert.equal(seatCount(removeLastRow(bigger)), seatCount(bigger) - 5);
});

test("a layout from the browser is checked and renumbered", () => {
  const parsed = parseSeatLayout({ rows: [["x", "y", null, "driver"], ["a", null, "b", "c"]] });
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.layout.rows, [["1", "2", null, DRIVER], ["3", null, "4", "5"]]);
  for (const [value, message] of [
    [{ rows: [] }, /no rows/],
    [{ rows: [["1", "2"], ["3"]] }, /same width/],
    [{ rows: [["driver", "driver"]] }, /one driver/],
    [{ rows: [[null, null]] }, /at least one seat/],
  ] as const) {
    const r = parseSeatLayout(value);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, message);
  }
});

test("a layout can't move a seat someone has already booked", () => {
  const before = buildTemplate("minibus");
  const removedFront = toggleCell(before, 0, 0);
  assert.deepEqual(movedReservedSeats(before, removedFront, ["14", "1"]), ["1", "14"]);
  const addedAtBack = addRow(before);
  assert.deepEqual(movedReservedSeats(before, addedAtBack, ["3"]), []);
});

test("chosen seats are checked against the bus and the seats already taken", () => {
  const minibus = buildTemplate("minibus");
  assert.deepEqual(checkChosenSeats(minibus, ["3", "4"], ["1"], 2), { ok: true, seats: ["3", "4"] });
  const cases: [unknown, number, RegExp][] = [
    [["3", "3"], 2, /twice/],
    [["3"], 2, /Choose 2 seats/],
    [["40"], 1, /isn't on this bus/],
    [["1"], 1, /just taken/],
  ];
  for (const [chosen, wanted, message] of cases) {
    const r = checkChosenSeats(minibus, chosen, ["1"], wanted);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, message);
  }
  assert.deepEqual(firstFreeSeats(minibus, ["1", "3"], 3), ["2", "4", "5"]);
});

test("tapping seats past the number of passengers swaps out the oldest choice", () => {
  assert.deepEqual(nextSeatChoice([], "5", 1), ["5"]);
  assert.deepEqual(nextSeatChoice(["5"], "6", 1), ["6"]);
  assert.deepEqual(nextSeatChoice(["5", "6"], "7", 2), ["6", "7"]);
  assert.deepEqual(nextSeatChoice(["5", "6"], "5", 2), ["6"]);
});
