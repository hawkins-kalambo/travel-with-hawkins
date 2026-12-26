import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

let db: FakeDb;
let adminAuth: Record<string, unknown>;
const sent: string[] = [];
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => adminAuth } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => false } });
mock.module("@/lib/africasTalking", { exports: { sendAutomaticSms: async ({ phone }: { phone: string }) => { sent.push(phone); return { success: true, status: "Success" }; } } });
mock.module("@/lib/resend", { exports: { sendEmail: async () => ({ success: true }) } });
const { GET, PATCH, POST } = await import("./route.ts");
const { MESSAGE_KINDS } = await import("../../../../lib/automaticMessages.ts");

const req = (body?: unknown, query = "") =>
  new Request(`https://example.com/x${query}`, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) as never;
const later = new Date(Date.now() + 3_600_000).toISOString();
const row = (over: Record<string, unknown>) => ({ kind: "trip_reminder_24h", channel: "sms", dedupe_key: String(over.id), recipient: "+265991234567", status: "failed", attempts: 3, is_test: false, expires_at: later, created_at: "2026-12-26T10:00:00Z", ...over });

beforeEach(() => {
  sent.length = 0;
  process.env.ADMIN_NOTIFICATION_PHONE = "0999000111";
  adminAuth = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  db = createFakeDb({
    feature_flags: MESSAGE_KINDS.map((k) => ({ id: k, key: `msg_${k}`, enabled: false, updated_at: "2026-12-01T00:00:00Z" })),
    automatic_messages: [row({ id: "m1" }), row({ id: "m2", expires_at: "2026-12-01T00:00:00Z" }), row({ id: "m3", status: "sent" })],
    operators: [{ id: "op1", display_name: "Mbique", status: "active", contact_email: null, contact_phone: "0888" }],
    audit_logs: [],
  });
});

test("admins only, for every action", async () => {
  adminAuth = { authorized: false, error: "Admin access required" };
  assert.equal((await GET(req())).status, 403);
  assert.equal((await PATCH(req({ kind: "trip_reminder_24h", enabled: true }))).status, 403);
  assert.equal((await POST(req({ action: "test", kind: "trip_reminder_24h" }))).status, 403);
  assert.equal(sent.length, 0);
});

test("the list hides full phone numbers and offers a retry only when it still makes sense", async () => {
  const text = await (await GET(req())).text();
  assert.doesNotMatch(text, /\+265991234567|0999000111|\+265999000111/);
  const body = JSON.parse(text);
  assert.equal(body.types.length, 5);
  assert.deepEqual(body.messages.map((m: { id: string; canRetry: boolean }) => [m.id, m.canRetry]), [["m1", true], ["m2", false], ["m3", false]]);
  assert.deepEqual(body.missingContacts[0].missing, ["email"]);
  assert.equal(JSON.parse(await (await GET(req(undefined, "?status=sent"))).text()).messages.length, 1);
  assert.equal((await GET(req(undefined, "?status=x"))).status, 400);
});

test("a type can only be switched on after its own test went through", async () => {
  const on = () => PATCH(req({ kind: "trip_reminder_24h", enabled: true }));
  assert.equal((await on()).status, 409);
  assert.equal((await POST(req({ action: "test", kind: "trip_reminder_24h", phone: "0991111111" }))).status, 200);
  assert.deepEqual(sent, ["+265999000111"], "a number in the request is ignored");
  assert.equal((await on()).status, 200);
  assert.equal(db.tables.feature_flags[0].enabled, true);
  assert.ok(String(db.tables.feature_flags[0].updated_at) > "2026-12-02");
  assert.equal((await PATCH(req({ kind: "trip_reminder_3h", enabled: true }))).status, 409, "the test of one type doesn't open another");
  assert.equal((await PATCH(req({ kind: "trip_reminder_24h", enabled: false }))).status, 200, "off never needs a test");
  assert.equal(db.tables.audit_logs.length, 2);
  assert.equal((await PATCH(req({ kind: "taxi_enabled", enabled: false }))).status, 400);
});

test("retry puts a failed message back, never a sent or late one", async () => {
  assert.equal((await POST(req({ action: "retry", id: "m1" }))).status, 200);
  assert.deepEqual([db.tables.automatic_messages[0].status, db.tables.automatic_messages[0].attempts], ["queued", 0]);
  assert.equal((await POST(req({ action: "retry", id: "m2" }))).status, 409);
  assert.equal((await POST(req({ action: "retry", id: "m3" }))).status, 409);
});
