import assert from "node:assert/strict";
import test from "node:test";
import { earningTrips, lostReason, plainPlace, roadOf, shareLink, stageOf, totalsOf, whatsAppLink, type Referral } from "./ambassadorEarnings.ts";

const TODAY = "2026-12-26";
const row = (commission_status: string, booking: Referral["booking_payment_status"], over: Partial<Referral> = {}): Referral => ({ id: "1", commission_amount: 2000, commission_status, travel_date: "2027-01-08", booking_payment_status: booking, ...over });
const paid = { bookingStatus: "Confirmed", bookingFeeStatus: "paid", fareStatus: "unpaid" };
const unpaid = { bookingStatus: "Booked", bookingFeeStatus: "unpaid", fareStatus: "unpaid" };

test("a commission follows its booking", () => {
  assert.equal(stageOf(row("pending", unpaid), TODAY), "unpaid");
  assert.equal(stageOf(row("pending", paid), TODAY), "checking");
  assert.equal(stageOf(row("pending", { ...unpaid, fareStatus: "cash_collected" }), TODAY), "checking");
  assert.equal(stageOf(row("approved", paid), TODAY), "ready");
  assert.equal(stageOf(row("paid", null), TODAY), "paid");
});

test("nothing is earned on a booking that did not happen", () => {
  assert.equal(stageOf(row("cancelled", paid), TODAY), "lost");
  assert.equal(stageOf(row("pending", { ...unpaid, bookingStatus: "Expired" }), TODAY), "lost");
  assert.equal(stageOf(row("pending", null), TODAY), "lost");
  assert.equal(stageOf(row("pending", unpaid, { travel_date: "2026-12-25" }), TODAY), "lost");
  assert.equal(stageOf(row("pending", { ...unpaid, bookingStatus: "Completed" }, { travel_date: null }), TODAY), "lost");
  assert.deepEqual([lostReason(row("cancelled", paid)), lostReason(row("pending", { bookingStatus: "Expired" })), lostReason(row("pending", null))], ["Booking cancelled", "Not paid in time", "Booking removed"]);
});

test("a booking we could not look up is not called lost", () => {
  assert.equal(stageOf(row("pending", undefined), TODAY), "checking");
});

test("cancelled money is never in the totals", () => {
  const totals = totalsOf([row("paid", paid), row("approved", paid), row("cancelled", paid), row("pending", paid), row("pending", unpaid)], TODAY);
  assert.equal(totals.paid.money + totals.ready.money, 4000);
  assert.deepEqual([totals.checking, totals.unpaid, totals.lost], [{ people: 1, money: 2000 }, { people: 1, money: 2000 }, { people: 1, money: 2000 }]);
});

test("both directions of a road are one line when they pay the same", () => {
  const trips = earningTrips([
    { from: "Lilongwe", to: "Mzuni", type: "fixed", amount: 2000 },
    { from: "Mzuni", to: "Lilongwe", type: "fixed", amount: 2000 },
    { from: "Blantyre", to: "Mzuni", type: "fixed", amount: 2500 },
    { from: "Mzuni", to: "Blantyre", type: "fixed", amount: 1000 },
    { from: "Zomba", to: "Mzuni", type: "fixed", amount: 0 },
  ]);
  assert.deepEqual(trips.map((t) => [t.from, t.amount, t.bothWays]), [["Blantyre", 2500, false], ["Lilongwe", 2000, true], ["Mzuni", 1000, false]]);
});

test("links carry the code and the road", () => {
  assert.equal(shareLink("https://x.mw/", "AB 1", { from: "Lilongwe", to: "Mzuzu University (MZUNI)" }), "https://x.mw/book?ref=AB+1&from=Lilongwe&to=Mzuzu+University+%28MZUNI%29");
  assert.equal(whatsAppLink("Hi there", "0991 234 567"), "https://wa.me/265991234567?text=Hi%20there");
  assert.equal(whatsAppLink("Hi", "12"), "https://wa.me/?text=Hi");
});

test("a road is short in a list and plain in a message", () => {
  const route = "Blantyre → Mzuzu University (MZUNI)";
  assert.equal(roadOf(route), "Blantyre to MZUNI");
  assert.equal(roadOf(route, plainPlace), "Blantyre to Mzuzu University");
  assert.equal(roadOf("Mzuzu - Lilongwe"), "Mzuzu to Lilongwe");
  assert.equal(roadOf(null), "a trip");
});
