import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../test/support/fakeSupabase.ts";

let db: FakeDb;
const sent: { bookingId: string; phone: string; message: string }[] = [];
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/africasTalking", {
  exports: {
    sendPaymentReminderSms: async (args: { bookingId: string; phone: string; message: string }) => {
      sent.push(args);
      return { attempted: true, success: true, outcome: "sent", status: "Success" };
    },
  },
});
const { reminderDue, reminderMessage, runPaymentReminders } = await import("./paymentReminders.ts");

const NOW = Date.parse("2026-12-21T10:00:00Z");
const hours = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const booking = (over: Record<string, unknown> = {}) => ({
  booking_id: "TWH-1",
  name: "Grace Banda",
  phone: "0991234567",
  destination: "Karonga - Mzuzu City",
  travel_date: "2026-12-23",
  booking_fee_amount: 5000,
  booking_expires_at: hours(40),
  created_at: hours(-3),
  payment_reminder_sent_at: null,
  payment_final_reminder_sent_at: null,
  booking_fee_status: "unpaid",
  status: "Booked",
  ...over,
});

beforeEach(() => {
  sent.length = 0;
});

test("first reminder 2 hours after booking, last one 6 hours before the hold ends, never more", () => {
  assert.equal(reminderDue(booking({ created_at: hours(-1) }), NOW), null, "too soon");
  assert.equal(reminderDue(booking(), NOW), "first");
  assert.equal(reminderDue(booking({ payment_reminder_sent_at: hours(-1) }), NOW), null, "first already sent");
  assert.equal(reminderDue(booking({ booking_expires_at: hours(5), payment_reminder_sent_at: hours(-30) }), NOW), "final");
  assert.equal(reminderDue(booking({ booking_expires_at: hours(5), payment_final_reminder_sent_at: hours(-1) }), NOW), null, "last already sent");
  assert.equal(reminderDue(booking({ booking_expires_at: hours(6.5) }), NOW), null, "the last one is about to go, so no first");
  assert.equal(reminderDue(booking({ booking_expires_at: hours(-1) }), NOW), null, "hold over");
  assert.equal(reminderDue(booking({ phone: null }), NOW), null);
  assert.equal(reminderDue(booking({ created_at: hours(-0.2), booking_expires_at: hours(0.1) }), NOW), null, "a 15-minute hold gets no reminder");
});

test("the SMS says what to pay, for which trip, by when, and where", () => {
  const text = reminderMessage("first", booking());
  assert.match(text, /^Hi Grace, pay the MWK 5,000 booking fee for TWH-1 \(Karonga - Mzuzu City, 23 Dec\) by Wed 23 Dec, 04:00 to keep your seat\. Pay here: https:\/\/travelwithhawkins\.com\/payment\?bookingId=TWH-1$/);
  assert.match(reminderMessage("final", booking()), /^Last reminder, Grace:/);
  assert.ok(text.length <= 320, "fits in two SMS");
});

test("a run texts only the bookings that are due, once each", async () => {
  db = createFakeDb({
    bookings: [
      booking({ booking_id: "TWH-1" }),
      booking({ booking_id: "TWH-2", created_at: hours(-1) }),
      booking({ booking_id: "TWH-3", booking_fee_status: "paid" }),
      booking({ booking_id: "TWH-4", booking_expires_at: hours(3), payment_reminder_sent_at: hours(-20) }),
      booking({ booking_id: "TWH-5", status: "Cancelled" }),
    ],
  });
  const first = await runPaymentReminders(new Date(NOW));
  assert.deepEqual(sent.map((s) => s.bookingId).sort(), ["TWH-1", "TWH-4"]);
  assert.equal(first.sent, 2);
  assert.ok(db.tables.bookings[0].payment_reminder_sent_at);
  assert.ok(db.tables.bookings[3].payment_final_reminder_sent_at);

  sent.length = 0;
  await runPaymentReminders(new Date(NOW + 10 * 60_000));
  assert.deepEqual(sent, [], "nothing twice");
});
