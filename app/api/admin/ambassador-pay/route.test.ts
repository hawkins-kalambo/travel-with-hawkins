import assert from "node:assert/strict";
import test, { mock } from "node:test";

const R1 = "a0000000-1111-4111-8111-111111111111";
const R2 = "a0000000-1111-4111-8111-111111111112";
const AMB = "b0000000-1111-4111-8111-111111111111";
const REF = "c0000000-1111-4111-8111-111111111111";
let allowed: boolean;
let rows: Record<string, unknown[]>;
let changes: { table: string; change: Record<string, unknown>; filters: [string, unknown][] }[];
let logs: Record<string, unknown>[];
let told: Record<string, unknown>[];
let refreshed: string[];

mock.module("next/cache", { exports: { revalidatePath: (path: string) => { refreshed.push(path); } } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => (allowed ? { authorized: true, user: { id: "admin-1" } } : { authorized: false, error: "Admin access required" }) } });
mock.module("@/lib/communicationEngine", { exports: { publishCommunicationEvent: async (event: { payload: Record<string, unknown> }) => { told.push(event.payload); } } });
mock.module("@/lib/bookingPaymentStatus", { exports: { attachBookingPaymentStatus: async (list: unknown[]) => list } });
mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        const filters: [string, unknown][] = [];
        const chain: Record<string, unknown> = {
          insert: async (entry: Record<string, unknown>) => { logs.push(entry); return { error: null }; },
          update: (change: Record<string, unknown>) => { changes.push({ table, change, filters }); return chain; },
          maybeSingle: async () => ({ data: rows[table]?.[0] ?? null, error: null }),
          then: (resolve: (value: unknown) => void) => resolve({ data: rows[table] ?? [], error: null }),
        };
        for (const name of ["select", "order", "limit"]) chain[name] = () => chain;
        for (const name of ["eq", "in"]) chain[name] = (key: string, value: unknown) => { filters.push([key, value]); return chain; };
        return chain;
      },
    },
  },
});
const { GET, PATCH } = await import("./route.ts");
const call = (body: unknown) => new Request("https://example.com/api/admin/ambassador-pay", { method: "PATCH", body: JSON.stringify(body) }) as unknown as Parameters<typeof PATCH>[0];

test.beforeEach(() => {
  allowed = true;
  rows = {
    routes: [{ id: R1, fare: 45000, commission_amount: 1500, commission_type: "fixed" }, { id: R2, fare: 50000, commission_amount: 1500, commission_type: "fixed" }],
    settings: [{ id: "s1", booking_fee: 5000, referral_program: { minimum: 3 } }],
    referrals: [{ id: REF, booking_id: "TWH-1", commission_amount: 2500 }],
    ambassadors: [{ user_id: "u9" }],
  };
  changes = []; logs = []; told = []; refreshed = [];
});

test("only the team gets in", async () => {
  allowed = false;
  assert.equal((await GET(call({}))).status, 401);
  assert.equal((await PATCH(call({ action: "rate", routeIds: [R1], type: "fixed", amount: 1 }))).status, 401);
  assert.equal(changes.length, 0);
});

test("a new rate is saved on the trip itself, logged, and shown to people who apply", async () => {
  assert.equal((await PATCH(call({ action: "rate", routeIds: [R1, R2], type: "fixed", amount: 2000 }))).status, 200);
  assert.deepEqual(changes[0].change, { commission_type: "fixed", commission_amount: 2000 });
  assert.equal(changes[0].table, "routes");
  assert.equal(logs.length, 2);
  assert.deepEqual(logs[0].previous_value, { commission_type: "fixed", commission_amount: 1500 });
  assert.ok(refreshed.includes("/apply"));
});

test("a rate above the cheapest fare, or for a trip we don't have, is refused", async () => {
  assert.equal((await PATCH(call({ action: "rate", routeIds: [R1, R2], type: "fixed", amount: 46000 }))).status, 400);
  rows.routes = [];
  assert.equal((await PATCH(call({ action: "rate", routeIds: [R1], type: "fixed", amount: 1000 }))).status, 404);
  assert.equal(changes.length, 0);
});

test("the pay day keeps the other settings", async () => {
  assert.equal((await PATCH(call({ action: "payday", everyDays: 14, firstDay: "2027-01-08", how: "Airtel Money" }))).status, 200);
  assert.deepEqual(changes[0].change, { referral_program: { minimum: 3, pay: { everyDays: 14, firstDay: "2027-01-08", how: "Airtel Money" } } });
  assert.equal((await PATCH(call({ action: "payday", everyDays: 10 }))).status, 400);
  assert.equal((await PATCH(call({ action: "payday", everyDays: 14, firstDay: "Friday" }))).status, 400);
});

test("paying marks only this ambassador's approved bookings, and tells them once", async () => {
  assert.equal((await PATCH(call({ action: "pay", ambassadorId: AMB, referralIds: [REF] }))).status, 200);
  assert.equal(changes[0].change.commission_status, "paid");
  assert.ok(changes[0].change.paid_at);
  assert.deepEqual(changes[0].filters, [["id", [REF]], ["ambassador_id", AMB], ["commission_status", "approved"]]);
  assert.equal(told.length, 1);
  assert.equal(told[0].commission_amount, 2500);
});

test("a second tap pays nobody twice", async () => {
  rows.referrals = [];
  assert.equal((await PATCH(call({ action: "pay", ambassadorId: AMB, referralIds: [REF] }))).status, 409);
  assert.equal(told.length, 0);
});
