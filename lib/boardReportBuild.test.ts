import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { boardWeeks } from "./boardNumbers.ts";
import { costsNote, dueMonth, headline, moneyByMonth, readCosts, sendDay, type BoardReport } from "./boardReport.ts";

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: {} } });
const { buildReport, reportMonths } = await import("./boardReportBuild.ts");
type Records = Parameters<typeof buildReport>[0];

const now = Date.parse("2027-03-03T05:00:00Z");
const none: Records = {
  bookings: [], refunds: [], referrals: [], vehicles: [], documents: [], incidents: [], reviews: [], messages: [], tickets: [], requests: [], ambassadors: [],
  operators: [{ id: "real", status: "active", is_test: false, commission_percent: 10 }, { id: "trial", status: "active", is_test: true }],
  reports: [], updates: [], meetings: [], advice: [], votes: [], ballots: [],
};
let n = 0;
const booking = (day: string, over: Record<string, unknown> = {}) => ({ booking_id: `B${++n}`, phone: "+265990000001", seats: 1, status: "Confirmed", destination: "Mzuzu City - Karonga", booking_fee_amount: 5000, booking_fee_status: "paid", booking_fee_paid_at: `${day}T08:00:00Z`, operator_id: "real", is_test: false, created_at: `${day}T07:00:00`, ...over });
const build = (over: Partial<Records> = {}, month = "2027-02") => buildReport({ ...none, ...over }, month, now);

test("a report is due for the month that has ended, never before counting began", () => {
  assert.equal(dueMonth(Date.parse("2027-01-31T21:59:00Z")), null);
  assert.equal(dueMonth(Date.parse("2027-01-31T22:00:00Z")), "2027-01"); // midnight in Malawi
  assert.equal(sendDay("2027-12"), "2028-01-03");
});

test("it looks back 12 months at most, and never before January 2027", () => {
  assert.deepEqual(reportMonths("2027-02"), ["2027-01", "2027-02"]);
  assert.deepEqual([reportMonths("2028-06").length, reportMonths("2028-06")[0]], [12, "2027-07"]);
  assert.equal(reportMonths("2027-12")[0], "2027-01");
});

test("the weeks add up to the month, tests left out", () => {
  const bookings = [booking("2027-03-01"), booking("2027-03-07", { seats: 2, booking_fee_amount: 10000 }), booking("2027-03-08", { booking_fee_status: "unpaid", booking_fee_paid_at: null }), booking("2027-03-31"), booking("2027-03-31", { created_at: "2027-03-31T22:30:00", booking_fee_paid_at: "2027-03-31T22:31:00Z" }), booking("2027-03-10", { is_test: true }), booking("2027-03-10", { operator_id: "trial" })];
  const weeks = boardWeeks({ ...none, bookings }, "2027-03");
  assert.deepEqual(weeks.map((w) => [w.label, w.bookedSeats, w.paidSeats, w.received]), [["1 to 7 March", 3, 3, 15000], ["8 to 14 March", 1, 0, 0], ["15 to 21 March", 0, 0, 0], ["22 to 28 March", 0, 0, 0], ["29 to 31 March", 1, 1, 5000]]);
  assert.equal(boardWeeks(none, "2027-02").length, 4);
});

test("our share of car hire and airport trips counts in the month it was paid; bus fares never do", () => {
  const taxi = { service_type: "airport_transfer", payment_mode: "full_upfront", fare: 80000, fare_status: "paid", fare_paid_at: "2027-02-10T08:00:00Z" };
  const report = build({ bookings: [booking("2027-01-30", { ...taxi, platform_commission_amount: 12000 }), booking("2027-02-01", taxi), booking("2027-02-01", { ...taxi, operator_id: "trial" }), booking("2027-02-02", { service_type: "intercity", fare: 45000, fare_status: "paid", fare_paid_at: "2027-02-03T08:00:00Z" })] });
  assert.deepEqual(report.serviceCommission, { "2027-01": 0, "2027-02": 20000 });
});

