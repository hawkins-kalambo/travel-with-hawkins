import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

let db: FakeDb;
const sms: { to: string; text: string }[] = [];
let operatorAuth: Record<string, unknown>;
let adminAuth: Record<string, unknown>;

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => operatorAuth } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => adminAuth } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/africasTalking", {
  exports: {
    sendAdminOperatorMessageAlertSms: async ({ operatorName, url }: { operatorName: string; url: string }) => {
      sms.push({ to: "admin", text: `${operatorName} ${url}` });
      return { attempted: true, success: true, outcome: "sent", status: "Success" };
    },
    sendOperatorMessageAlertSms: async ({ phone, url }: { phone: string; url: string }) => {
      sms.push({ to: phone, text: url });
      return { attempted: true, success: true, outcome: "sent", status: "Success" };
    },
  },
});

const operatorRoute = await import("./route.ts");
const adminList = await import("../../admin/operator-messages/route.ts");
const adminThread = await import("../../admin/operator-messages/[operatorId]/route.ts");
const { recordSystemMessage, shouldAlert, parseSubject } = await import("../../../../lib/operatorMessages.ts");

const OP = "11111111-1111-4111-8111-111111111111";
const tick = () => new Promise((r) => setTimeout(r, 5));
const params = { params: Promise.resolve({ operatorId: OP }) };

function req(url: string, method = "GET", body?: unknown) {
  const request = new Request(`https://example.com${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }) as Request & { nextUrl: URL };
  request.nextUrl = new URL(request.url);
  return request as never;
}

beforeEach(() => {
  sms.length = 0;
  db = createFakeDb({
    operators: [{ id: OP, display_name: "Chigwanya Shutter", contact_phone: "0991234567", contact_name: "Chikondi", status: "active", application_status: "approved" }],
    profiles: [
      { id: "staff-1", full_name: "Chikondi Phiri", email: "c@cs.mw", role: "operator_staff" },
      { id: "admin-1", full_name: "Hawkins Kalambo", email: "h@twh.mw", role: "super_admin" },
    ],
    operator_conversations: [],
    operator_messages: [],
  });
  operatorAuth = { authorized: true, operatorId: OP, staffRole: "owner", user: { id: "staff-1" } };
  adminAuth = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
});

test("an operator writes; the admin is texted once, not for every message", async () => {
  const res = await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "When will my route be approved?", subject: { kind: "route", id: "r1", label: "Karonga to Mzuzu City" } }));
  assert.equal(res.status, 200);
  assert.equal(db.tables.operator_messages[0].sender_name, "Chikondi Phiri");
  assert.equal(db.tables.operator_messages[0].subject_label, "Karonga to Mzuzu City");
  assert.equal(sms.length, 1);
  assert.match(sms[0].text, /Chigwanya Shutter .*\/admin\/operator-messages\?operator=/);

  await tick();
  await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "Also, can I add a stop?" }));
  assert.equal(sms.length, 1, "no second SMS before the admin has read the first");

  const list = await (await adminList.GET(req("/api/admin/operator-messages"))).json();
  assert.equal(list.unreadTotal, 2);
  assert.equal(list.conversations[0].unread, 2);
  assert.equal(list.conversations[0].preview, "Also, can I add a stop?");
});

test("the admin replies; an operator who isn't in the portal gets an SMS, then reads it", async () => {
  await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "Hello" }));
  await tick();
  // The admin opens the conversation: read, and now "looking".
  const thread = await (await adminThread.GET(req(`/api/admin/operator-messages/${OP}`), params)).json();
  assert.equal(thread.messages.length, 1);
  assert.equal((await (await adminList.GET(req("/api/admin/operator-messages?peek=1"))).json()).unreadTotal, 0);

  // Make the operator look away from the portal for a while.
  db.tables.operator_conversations[0].operator_last_seen_at = new Date(Date.now() - 20 * 60_000).toISOString();
  await tick();
  await adminThread.POST(req(`/api/admin/operator-messages/${OP}`, "POST", { body: "Approved this morning." }), params);
  assert.equal(db.tables.operator_messages[1].sender_name, "Hawkins, Travel with Hawkins");
  assert.equal(sms.at(-1)?.to, "0991234567");
  assert.match(sms.at(-1)!.text, /\/operator#messages$/);

  const peek = await (await operatorRoute.GET(req("/api/operators/messages?peek=1"))).json();
  assert.equal(peek.unread, 1);
  const read = await (await operatorRoute.GET(req("/api/operators/messages"))).json();
  assert.deepEqual(read.messages.map((m: { senderKind: string }) => m.senderKind), ["operator", "admin"]);
  await tick();
  assert.equal((await (await operatorRoute.GET(req("/api/operators/messages?peek=1"))).json()).unread, 0);
});

test("no SMS to someone who has the page open", async () => {
  await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "Hello" }));
  const before = sms.length;
  await operatorRoute.GET(req("/api/operators/messages?peek=1")); // portal open
  await tick();
  await adminThread.POST(req(`/api/admin/operator-messages/${OP}`, "POST", { body: "Hi" }), params);
  assert.equal(sms.length, before);
});

test("approvals are written into the conversation without an SMS", async () => {
  await recordSystemMessage(OP, "Karonga to Mzuzu City approved and on sale.", { kind: "route", id: "r1", label: "Karonga to Mzuzu City" });
  assert.equal(sms.length, 0);
  assert.equal(db.tables.operator_messages[0].sender_kind, "system");
  assert.equal((await (await operatorRoute.GET(req("/api/operators/messages?peek=1"))).json()).unread, 1);
  // System entries don't count as unread for the admin team.
  assert.equal((await (await adminList.GET(req("/api/admin/operator-messages?peek=1"))).json()).unreadTotal, 0);
});

test("assign and resolve; a new question from the operator reopens it", async () => {
  await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "Hello" }));
  assert.equal((await adminThread.PATCH(req(`/api/admin/operator-messages/${OP}`, "PATCH", { assignedAdminId: "22222222-2222-4222-8222-222222222222", resolved: true }), params)).status, 200);
  assert.ok(db.tables.operator_conversations[0].resolved_at);
  await tick();
  await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "One more thing" }));
  assert.equal(db.tables.operator_conversations[0].resolved_at, null);
  assert.equal(db.tables.operator_conversations[0].assigned_admin_id, "22222222-2222-4222-8222-222222222222");
});

test("empty and oversized messages are refused; odd subjects are dropped", async () => {
  assert.equal((await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "   " }))).status, 400);
  assert.equal((await operatorRoute.POST(req("/api/operators/messages", "POST", { body: "x".repeat(4001) }))).status, 400);
  assert.equal(parseSubject({ kind: "password", id: "1", label: "x" }), null);
  assert.deepEqual(parseSubject({ kind: "vehicle", id: " v1 ", label: "KA 1234" }), { kind: "vehicle", id: "v1", label: "KA 1234" });
  assert.equal((await adminThread.GET(req("/api/admin/operator-messages/not-a-uuid"), { params: Promise.resolve({ operatorId: "not-a-uuid" }) })).status, 404);
});

test("alert timing rules", () => {
  const now = Date.parse("2026-12-21T10:00:00Z");
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  assert.equal(shouldAlert(ago(1), null, null, now), false, "looking at the page");
  assert.equal(shouldAlert(ago(10), null, null, now), true, "away, never texted");
  assert.equal(shouldAlert(null, ago(30), ago(60), now), false, "texted, not read since");
  assert.equal(shouldAlert(null, ago(30), ago(10), now), true, "read since the last text");
  assert.equal(shouldAlert(null, ago(200), null, now), true, "three hours since the last text");
});
