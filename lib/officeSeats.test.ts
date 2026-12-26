import assert from "node:assert/strict";
import test from "node:test";
import { defaultOfficeSeats, holdProblem, isOfficeCode, newOfficeCode, officeSales, parseHold, toBoardingPassenger, toOfficeSeat } from "./officeSeats.ts";
import { checkBoarding, fareDue } from "./tickets.ts";

const TRIP = "d0000000-1111-4111-8111-111111111111";
const row = (o: Record<string, unknown>) => toOfficeSeat({ id: "1", seat_label: "4", kind: "sold", sale_code: "OF-AAAAAAAA", passenger_name: "Mary Banda", to_pay: 0, ...o });

test("a sale code is short, readable and recognised", () => {
  const code = newOfficeCode((n) => Uint8Array.from({ length: n }, (_, i) => i * 31));
  assert.ok(isOfficeCode(code), code);
  assert.ok(!isOfficeCode("TWH-12345"));
  assert.ok(!/[01OI]/.test(code.slice(3)));
});

test("a person needs a name; a kept seat does not and carries no details", () => {
  assert.deepEqual(parseHold({ departureId: TRIP, kind: "sold", seats: ["4"] }), { ok: false, error: "Write the passenger's name" });
  const kept = parseHold({ departureId: TRIP, kind: "kept", seats: ["4", "4", "5"], name: "X", toPay: 500 });
  assert.ok(kept.ok && kept.hold.count === 2 && kept.hold.name === null && kept.hold.toPay === 0);
});

test("wrong trips, seats, phones and prices are refused", () => {
  const base = { departureId: TRIP, kind: "sold", seats: ["4"], name: "Mary" };
  assert.ok(parseHold(base).ok);
  for (const wrong of [{ departureId: "x" }, { kind: "free" }, { seats: [], count: 0 }, { seats: [], count: 1.5 }, { phone: "call me" }, { toPay: -1 }, { toPay: 99_000_000 }]) {
    assert.equal(parseHold({ ...base, ...wrong }).ok, false, JSON.stringify(wrong));
  }
  assert.equal(parseHold(null).ok, false);
});

test("seats bought together are one passenger, and kept seats are nobody", () => {
  const sales = officeSales([row({ id: "1", seat_label: "10", to_pay: 5000 }), row({ id: "2", seat_label: "9", to_pay: 5000 }), row({ id: "3", kind: "kept", sale_code: null }), row({ id: "4", sale_code: "OF-BBBBBBBB" })]);
  assert.equal(sales.length, 2);
  assert.deepEqual([sales[0].seats, sales[0].seatNumbers, sales[0].toPay, sales[0].ids], [2, ["9", "10"], 10000, ["1", "2"]]);
});

test("the conductor may board them, and collects only what is still owed", () => {
  const owes = toBoardingPassenger(officeSales([row({ id: "1", to_pay: 5000 }), row({ id: "2", seat_label: "5", to_pay: 5000 })])[0], new Map());
  assert.ok(checkBoarding(owes).ok);
  assert.equal(fareDue(owes), 10000);
  assert.equal(fareDue(toBoardingPassenger(officeSales([row({})])[0], new Map())), 0);
  assert.equal(fareDue(toBoardingPassenger(officeSales([row({ to_pay: 5000, cash_taken_at: "2026-12-26T08:00:00Z" })])[0], new Map())), 0);
});

test("the office is told which seat was just taken", () => {
  assert.match(holdProblem("seat_taken", ["7"]), /^Seat 7 was just taken/);
  assert.match(holdProblem("seat_taken", ["7", "8"]), /^Seats 7, 8 were/);
  assert.match(holdProblem(null, null), /Try again/);
});

test("always-kept seats that are no longer in the bus are dropped", () => {
  assert.deepEqual(defaultOfficeSeats(["1", "2", "2", "90"], ["1", "2", "3"]), ["1", "2"]);
  assert.deepEqual(defaultOfficeSeats(null, ["1"]), []);
});
