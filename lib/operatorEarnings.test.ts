import assert from "node:assert/strict";
import test, { mock } from "node:test";

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: {} } });
const { buildEarnings, entryFor, fareTotal, weekStartOf } = await import("./operatorEarnings.ts");

const b = (over: Record<string, unknown>) => ({
  booking_id: "TWH-1", operator_id: "op-1", service_type: "intercity", departure_id: "d1", fare: 45000, seats: 2, payment_mode: null,
  fare_status: "unpaid", fare_paid_at: null, fare_cash_collected_at: null, platform_commission_amount: null, platform_commission_percent: null,
  status: "Confirmed", travel_date: "2026-12-22", ...over,
});

test("bus fares paid online are owed to the operator in full; no commission on bus tickets", () => {
  const e = entryFor(b({ fare_status: "paid", fare_paid_at: "2026-12-21T08:00:00Z" }), 10);
  assert.deepEqual(e && { kind: e.kind, total: e.total, commission: e.commission, balance: e.balance }, { kind: "online", total: 90000, commission: 0, balance: 90000 });
});

test("car hire paid online: operator gets the fare less commission; cash car hire: operator owes the commission", () => {
  const online = entryFor(b({ service_type: "car_hire", fare: 200000, seats: 1, payment_mode: "full_upfront", fare_status: "paid", fare_paid_at: "2026-12-21T08:00:00Z" }), 10);
  assert.equal(online?.balance, 180000);
  const stored = entryFor(b({ service_type: "taxi", fare: 60000, payment_mode: "full_upfront", fare_status: "paid", fare_paid_at: "2026-12-21T08:00:00Z", platform_commission_amount: 9000 }), 10);
  assert.equal(stored?.commission, 9000, "the commission saved on the booking wins");
  const cash = entryFor(b({ service_type: "car_hire", fare: 100000, seats: 1, payment_mode: "full_upfront", fare_status: "cash_collected", fare_cash_collected_at: "2026-12-21T08:00:00Z" }), 10);
  assert.equal(cash?.balance, -10000);
  assert.equal(entryFor(b({ fare_status: "cash_collected", fare_cash_collected_at: "2026-12-21T08:00:00Z" }), 10)?.balance, 0, "cash bus fares: nothing owed either way");
  assert.equal(entryFor(b({ fare_status: "unpaid" }), 10), null);
  assert.equal(fareTotal(b({ payment_mode: "full_upfront", fare: 50000, seats: 4 })), 50000, "per vehicle, not per seat");
});

test("weekly statements and the amount due after payouts", () => {
  assert.equal(weekStartOf("2026-12-21"), "2026-12-21"); // Monday
  assert.equal(weekStartOf("2026-12-27"), "2026-12-21"); // Sunday
  const earnings = buildEarnings({
    today: "2026-12-23",
    defaultPercent: 10,
    trips: [
      { id: "d1", travel_date: "2026-12-22", status: "published" },
      { id: "d2", travel_date: "2026-12-24", status: "published" }, // not run yet
      { id: "d0", travel_date: "2026-12-15", status: "completed" },
    ],
    bookings: [
      b({ booking_id: "A", fare_status: "paid", fare_paid_at: "2026-12-21T09:00:00Z" }),
      b({ booking_id: "B", seats: 1, fare_status: "cash_collected", fare_cash_collected_at: "2026-12-22T05:00:00Z" }),
      b({ booking_id: "C", departure_id: "d0", seats: 1, fare_status: "paid", fare_paid_at: "2026-12-14T09:00:00Z" }),
      b({ booking_id: "D", status: "Cancelled", seats: 3 }),
    ],
    payouts: [{ id: "p1", amount: 45000, method: "airtel_money", reference: "AM123", note: null, paid_at: "2026-12-16T10:00:00Z" }],
  });
  assert.equal(earnings.totals.earned, 135000);
  assert.equal(earnings.due, 90000);
  const [thisWeek, lastWeek] = earnings.weeks;
  assert.deepEqual(
    { start: thisWeek.weekStart, trips: thisWeek.tripsRun, seats: thisWeek.seatsSold, online: thisWeek.faresOnline, cash: thisWeek.faresCash, earned: thisWeek.earned },
    { start: "2026-12-21", trips: 1, seats: 3, online: 90000, cash: 45000, earned: 90000 }
  );
  assert.equal(lastWeek.paidOut, 45000);
  assert.equal(lastWeek.earned, 45000);
  assert.equal(earnings.lastPayout?.reference, "AM123");
  assert.equal(earnings.weeks.length, 8);
});
