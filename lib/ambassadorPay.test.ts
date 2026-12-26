import assert from "node:assert/strict";
import test from "node:test";
import { nextPayDay, payWords, rateProblem, readPayPlan } from "./ambassadorPay.ts";

test("ambassadors are paid every fortnight unless the team chose otherwise", () => {
  assert.deepEqual(readPayPlan(undefined), { everyDays: 14, firstDay: null, how: null });
  assert.deepEqual(readPayPlan({ everyDays: 3, firstDay: "soon", how: "  " }), { everyDays: 14, firstDay: null, how: null });
  assert.deepEqual(readPayPlan({ everyDays: 7, firstDay: "2027-01-08", how: "Airtel Money" }), { everyDays: 7, firstDay: "2027-01-08", how: "Airtel Money" });
});

test("pay days are counted from the first one", () => {
  const plan = readPayPlan({ everyDays: 14, firstDay: "2027-01-08" });
  assert.equal(nextPayDay(plan, "2026-12-26"), "2027-01-08");
  assert.equal(nextPayDay(plan, "2027-01-08"), "2027-01-08");
  assert.equal(nextPayDay(plan, "2027-01-09"), "2027-01-22");
  assert.equal(nextPayDay(plan, "2027-03-01"), "2027-03-05");
  assert.equal(nextPayDay(readPayPlan({}), "2027-01-09"), null);
});

test("the words say only what the team has set", () => {
  assert.equal(payWords(readPayPlan({})), "Every two weeks.");
  assert.equal(payWords(readPayPlan({ everyDays: 28, how: "Mpamba" })), "Every four weeks, by Mpamba.");
});

test("a rate is a whole number and never more than the fare", () => {
  assert.equal(rateProblem({ type: "fixed", amount: 2000 }, 45000), null);
  assert.equal(rateProblem({ type: "fixed", amount: 0 }, 45000), null);
  assert.equal(rateProblem({ type: "percentage", amount: 5 }, 45000), null);
  for (const wrong of [{ type: "x", amount: 1 }, { type: "fixed", amount: "" }, { type: "fixed", amount: 1.5 }, { type: "fixed", amount: -1 }, { type: "fixed", amount: 50000 }, { type: "percentage", amount: 60 }]) assert.ok(rateProblem(wrong, 45000), JSON.stringify(wrong));
});
