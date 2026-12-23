import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createFakeDb } from "../test/support/fakeSupabase.ts";

const day = "2026-12-23T10:00:00Z";
const booking = (id: string, email: string, phone: string) => ({ id, booking_id: id, email, phone, customer_id: null, created_at: day });
const db = createFakeDb({
  profiles: [
    { id: "op", role: "operator_staff" },
    { id: "op-ok", role: "operator_staff" },
    { id: "sms", role: "customer" },
    { id: "mail", role: "customer" },
    { id: "amb", role: "ambassador" },
  ],
  operator_email_codes: [
    { user_id: "op", consumed_at: null },
    { user_id: "op-ok", consumed_at: day },
  ],
  customer_email_otps: [
    { customer_id: "sms", channel: "sms", phone: "+265991234567", consumed_at: day },
    { customer_id: "mail", channel: "email", phone: null, consumed_at: day },
  ],
  bookings: [booking("B-VICTIM", "victim@example.com", "+265880000000"), booking("B-NEW", "x@example.com", "+265991234567"), booking("B-OLD", "", "0991234567")],
});
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: db } });

let user: Record<string, unknown> = {};
mock.module("@/lib/supabaseServer", { exports: { requireAuthenticatedUser: async () => ({ user, error: null }) } });

const { emailIsProven, provenPhones } = await import("./emailOwnership.ts");
const { GET } = await import("../app/api/customers/bookings/route.ts");
const seen = async () => {
  const res = await GET(new Request("https://example.com/api/customers/bookings") as never);
  return ((await res.json()) as { bookings: { bookingId: string }[] }).bookings.map((b) => b.bookingId).sort();
};

test("an email is proven by Google or an emailed code, not by an SMS code or registering", async () => {
  assert.equal(await emailIsProven({ id: "new", app_metadata: { providers: ["google"] } }), true);
  assert.equal(await emailIsProven({ id: "mail" }), true);
  assert.equal(await emailIsProven({ id: "op-ok" }), true);
  assert.equal(await emailIsProven({ id: "op" }), false);
  assert.equal(await emailIsProven({ id: "sms" }), false);
});

test("accounts our team created keep working", async () => {
  assert.equal(await emailIsProven({ id: "amb" }), true);
});

test("an operator who registered with someone's email sees none of their bookings", async () => {
  user = { id: "op", email: "victim@example.com" };
  assert.deepEqual(await seen(), []);
});

test("the owner of the email still sees their bookings", async () => {
  user = { id: "mail", email: "victim@example.com" };
  assert.deepEqual(await seen(), ["B-VICTIM"]);
});

test("a customer who proved a phone sees that phone's bookings, not the email's", async () => {
  assert.deepEqual(await provenPhones("sms"), ["+265991234567", "0991234567"]);
  user = { id: "sms", email: "victim@example.com" };
  assert.deepEqual(await seen(), ["B-NEW", "B-OLD"]);
});
