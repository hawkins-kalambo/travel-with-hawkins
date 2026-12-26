import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../test/support/fakeSupabase.ts";

let db: FakeDb;
let smsOk = true;
const sms: { phone: string; message: string }[] = [];
const emails: { to: string; subject: string; html: string }[] = [];
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/africasTalking", {
  exports: {
    sendAutomaticSms: async (args: { phone: string; message: string }) => {
      if (smsOk) sms.push(args);
      return { attempted: true, success: smsOk, outcome: smsOk ? "sent" : "failed", status: smsOk ? "Success" : "request_failed", messageId: "at-1" };
    },
  },
});
mock.module("@/lib/resend", {
  exports: { sendEmail: async (args: { to: string; subject: string; html: string }) => { emails.push(args); return { success: true, data: { data: { id: "re-1" } } }; } },
});
const rules = await import("./automaticMessages.ts");
const { runAutomaticMessages, sendTestMessage, loadSwitches, testedKinds } = await import("./automaticMessagesServer.ts");

// Malawi time, UTC+2.
const mw = (text: string) => Date.parse(`${text.replace(" ", "T")}:00+02:00`);
const show = (ms: number) => new Date(ms + 7_200_000).toISOString().slice(0, 16).replace("T", " ");
const trip = (date: string, time: string | null, minutes = 0) => ({ travelDate: date, departureTime: time, minutesToStop: minutes });

const booking = (over: Record<string, unknown> = {}) => ({
  id: "b1", booking_id: "BK-1", name: "Grace Banda", phone: "0991234567", seats: 2, destination: "Mzuzu City - Karonga",
  journey_origin: "Mzuzu City", journey_destination: "Karonga", pickup: "Mzuzu depot", boarding_stop_id: null, dropoff_stop_id: null,
  travel_date: "2026-12-29", status: "Confirmed", booking_fee_status: "paid", booking_fee_paid_at: "2026-12-26T10:00:00.000Z",
  boarded_at: null, fare: 40000, fare_status: "unpaid", payment_mode: "standard", ticket_code: "abcdefghijkl", departure_id: "d1",
  operator_id: "op1", service_type: "intercity", customer_id: null, ...over,
});
const flag = (kind: string, enabled = true, updated_at = "2026-12-26T00:00:00.000Z") => ({ key: `msg_${kind}`, enabled, updated_at });
const seed = (flags: Record<string, unknown>[], bookings = [booking()]) => {
  db = createFakeDb(
    {
      feature_flags: flags, bookings, automatic_messages: [], customer_preferences: [], route_stops: [],
      route_departures: [{ id: "d1", route_id: "r1", departure_time: "08:00:00", status: "published" }],
      routes: [{ id: "r1", origin_district: "Mzuzu City", destination_district: "Karonga" }],
      booking_seats: [{ booking_id: "b1", seat_label: "13" }, { booking_id: "b1", seat_label: "12" }],
      operators: [{ id: "op1", display_name: "Chigwanya & Sons", contact_email: "ops@example.com", contact_phone: "0888000111", status: "active" }],
    },
    { automatic_messages: [["dedupe_key"]] }
  );
};
const run = (time: string) => runAutomaticMessages(() => mw(time));
const rows = () => db.tables.automatic_messages;

beforeEach(() => { smsOk = true; sms.length = 0; emails.length = 0; });