test("a month the board has seen keeps the totals it saw", () => {
  const january = build({ bookings: [booking("2027-01-05")] }, "2027-01");
  const later = build({ bookings: [booking("2027-01-05"), booking("2027-01-06"), booking("2027-02-05")], reports: [{ month: "2027-01", costs: [], data: january }] });
  assert.deepEqual(later.history.map((h) => h.bookings.paidSeats), [1, 1]);
  const fresh = build({ bookings: [booking("2027-01-05"), booking("2027-01-06"), booking("2027-02-05")] });
  assert.deepEqual(fresh.history.map((h) => h.bookings.paidSeats), [2, 1]);
});

test("costs: only used when this month has them, and a month without is named", () => {
  const bookings = [booking("2027-02-05", { booking_fee_amount: 50000 })];
  const reports = [{ month: "2027-01", costs: [{ name: "Marketing", amount: 9000 }] }, { month: "2027-02", costs: [{ name: "Internet", amount: 20000 }, { name: "Marketing", amount: 5000 }] }];
  const both = build({ bookings, reports });
  assert.equal(moneyByMonth(both).at(-1)!.left, 25000);
  assert.deepEqual(both.costs.find((c) => c.name === "Internet")!.byMonth, { "2027-01": 0, "2027-02": 20000 });
  assert.equal(costsNote(both), "");
  assert.deepEqual(build({ bookings, reports: [reports[0]] }).costs, []);
  assert.match(costsNote(build({ bookings, reports: [reports[1]] })), /No costs were entered for January 2027/);
});

test("costs that are typed in are cleaned", () => {
  assert.deepEqual(readCosts([{ name: "  Office   rent ", amount: "1500.4" }, { name: "Office rent", amount: 500 }, { name: "", amount: 5 }, { name: "Bad", amount: -1 }, { name: "Worse", amount: "x" }, { name: "Nothing", amount: 0 }]), [{ name: "Office rent", amount: 2000 }, { name: "Nothing", amount: 0 }]);
  assert.deepEqual(readCosts("no"), []);
  assert.equal(readCosts(Array.from({ length: 20 }, (_, i) => ({ name: `C${i}`, amount: 1 }))).length, 8);
});

test("it holds this month's advice and closed votes, without any names", () => {
  const report = build({
    reports: [{ month: "2027-02", costs: [], comment: "A good month.", comment_by: "Hawkins Kalambo" }],
    updates: [{ plan_steps: ["Trust", "Messages"], plan_at: 9, created_at: "2027-02-01T08:00:00Z" }],
    meetings: [{ starts_at: "2027-03-20T12:00:00Z", ends_at: "2027-03-20T13:00:00Z", agreed: [{ text: "Not yet" }], cancelled_at: null }, { starts_at: "2027-02-20T12:00:00Z", ends_at: "2027-02-20T13:00:00Z", agreed: [{ text: "Check papers", owner: "Hawkins", done: true }], cancelled_at: null }],
    advice: [{ advisor_id: "a1", area: "service", body: "Old but answered now", status: "replied", reply: "Yes", created_at: "2027-01-10T08:00:00Z", replied_at: "2027-02-02T08:00:00Z" }, { area: "money", body: "March advice", status: "sent", created_at: "2027-03-02T08:00:00Z" }],
    votes: [{ id: "v1", question: "Closed?", closes_at: "2027-02-10T08:00:00Z", decision: null }, { id: "v2", question: "Open?", closes_at: "2027-03-10T08:00:00Z", decision: null }],
    ballots: [{ vote_id: "v1", choice: "for" }, { vote_id: "v1", choice: "against" }, { vote_id: "v2", choice: "for" }],
  });
  assert.deepEqual(report.comment, { body: "A good month.", author: "Hawkins Kalambo" });
  assert.deepEqual(report.plan, { steps: ["Trust", "Messages"], at: 2 });
  assert.deepEqual(report.agreed.map((a) => a.text), ["Check papers"]);
  assert.deepEqual(report.advice.map((a) => a.body), ["Old but answered now"]);
  assert.deepEqual(report.votes, [{ question: "Closed?", result: { for: 1, against: 1, abstain: 0 }, decision: null, note: null }]);
  assert.doesNotMatch(JSON.stringify(report), /a1|990000001/);
});

test("after a full year the headline says so", () => {
  const month = (paidSeats: number) => ({ bookings: { paidSeats } });
  const report = { month: "2028-02", history: [...Array(11).fill(month(5)), month(9)] } as unknown as BoardReport;
  assert.equal(headline(report), "9 seats paid, our best month in a year");
});
