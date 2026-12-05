import assert from "node:assert/strict";
import test, { mock } from "node:test";

// D10: PATCH /api/operators/departures/[id] — stop/reopen sales, cancel.

let authResult: unknown;
let ownership: "ok" | "not_found" | "error" = "ok";
let departureRow: Record<string, unknown> | null = null;
let bookingRows: Record<string, unknown>[] = [];
let updates: Record<string, unknown>[] = [];

mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => authResult } });
mock.module("@/lib/operatorDepartures", { exports: { checkDepartureOwnership: async () => ownership } });
mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        if (table === "audit_logs") return { insert: async () => ({ error: null }) };
        let updating = false;
        const b: Record<string, unknown> = {
          select: () => b,
          eq: () => b,
          update: (payload: Record<string, unknown>) => {
            updating = true;
            updates.push(payload);
            return b;
          },
          maybeSingle: async () => ({ data: updating ? { id: "dep-1", ...updates[updates.length - 1] } : departureRow, error: null }),
          then: (resolve: (value: { data: unknown; error: null }) => void) => resolve({ data: bookingRows, error: null }),
        };
        return b;
      },
    },
  },
});

const { PATCH } = await import("./route.ts");
const ctx = { params: Promise.resolve({ id: "dep-1" }) };
const patch = (action: string) => PATCH(new Request("https://example.com/x", { method: "PATCH", body: JSON.stringify({ action }) }) as never, ctx);
const managerA = { authorized: true, operatorId: "op-A", staffRole: "manager", user: { id: "u-1" } };

test.beforeEach(() => {
  ownership = "ok";
  departureRow = { id: "dep-1", status: "published" };
  bookingRows = [];
  updates = [];
});

test("another operator's trip is 404", async () => {
  authResult = managerA;
  ownership = "not_found";
  assert.equal((await patch("stop")).status, 404);
  assert.equal(updates.length, 0);
});

test("stop sales on an open trip", async () => {
  authResult = managerA;
  const res = await patch("stop");
  assert.equal(res.status, 200);
  assert.deepEqual(updates[0], { status: "closed" });
});

test("can't cancel while passengers hold seats", async () => {
  authResult = managerA;
  bookingRows = [{ seats: 2, status: "Confirmed", booking_fee_status: "paid", booking_expires_at: null }];
  assert.equal((await patch("cancel")).status, 409);
  assert.equal(updates.length, 0);
});

test("cancels an empty trip", async () => {
  authResult = managerA;
  bookingRows = [{ seats: 2, status: "Cancelled", booking_fee_status: "unpaid", booking_expires_at: null }];
  const res = await patch("cancel");
  assert.equal(res.status, 200);
  assert.deepEqual(updates[0], { status: "cancelled" });
});

test("unknown action is 400", async () => {
  authResult = managerA;
  assert.equal((await patch("delete")).status, 400);
});