test("reminder times: day before and 3 hours before, never at night", () => {
  const w = (kind: "trip_reminder_24h" | "trip_reminder_3h", t: ReturnType<typeof trip>) => {
    const x = rules.reminderWindow(kind, t);
    return x && `${show(x.from)} to ${show(x.until)}`;
  };
  assert.equal(w("trip_reminder_24h", trip("2026-12-29", "08:00")), "2026-12-28 08:00 to 2026-12-28 14:00");
  assert.equal(w("trip_reminder_3h", trip("2026-12-29", "08:00")), "2026-12-29 05:00 to 2026-12-29 07:30");
  assert.equal(w("trip_reminder_24h", trip("2026-12-29", "03:00")), "2026-12-28 07:00 to 2026-12-28 13:00", "night bus: morning of the day before");
  assert.equal(w("trip_reminder_3h", trip("2026-12-29", "03:00")), "2026-12-28 20:00 to 2026-12-28 21:30", "night bus: the evening before");
  assert.equal(w("trip_reminder_3h", trip("2026-12-29", "00:30")), "2026-12-28 20:00 to 2026-12-28 21:30");
  assert.equal(w("trip_reminder_24h", trip("2026-12-29", "22:00")), "2026-12-28 20:00 to 2026-12-28 21:00");
  assert.equal(w("trip_reminder_3h", trip("2026-12-29", "03:00", 300)), "2026-12-29 05:00 to 2026-12-29 07:30", "the time at the traveller's own stop counts");
  assert.equal(w("trip_reminder_24h", trip("2026-12-29", null)), "2026-12-28 09:00 to 2026-12-28 20:00", "no bus time set");
  assert.equal(w("trip_reminder_3h", trip("2026-12-29", null)), null);
  for (let h = 0; h < 24; h++) {
    for (const kind of ["trip_reminder_24h", "trip_reminder_3h"] as const) {
      const leaves = mw(`2026-12-29 ${String(h).padStart(2, "0")}:00`);
      const x = rules.reminderWindow(kind, trip("2026-12-29", `${String(h).padStart(2, "0")}:00`))!;
      assert.ok(x.until > x.from && x.until < leaves, `${kind} ${h}`);
      for (const edge of [x.from, x.until]) {
        const hour = Number(show(edge).slice(11, 13));
        assert.ok(hour >= 5 && hour <= 21, `${kind} for ${h}:00 goes at ${show(edge)}`);
      }
    }
  }
});

test("everything is off by default, and an unreadable switch counts as off", async () => {
  seed([]);
  assert.deepEqual(await run("2026-12-28 08:05"), { planned: 0, sent: 0, retrying: 0, failed: 0, skipped: 0 });
  assert.ok((await loadSwitches()).every((s) => !s.enabled));
  seed(rules.MESSAGE_KINDS.map((k) => flag(k, false)));
  await run("2026-12-28 18:05");
  assert.equal(rows().length, 0);
});

test("the day-before reminder goes once, with the fare and the ticket", async () => {
  seed([flag("trip_reminder_24h")]);
  await run("2026-12-28 07:55");
  assert.equal(sms.length, 0, "not yet");
  await run("2026-12-28 08:00");
  await run("2026-12-28 08:05");
  assert.equal(sms.length, 1);
  assert.equal(sms[0].phone, "+265991234567");
  assert.equal(sms[0].message, "Hi Grace, your bus to Karonga leaves Mzuzu depot tomorrow 29 Dec at 08:00. Fare to pay: MWK 80,000. Ticket: https://www.travelwithhawkins.com/t/abcdefghijkl");
  assert.ok(sms[0].message.length <= 160, "fits in one SMS");
  assert.equal(rows()[0].status, "sent");
});

test("night bus wording says early tomorrow; same day says today", async () => {
  seed([flag("trip_reminder_3h")]);
  await run("2026-12-29 05:00");
  assert.match(sms[0].message, /leaves Mzuzu depot today at 08:00\. Ticket:/);
  seed([flag("trip_reminder_3h")]);
  db.tables.route_departures[0].departure_time = "03:00:00";
  await run("2026-12-28 20:00");
  assert.match(sms[1].message, /leaves Mzuzu depot early tomorrow 29 Dec at 03:00\./);
});

