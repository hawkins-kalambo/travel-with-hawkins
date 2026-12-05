import assert from "node:assert/strict";
import test, { mock } from "node:test";

// D16: PATCH /api/operators/manifest — operator boarding / journey-status
// actions (Boarding, Departed, Arrived) on one of the operator's own
// departures.

let authResult: unknown;
let departureRow: Record<string, unknown> | null = null;
let bookingRows: Record<string, unknown>[] = [];
let updateCalls: { payload: Record<string, unknown>; filters: [string, string, unknown][] }[] = [];
let auditInserts: Record<string, unknown>[] = [];

mock.module("@/lib/operatorAuth", {
  exports: {
    requireOperatorUser: async () => authResult,
  },
});

function makeDepartureBuilder() {
  const result = { data: departureRow, error: null };
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: async () => result,
  };
  return builder;
}

function makeBookingsBuilder() {
  const filters: [string, string, unknown][] = [];
  let payload: Record<string, unknown> | null = null;

  // Applies the recorded .eq()/.in() filters to bookingRows, the way the
  // real database would, so the isolation and race guards are exercised.
  const applyFilters = () =>
    bookingRows.filter((row) =>
      filters.every(([op, column, value]) =>
        op === "eq" ? row[column] === value : (value as unknown[]).includes(row[column])
      )
    );

  const builder = {
    select: () => {
      if (payload) {
        const matched = applyFilters();
        updateCalls.push({ payload, filters: [...filters] });
        const updated = matched.map((row) => ({ ...row, ...payload }));
        return Promise.resolve({ data: updated, error: null });
      }
      return builder;
    },
    update: (value: Record<string, unknown>) => {
      payload = value;
      return builder;
    },
    eq: (column: string, value: unknown) => {
      filters.push(["eq", column, value]);
      return builder;
    },
    in: (column: string, value: unknown[]) => {
      filters.push(["in", column, value]);
      return builder;
    },
    then: (resolve: (value: { data: Record<string, unknown>[]; error: null }) => void) =>
      resolve({ data: applyFilters(), error: null }),
  };
  return builder;
}

mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        if (table === "route_departures") return makeDepartureBuilder();
        if (table === "audit_logs") {
          return {
            insert: async (row: Record<string, unknown>) => {
              auditInserts.push(row);
              return { error: null };
            },
          };
        }
        return makeBookingsBuilder();
      },
    },
  },
});

const { PATCH } = await import("./route.ts");

function makeRequest(body: Record<string, unknown>) {
  return new Request("https://example.com/api/operators/manifest", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof PATCH>[0];
}

const ownerOfA = { authorized: true, operatorId: "operator-A", staffRole: "dispatcher", user: { id: "u-1" } };

function departureOwnedBy(operatorId: string) {
  return {
    id: "dep-1",
    route: { operator_id: operatorId },
  };
}

test.beforeEach(() => {
  departureRow = null;
  bookingRows = [];
  updateCalls = [];
  auditInserts = [];
});

test("PATCH returns 401 when the caller is not authenticated", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  const res = await PATCH(makeRequest({ departureId: "dep-1", status: "Boarding" }));
  assert.equal(res.status, 401);
  assert.equal(updateCalls.length, 0);
});

test("PATCH returns 403 when the caller's staff role lacks manageBoarding", async () => {
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  const res = await PATCH(makeRequest({ departureId: "dep-1", status: "Boarding" }));
  assert.equal(res.status, 403);
  assert.equal(updateCalls.length, 0);
});

test("PATCH returns 404 and changes nothing when the departure belongs to a different operator", async () => {
  authResult = ownerOfA;
  departureRow = departureOwnedBy("operator-B");
  bookingRows = [
    { booking_id: "BK-B1", operator_id: "operator-B", departure_id: "dep-1", seats: 1, status: "Confirmed" },
  ];
  const res = await PATCH(makeRequest({ departureId: "dep-1", status: "Boarding" }));
  assert.equal(res.status, 404);
  assert.equal(updateCalls.length, 0);
  assert.equal(auditInserts.length, 0);
  assert.equal(bookingRows[0].status, "Confirmed");
});

test("PATCH rejects statuses operators may not set (Cancelled, Completed, Expired)", async () => {
  authResult = ownerOfA;
  departureRow = departureOwnedBy("operator-A");
  for (const status of ["Cancelled", "Completed", "Expired", "nonsense"]) {
    const res = await PATCH(makeRequest({ departureId: "dep-1", status }));
    assert.equal(res.status, 400, `${status} should be rejected`);
  }
  assert.equal(updateCalls.length, 0);
});

test("PATCH moves active passengers Confirmed -> Boarding, skips cancelled ones, and audits each change", async () => {
  authResult = ownerOfA;
  departureRow = departureOwnedBy("operator-A");
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", departure_id: "dep-1", seats: 2, status: "Confirmed" },
    { booking_id: "BK-2", operator_id: "operator-A", departure_id: "dep-1", seats: 1, status: "Confirmed" },
    { booking_id: "BK-3", operator_id: "operator-A", departure_id: "dep-1", seats: 1, status: "Cancelled" },
  ];
  const res = await PATCH(makeRequest({ departureId: "dep-1", status: "Boarding" }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.updatedCount, 2);

  assert.equal(updateCalls.length, 1);
  const call = updateCalls[0];
  assert.deepEqual(call.payload, { status: "Boarding" });
  // The write is scoped to the caller's own operator and this departure,
  // and only to rows still in the status that was validated.
  assert.ok(call.filters.some(([op, col, val]) => op === "eq" && col === "operator_id" && val === "operator-A"));
  assert.ok(call.filters.some(([op, col, val]) => op === "eq" && col === "departure_id" && val === "dep-1"));
  assert.ok(call.filters.some(([op, col, val]) => op === "in" && col === "booking_id" && !(val as string[]).includes("BK-3")));
  assert.ok(call.filters.some(([op, col, val]) => op === "in" && col === "status" && (val as string[]).includes("Confirmed")));

  assert.equal(auditInserts.length, 2);
  for (const entry of auditInserts) {
    assert.equal(entry.action, "operator_update_journey_status");
    assert.equal(entry.entity_type, "booking");
    assert.equal(entry.operator_id, "operator-A");
    assert.equal(entry.actor_user_id, "u-1");
    assert.deepEqual(entry.previous_value, { status: "Confirmed" });
    assert.deepEqual(entry.new_value, { status: "Boarding" });
  }
});

test("PATCH returns 409 and changes nothing when any active passenger can't make the move", async () => {
  authResult = ownerOfA;
  departureRow = departureOwnedBy("operator-A");
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", departure_id: "dep-1", seats: 2, status: "Confirmed" },
    // Unpaid hold: Booked -> Boarding is not an allowed transition.
    { booking_id: "BK-2", operator_id: "operator-A", departure_id: "dep-1", seats: 1, status: "Booked" },
  ];
  const res = await PATCH(makeRequest({ departureId: "dep-1", status: "Boarding" }));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.deepEqual(body.details, [{ bookingId: "BK-2", currentStatus: "Booked" }]);
  assert.equal(updateCalls.length, 0);
  assert.equal(auditInserts.length, 0);
});

test("PATCH rejects skipping a step (Confirmed -> Arrived)", async () => {
  authResult = ownerOfA;
  departureRow = departureOwnedBy("operator-A");
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", departure_id: "dep-1", seats: 2, status: "Confirmed" },
  ];
  const res = await PATCH(makeRequest({ departureId: "dep-1", status: "Arrived" }));
  assert.equal(res.status, 409);
  assert.equal(updateCalls.length, 0);
});
