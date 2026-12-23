import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createFakeDb } from "../test/support/fakeSupabase.ts";

const EMAIL = "owner@example.com";
let confirmed = false;
let sent: { to: string; html: string }[] = [];
let limited = false;
const db = createFakeDb({ profiles: [{ id: "u1", email: EMAIL, role: "operator_staff", full_name: "Ann <b>" }] });
const auth = {
  admin: {
    getUserById: async () => ({ data: { user: { email_confirmed_at: confirmed ? "2026-12-23" : null } }, error: null }),
    updateUserById: async () => {
      confirmed = true;
      return { error: null };
    },
  },
};
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: db.from, auth } } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => limited } });
mock.module("@/lib/resend", {
  exports: {
    sendEmail: async (mail: { to: string; html: string }) => {
      sent.push(mail);
      return { success: true };
    },
  },
});

const { sendOperatorEmailCode, resendOperatorEmailCode, verifyOperatorEmailCode } = await import("./operatorEmailCode.ts");
const codeIn = (html: string) => html.match(/>(\d{6})</)![1];
const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
const row = () => db.tables.operator_email_codes[0];

test.beforeEach(async () => {
  confirmed = false;
  limited = false;
  sent = [];
  db.tables.operator_email_codes = [];
  await sendOperatorEmailCode({ userId: "u1", email: EMAIL, fullName: "Ann <b>" });
});

test("the right code confirms the email, once", async () => {
  const code = codeIn(sent[0].html);
  assert.ok(!JSON.stringify(row()).includes(code), "the code itself isn't stored");
  assert.ok(sent[0].html.includes("Ann &lt;b&gt;"));
  assert.deepEqual(await verifyOperatorEmailCode(EMAIL.toUpperCase(), code), { success: true });
  assert.equal(confirmed, true);
  assert.ok(row().consumed_at);
  assert.equal((await verifyOperatorEmailCode(EMAIL, code)).success, false);
});

test("five wrong codes lock it, even for the right one", async () => {
  const code = codeIn(sent[0].html);
  for (let i = 0; i < 5; i++) assert.equal((await verifyOperatorEmailCode(EMAIL, wrong(code))).success, false);
  assert.equal((await verifyOperatorEmailCode(EMAIL, code)).success, false);
  assert.equal(confirmed, false);
});

test("an old code stops working", async () => {
  row().expires_at = "2020-01-01T00:00:00Z";
  assert.equal((await verifyOperatorEmailCode(EMAIL, codeIn(sent[0].html))).success, false);
});

test("a new code replaces the old one", async () => {
  const first = codeIn(sent[0].html);
  await resendOperatorEmailCode(EMAIL);
  const second = codeIn(sent[1].html);
  assert.equal(db.tables.operator_email_codes.length, 1);
  if (first !== second) assert.equal((await verifyOperatorEmailCode(EMAIL, first)).success, false);
  assert.equal((await verifyOperatorEmailCode(EMAIL, second)).success, true);
});

test("nothing is sent to unknown or already confirmed accounts, or past the limit", async () => {
  await resendOperatorEmailCode("stranger@example.com");
  confirmed = true;
  await resendOperatorEmailCode(EMAIL);
  confirmed = false;
  limited = true;
  await resendOperatorEmailCode(EMAIL);
  assert.equal(sent.length, 1);
});