test("no reminder for unpaid, cancelled, boarded, just-paid or opted-out travellers", async () => {
  const cases: [string, Record<string, unknown>][] = [
    ["unpaid", { booking_fee_status: "unpaid" }],
    ["refunded", { booking_fee_status: "refunded" }],
    ["cancelled", { status: "Cancelled" }],
    ["boarded", { boarded_at: "2026-12-28T05:00:00Z" }],
    ["paid an hour before", { booking_fee_paid_at: new Date(mw("2026-12-28 07:00")).toISOString() }],
    ["taxi", { service_type: "taxi" }],
    ["no phone", { phone: null }],
    ["foreign phone", { phone: "+447700900123" }],
  ];
  for (const [name, over] of cases) {
    seed([flag("trip_reminder_24h")], [booking(over)]);
    await run("2026-12-28 08:00");
    assert.equal(sms.length, 0, name);
  }
  seed([flag("trip_reminder_24h")]);
  db.tables.route_departures[0].status = "cancelled";
  await run("2026-12-28 08:00");
  assert.equal(sms.length, 0, "bus cancelled");
  seed([flag("trip_reminder_24h")], [booking({ customer_id: "c1" })]);
  db.tables.customer_preferences.push({ customer_id: "c1", notify_trip_reminder: false });
  await run("2026-12-28 08:00");
  assert.equal(sms.length, 0, "switched off by the traveller");
  assert.equal(rows()[0].reason, "The traveller switched reminders off");
});

test("a failed SMS is tried three times, then marked failed", async () => {
  seed([flag("trip_reminder_24h")]);
  smsOk = false;
  await run("2026-12-28 08:00");
  assert.deepEqual([rows()[0].status, rows()[0].attempts], ["queued", 1]);
  await run("2026-12-28 08:04");
  assert.equal(rows()[0].attempts, 1, "waits 5 minutes");
  await run("2026-12-28 08:05");
  await run("2026-12-28 08:15");
  assert.equal(rows()[0].attempts, 2, "then 15 minutes");
  await run("2026-12-28 08:20");
  assert.deepEqual([rows()[0].status, rows()[0].attempts], ["failed", 3]);
  smsOk = true;
  await run("2026-12-28 08:40");
  assert.equal(sms.length, 0, "not on its own after that");
});

test("a cancellation between two tries stops the message", async () => {
  seed([flag("trip_reminder_24h")]);
  smsOk = false;
  await run("2026-12-28 08:00");
  smsOk = true;
  db.tables.bookings[0].status = "Cancelled";
  await run("2026-12-28 08:05");
  assert.equal(sms.length, 0);
  assert.deepEqual([rows()[0].status, rows()[0].reason], ["skipped", "The booking is cancelled"]);
});

test("switching a type off stops what is still waiting", async () => {
  seed([flag("trip_reminder_24h")]);
  smsOk = false;
  await run("2026-12-28 08:00");
  smsOk = true;
  db.tables.feature_flags[0].enabled = false;
  await run("2026-12-28 08:05");
  assert.equal(sms.length, 0);
  assert.equal(rows()[0].status, "skipped");
});

test("a trip moved to a new date is reminded for the new date", async () => {
  seed([flag("trip_reminder_24h")]);
  await run("2026-12-28 08:00");
  db.tables.bookings[0].travel_date = "2026-12-31";
  await run("2026-12-30 08:00");
  assert.equal(sms.length, 2);
  assert.match(sms[1].message, /tomorrow 31 Dec at 08:00/);
});

test("a message stuck while sending is left for a person, not sent twice", async () => {
  seed([flag("trip_reminder_24h")]);
  rows().push({ id: "m1", kind: "trip_reminder_24h", dedupe_key: "trip_reminder_24h:BK-1:2026-12-29", status: "sending", attempts: 1, updated_at: new Date(mw("2026-12-28 08:00")).toISOString(), expires_at: new Date(mw("2026-12-28 14:00")).toISOString() });
  await run("2026-12-28 08:20");
  assert.equal(sms.length, 0);
  assert.equal(rows()[0].status, "failed");
});

