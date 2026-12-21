import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../../test/support/fakeSupabase.ts";

let db: FakeDb;
const messages: Record<string, unknown>[] = [];
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => ({ authorized: true, user: { id: "admin-1" }, role: "super_admin" }) } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/operatorMessages", { exports: { postMessage: async (m: Record<string, unknown>) => { messages.push(m); return m; } } });
mock.module("@/lib/operatorEarnings", { exports: { loadAllBalances: async () => new Map([["11111111-1111-4111-8111-111111111111", { due: 90000, earned: 135000, paidOut: 45000, lastPayoutAt: "2026-12-16T10:00:00Z" }]]), loadOperatorEarnings: async () => null } });

const { GET, POST } = await import("./route.ts");
const OP = "11111111-1111-4111-8111-111111111111";
const post = (body: Record<string, unknown>) => POST(new Request("https://x/api/admin/payouts", { method: "POST", body: JSON.stringify(body) }) as never);

beforeEach(() => {
  messages.length = 0;
  db = createFakeDb({ operators: [{ id: OP, display_name: "Chigwanya Shutter", status: "active" }], operator_payouts: [], audit_logs: [] });
});

test("recording a payout saves it, logs it and tells the operator", async () => {
  const res = await post({ operatorId: OP, amount: 90000, method: "airtel_money", reference: "AM98765" });
  assert.equal(res.status, 200);
  assert.equal(db.tables.operator_payouts[0].amount, 90000);
  assert.equal(db.tables.operator_payouts[0].recorded_by, "admin-1");
  assert.equal(db.tables.audit_logs[0].action, "record_operator_payout");
  assert.match(String(messages[0].body), /MWK 90,000 by Airtel Money, reference AM98765/);
  assert.equal(messages[0].alert, true);
});

test("bad payouts are refused", async () => {
  assert.equal((await post({ operatorId: OP, amount: 0, method: "airtel_money", reference: "AM1" })).status, 400);
  assert.equal((await post({ operatorId: OP, amount: 1000, method: "bitcoin", reference: "AM1" })).status, 400);
  assert.equal((await post({ operatorId: OP, amount: 1000, method: "airtel_money", reference: "" })).status, 400);
  assert.equal((await post({ operatorId: OP, amount: 1000, method: "airtel_money", reference: "AM1", paidAt: "2099-01-01" })).status, 400);
  assert.equal((await post({ operatorId: "22222222-2222-4222-8222-222222222222", amount: 1000, method: "airtel_money", reference: "AM1" })).status, 404);
  assert.equal(messages.length, 0);
});

test("the list shows what each operator is owed", async () => {
  const r = new Request("https://x/api/admin/payouts") as Request & { nextUrl: URL };
  r.nextUrl = new URL(r.url);
  const body = await (await GET(r as never)).json();
  assert.deepEqual(body.operators[0], { id: OP, name: "Chigwanya Shutter", status: "active", due: 90000, earned: 135000, paidOut: 45000, lastPayoutAt: "2026-12-16T10:00:00Z" });
});
