import assert from "node:assert/strict";
import test from "node:test";
import { canSeeResult, readAgenda, readAgreed, tally } from "./board.ts";
import { boardNumbers, usualReplyMinutes, waitText, type BoardRecords } from "./boardNumbers.ts";

const now = Date.parse("2027-02-20T10:00:00Z");
const none: BoardRecords = { bookings: [], refunds: [], referrals: [], operators: [{ id: "real", status: "active", is_test: false }, { id: "trial", status: "active", is_test: true }], vehicles: [], documents: [], incidents: [], reviews: [], messages: [], tickets: [], requests: [], ambassadors: [] };
let n = 0;
const booking = (over: Record<string, unknown>) => ({ booking_id: `B${++n}`, phone: `+26599000000${n % 10}`, seats: 1, status: "Confirmed", destination: "Mzuzu City - Karonga", booking_fee_amount: 5000, booking_fee_status: "paid", booking_fee_paid_at: "2027-02-05T08:00:00Z", operator_id: "real", is_test: false, created_at: "2027-02-05T07:00:00", ...over });
const run = (over: Partial<BoardRecords>, month = "2027-02", span = 1) => boardNumbers({ ...none, ...over }, { month, span, now });

test("test companies, test bookings and bookings before 2027 are never counted", () => {
  const result = run({ bookings: [booking({ seats: 2 }), booking({ operator_id: "trial" }), booking({ is_test: true }), booking({ created_at: "2026-12-26T07:00:00" })] }, "2027-02", 12);
  assert.equal(result.bookings.bookedSeats, 2);
  assert.equal(result.money.received, 5000);
  assert.equal(result.companies.active, 1);
  assert.deepEqual(result.months.map((m) => m.month), ["2027-01", "2027-02"]);
});

test("months follow midnight in Malawi, not in London", () => {
  const late = booking({ created_at: "2026-12-31T22:30:00", booking_fee_paid_at: "2026-12-31T22:31:00Z" });
  assert.equal(run({ bookings: [late] }, "2027-01").bookings.bookedSeats, 1);
  const early = booking({ created_at: "2026-12-31T21:30:00" });
  assert.equal(run({ bookings: [early] }, "2027-01").bookings.bookedSeats, 0);
});

test("the first month has nothing to compare with", () => {
  assert.equal(run({}, "2027-01").previous, null);
  assert.equal(run({ bookings: [booking({ created_at: "2027-01-09T07:00:00", seats: 3 })] }).previous?.paidSeats, 3);
});

test("booked, paid and travelled seats, and paid seats by road in either direction", () => {
  const result = run({ bookings: [booking({ seats: 2, boarded_at: "2027-02-06T05:00:00Z" }), booking({ destination: "Karonga - Mzuzu City" }), booking({ booking_fee_status: "unpaid", booking_fee_paid_at: null, seats: 4 })] });
  assert.deepEqual([result.bookings.bookedSeats, result.bookings.paidSeats, result.bookings.travelledSeats], [7, 3, 2]);
  assert.deepEqual(result.bookings.roads, [{ road: "Karonga and Mzuzu", seats: 3 }]);
});

test("money left is what came in, less refunds and commission on counted bookings", () => {
  const kept = booking({ booking_id: "K" });
  const refunded = booking({ booking_id: "R", booking_fee_status: "refunded" });
  const result = run({
    bookings: [kept, refunded],
    refunds: [{ booking_id: "R", paid_amount: 5000, refunded_at: "2027-02-10T08:00:00Z" }, { booking_id: "GONE", paid_amount: 9000, refunded_at: "2027-02-10T08:00:00Z" }],
    referrals: [{ booking_id: "K", commission_status: "approved", commission_amount: 1000, created_at: "2027-02-05T08:00:00Z" }, { booking_id: "K", commission_status: "cancelled", commission_amount: 1000, created_at: "2027-02-05T08:00:00Z" }, { booking_id: "GONE", commission_status: "paid", commission_amount: 2500, created_at: "2027-02-05T08:00:00Z" }],
  });
  assert.deepEqual(result.money, { received: 10000, refunds: 5000, commission: 1000, left: 4000 });
  assert.equal(result.bookings.paidSeats, 1);
});