test("bus companies get one SMS and one email per paid booking, not for old ones", async () => {
  const flags = [flag("operator_booking_sms", true, new Date(mw("2026-12-26 11:00")).toISOString()), flag("operator_booking_email", true, new Date(mw("2026-12-26 11:00")).toISOString())];
  seed(flags, [booking(), booking({ id: "b2", booking_id: "BK-OLD", booking_fee_paid_at: new Date(mw("2026-12-26 10:59")).toISOString() })]);
  await run("2026-12-26 12:05");
  await run("2026-12-26 12:10");
  assert.equal(sms.length, 1, "paid before the switch was turned on: nothing");
  assert.equal(sms[0].phone, "+265888000111");
  assert.equal(sms[0].message, "New paid booking: Grace, 2 seats (12, 13), Mzuzu City to Karonga, Tue 29 Dec 08:00. Gets on at Mzuzu depot. Ref BK-1");
  assert.ok(sms[0].message.length <= 160, "fits in one SMS");
  assert.equal(emails.length, 1);
  assert.equal(emails[0].to, "ops@example.com");
  assert.match(emails[0].html, /Chigwanya &amp; Sons/);
  assert.match(emails[0].html, /MWK 80,000/);
  assert.doesNotMatch(emails[0].html, /991234567/, "no traveller phone number in the email");
});

test("a company without a phone or email is listed as not sent, with the reason", async () => {
  seed([flag("operator_booking_sms"), flag("operator_booking_email")]);
  Object.assign(db.tables.operators[0], { contact_email: null, contact_phone: null });
  await run("2026-12-26 12:05");
  assert.deepEqual(rows().map((r) => r.reason).sort(), ["The bus company has no Malawi phone number", "The bus company has no email address"]);
});

test("evening summary: once, at 18:00, with tomorrow's paid passengers by bus", async () => {
  const list = [
    booking(),
    booking({ id: "b2", booking_id: "BK-2", name: "Chikondi <b>", seats: 1, fare_status: "paid" }),
    booking({ id: "b3", booking_id: "BK-3", name: "Unpaid Person", booking_fee_status: "unpaid" }),
    booking({ id: "b4", booking_id: "BK-4", name: "Gone Person", status: "Cancelled" }),
    booking({ id: "b5", booking_id: "BK-5", name: "Later Person", travel_date: "2026-12-30" }),
  ];
  seed([flag("operator_evening_summary")], list);
  await run("2026-12-28 17:55");
  assert.equal(emails.length, 0);
  await run("2026-12-28 18:00");
  await run("2026-12-28 18:05");
  assert.equal(emails.length, 1);
  assert.equal(emails[0].subject, "Tomorrow, Tue 29 Dec: 3 paid seats");
  assert.match(emails[0].html, /08:00, Mzuzu City to Karonga/);
  assert.match(emails[0].html, /Fare to collect: MWK 80,000/);
  assert.match(emails[0].html, /Chikondi &lt;b&gt;/);
  assert.doesNotMatch(emails[0].html, /Unpaid|Gone|Later|991234567/);
  seed([flag("operator_evening_summary")], [booking({ travel_date: "2027-01-05" })]);
  await run("2026-12-28 18:00");
  assert.equal(emails.length, 1, "nobody tomorrow: no email");
});

test("tests go only to the team's own phone and email", async () => {
  seed([]);
  delete process.env.ADMIN_NOTIFICATION_PHONE;
  delete process.env.ADMIN_NOTIFICATION_EMAIL;
  assert.equal((await sendTestMessage("trip_reminder_24h")).ok, false);
  process.env.ADMIN_NOTIFICATION_PHONE = "0999000111";
  process.env.ADMIN_NOTIFICATION_EMAIL = "team@example.com";
  for (const kind of rules.MESSAGE_KINDS) assert.deepEqual(await sendTestMessage(kind), { ok: true }, kind);
  assert.deepEqual([...new Set(sms.map((m) => m.phone))], ["+265999000111"]);
  assert.deepEqual([...new Set(emails.map((m) => m.to))], ["team@example.com"]);
  assert.ok(sms.every((m) => m.message.startsWith("TEST. ")) && emails.every((m) => m.subject.startsWith("TEST. ")));
  assert.equal((await testedKinds()).size, 5);
});

test("SMS text keeps to plain letters", () => {
  assert.equal(rules.smsText("Zoë’s bus – Mzimba → Ekwendeni 🚌"), "Zoe's bus - Mzimba - Ekwendeni");
});
