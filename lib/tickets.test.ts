import { test } from "node:test";
import assert from "node:assert/strict";
import { applyPending, checkBoarding, fareDue, findPassenger, parseBoardingActions, readTicketInput, type BoardingPassenger } from "./tickets.ts";

const p = (extra: Partial<BoardingPassenger> = {}): BoardingPassenger => ({
  bookingId: "BK-MXVXIUFI-Z3K6",
  ticketCode: "aB3_x-9QpL2z",
  name: "Grace Banda",
  seats: 2,
  seatNumbers: ["3", "4"],
  boardingStop: "Uliwa, 05:40",
  status: "Confirmed",
  bookingFeeStatus: "paid",
  paymentMode: "standard",
  fareStatus: "unpaid",
  fare: 30000,
  boardedAt: null,
  ...extra,
});

test("the scanner reads the ticket link, a bare code or a typed booking ID", () => {
  assert.deepEqual(readTicketInput("https://www.travelwithhawkins.com/t/aB3_x-9QpL2z"), { kind: "code", code: "aB3_x-9QpL2z" });
  assert.deepEqual(readTicketInput("aB3_x-9QpL2z"), { kind: "code", code: "aB3_x-9QpL2z" });
  assert.deepEqual(readTicketInput(" bk-mxvxiufi-z3k6 "), { kind: "bookingId", bookingId: "BK-MXVXIUFI-Z3K6" });
  assert.equal(readTicketInput("https://example.com/whatever"), null);
  assert.equal(readTicketInput(""), null);
});

test("a confirmed passenger boards; cancelled or unpaid bookings don't", () => {
  assert.deepEqual(checkBoarding(p()), { ok: true, alreadyBoarded: false, fareDue: 60000 });
  assert.equal(checkBoarding(p({ status: "Cancelled" })).ok, false);
  const unpaid = checkBoarding(p({ bookingFeeStatus: "unpaid" }));
  assert.equal(unpaid.ok, false);
  assert.match(!unpaid.ok ? unpaid.reason : "", /booking fee isn't paid/);
  assert.equal(checkBoarding(p({ boardedAt: "2026-12-21T05:00:00Z" })).ok && checkBoarding(p({ boardedAt: "x" })).ok, true);
});

test("the fare to collect is per seat, nothing once paid, and the whole price for full-upfront bookings", () => {
  assert.equal(fareDue(p()), 60000);
  assert.equal(fareDue(p({ fareStatus: "paid" })), 0);
  assert.equal(fareDue(p({ fareStatus: "cash_collected" })), 0);
  assert.equal(fareDue(p({ paymentMode: "full_upfront", fare: 90000 })), 90000);
});

test("taps not yet sent show on the conductor's list straight away", () => {
  const list = [p(), p({ bookingId: "BK-OTHER-0001", ticketCode: "zzzzzzzzzzzz" })];
  const after = applyPending(list, [
    { id: "a1234567", type: "board", bookingId: "BK-MXVXIUFI-Z3K6", departureId: "d1", at: "2026-12-21T05:01:00Z" },
    { id: "a1234568", type: "cash", bookingId: "BK-MXVXIUFI-Z3K6", departureId: "d1", at: "2026-12-21T05:02:00Z" },
  ]);
  assert.equal(after[0].boardedAt, "2026-12-21T05:01:00Z");
  assert.equal(after[0].fareStatus, "cash_collected");
  assert.equal(after[1].boardedAt, null);
  assert.equal(findPassenger(after, readTicketInput("zzzzzzzzzzzz"))?.bookingId, "BK-OTHER-0001");
});

test("boarding batches are checked before anything is recorded", () => {
  const ok = parseBoardingActions([{ id: "abcd1234", type: "board", bookingId: "BK-1", departureId: "d1", at: "2026-12-21T05:00:00Z" }]);
  assert.equal(ok?.length, 1);
  assert.equal(parseBoardingActions([{ id: "x", type: "board", bookingId: "BK-1", departureId: "d1", at: "2026-12-21T05:00:00Z" }]), null, "bad id");
  assert.equal(parseBoardingActions([{ id: "abcd1234", type: "delete", bookingId: "BK-1", departureId: "d1", at: "2026-12-21" }]), null);
  assert.equal(parseBoardingActions([]), null);
});