test("papers: valid, ending soon and expired", () => {
  const result = run({
    vehicles: [{ id: "v1", operator_id: "real", status: "active" }, { id: "v2", operator_id: "real", status: "active" }, { id: "v3", operator_id: "trial", status: "active" }, { id: "v4", operator_id: "real", status: "pending" }],
    documents: [
      { operator_id: "real", subject_type: "vehicle", subject_id: "v1", status: "expiring", expires_at: "2027-03-04T10:00:00Z" },
      { operator_id: "real", subject_type: "vehicle", subject_id: "v2", status: "expired", expires_at: "2027-02-01T10:00:00Z" },
      { operator_id: "trial", subject_type: "vehicle", subject_id: "v3", status: "expiring", expires_at: "2027-02-25T10:00:00Z" },
    ],
  });
  assert.deepEqual([result.companies.buses, result.companies.busesWithPapers], [2, 1]);
  assert.deepEqual(result.companies.endingSoon, [{ what: "A bus paper", days: 12 }]);
});

test("reply time counts people, not the assistant", () => {
  const all = () => true;
  const m = (minute: number, direction: string, sender: string | null = null, conversation = "c1") => ({ conversation_id: conversation, direction, sender_id: sender, created_at: new Date(Date.UTC(2027, 1, 5, 8, minute)).toISOString() });
  assert.deepEqual(usualReplyMinutes([m(0, "inbound"), m(1, "outbound"), m(5, "inbound"), m(25, "outbound", "team"), m(26, "outbound", "team")], all), { minutes: 20, replies: 1 });
  // The assistant hands over, then a person writes: the wait runs from the customer's last message.
  assert.deepEqual(usualReplyMinutes([m(0, "inbound"), m(0, "outbound"), m(30, "outbound", "team")], all), { minutes: 30, replies: 1 });
  assert.deepEqual(usualReplyMinutes([m(0, "inbound"), m(1, "outbound")], all), { minutes: null, replies: 0 });
  assert.equal(waitText(20), "20 min");
  assert.equal(waitText(60), "1 hour");
  assert.equal(waitText(null), "No replies yet");
});

test("first-time travellers are phones with no earlier paid booking", () => {
  const same = { phone: "+265990000001" };
  const result = run({ bookings: [booking({ ...same, created_at: "2027-01-05T08:00:00" }), booking({ ...same }), booking({ phone: "0990000002" }), booking({ phone: "+265990000002" })] });
  assert.equal(result.ambassadors.firstTimers, 1);
});

test("nothing in the numbers names a customer", () => {
  const secret = booking({ phone: "+265991234567", name: "Grace Mbewe", email: "grace@example.com" });
  assert.doesNotMatch(JSON.stringify(run({ bookings: [secret] })), /991234567|Grace|grace@|"B\d/);
});

test("an advisor sees the result after voting or after it closes", () => {
  const vote = { closesAt: "2027-02-25T16:00:00Z" };
  assert.equal(canSeeResult(vote, false, now), false);
  assert.equal(canSeeResult(vote, true, now), true);
  assert.equal(canSeeResult(vote, false, Date.parse("2027-02-26T00:00:00Z")), true);
  assert.deepEqual(tally([{ choice: "for" }, { choice: "for" }, { choice: "abstain" }]), { for: 2, against: 0, abstain: 1 });
});

test("agendas and agreed points are cleaned before they are saved", () => {
  assert.deepEqual(readAgenda([{ time: "14:00", item: " Numbers ", who: "Hawkins" }, { time: "late", item: "Budget" }, { item: "" }, null]), [{ time: "14:00", item: "Numbers", who: "Hawkins" }, { time: "", item: "Budget", who: "" }]);
  assert.deepEqual(readAgreed([{ text: "Do it", owner: "Mwira", done: "yes" }]), [{ text: "Do it", owner: "Mwira", done: false }]);
});
