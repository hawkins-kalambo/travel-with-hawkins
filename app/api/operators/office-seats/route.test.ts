import assert from "node:assert/strict";
import test, { mock } from "node:test";

const TRIP = "d0000000-1111-4111-8111-111111111111";
const STOP = "a0000000-1111-4111-8111-111111111111";
let auth: unknown;
let answer: { data: unknown; error: unknown };
let stopFound: boolean;
let deleted: unknown[];
let rpcs: Record<string, unknown>[];
let filters: [string, unknown][];
let logs: Record<string, unknown>[];

mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => auth } });
mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      rpc: async (_name: string, args: Record<string, unknown>) => { rpcs.push(args); return answer; },
      from: (table: string) => {
        const chain: Record<string, unknown> = {
          insert: async (entry: Record<string, unknown>) => { logs.push(entry); return { error: null }; },
          maybeSingle: async () => ({ data: table === "route_departures" ? { route_id: "r1" } : stopFound ? { id: STOP } : null }),
          then: (resolve: (v: unknown) => void) => resolve({ data: deleted, error: null }),
        };
        for (const name of ["select", "delete"]) chain[name] = () => chain;
        for (const name of ["eq", "in", "is"]) chain[name] = (key: string, value: unknown) => { filters.push([key, value]); return chain; };
        return chain;
      },
    },
  },
});
const { POST, DELETE } = await import("./route.ts");
const call = (method: string, body: unknown) => new Request("https://example.com/api/operators/office-seats", { method, body: JSON.stringify(body) }) as unknown as Parameters<typeof POST>[0];
const as = (staffRole: string) => ({ authorized: true, operatorId: "op-1", staffRole, user: { id: "u1" } });
const person = { departureId: TRIP, kind: "sold", seats: ["4"], name: "Mary Banda", toPay: 5000 };

test.beforeEach(() => {
  auth = as("booking_agent");
  answer = { data: [{ outcome: "held", reason: null, seat_labels: ["4"] }], error: null };
  stopFound = true;
  deleted = [{ id: "s1", seat_label: "4", kind: "sold", sale_code: "OF-AAAAAAAA" }];
  rpcs = [];
  filters = [];
  logs = [];
});

test("staff without a selling job can't change seats", async () => {
  for (const role of ["driver", "finance_officer"]) {
    auth = as(role);
    assert.equal((await POST(call("POST", person))).status, 403);
    assert.equal((await DELETE(call("DELETE", { departureId: TRIP, ids: ["s1"] }))).status, 403);
  }
  auth = { authorized: false, error: "Authentication required", status: 401 };
  assert.equal((await POST(call("POST", person))).status, 401);
  assert.equal(rpcs.length, 0);
});

test("a person gets the seat, under the caller's own company, and the log holds no name", async () => {
  const response = await POST(call("POST", { ...person, operatorId: "someone-else" }));
  assert.equal(response.status, 200);
  assert.equal(rpcs[0].p_operator_id, "op-1");
  assert.deepEqual([rpcs[0].p_kind, rpcs[0].p_seat_labels, rpcs[0].p_name, rpcs[0].p_to_pay], ["sold", ["4"], "Mary Banda", 5000]);
  assert.match(String(rpcs[0].p_sale_code), /^OF-/);
  assert.ok(!JSON.stringify(logs).includes("Mary"));
});

test("a seat booked online a moment earlier is refused with its number", async () => {
  answer = { data: [{ outcome: "rejected", reason: "seat_taken", seat_labels: ["4"] }], error: null };
  const response = await POST(call("POST", person));
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Seat 4 was just taken/);
  assert.equal(logs.length, 0);
});

test("the boarding stop must be on this trip's route", async () => {
  stopFound = false;
  assert.equal((await POST(call("POST", { ...person, boardingStopId: STOP }))).status, 400);
  assert.equal(rpcs.length, 0);
});

test("giving back touches only the caller's own seats, never someone on board", async () => {
  assert.equal((await DELETE(call("DELETE", { departureId: TRIP, ids: ["s1"] }))).status, 200);
  assert.ok(filters.some(([k, v]) => k === "operator_id" && v === "op-1"));
  assert.ok(filters.some(([k, v]) => k === "boarded_at" && v === null));
  deleted = [];
  assert.equal((await DELETE(call("DELETE", { departureId: TRIP, ids: ["s1"] }))).status, 409);
});
