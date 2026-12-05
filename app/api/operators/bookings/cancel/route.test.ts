import assert from "node:assert/strict";
import test, { mock } from "node:test";

// D17: POST /api/operators/bookings/cancel — operator cancels one booking or
// a whole departure on their own routes.

let authResult: unknown;
let departureRow: Record<string, unknown> | null = null;
let bookingRows: Record<string, unknown>[] = [];
let updateCalls: { payload: Record<string, unknown>; filters: [string, string, unknown][] }[] = [];
let auditInserts: Record<string, unknown>[] = [];
let customerNotifications: { cancellationReason?: string }[] = [];
let adminNotifications: { refundsNeeded: { bookingId?: string }[] }[] = [];
let commissionReversals: string[][] = [];

mock.module("@/lib/operatorAuth", {
  exports: {
    requireOperatorUser: async () => authResult,
  },
});

// Side effects (SMS/email/commissions) are recorded, not performed.
mock.module("@/lib/bookingCancellation", {
  exports: {
    hasCustomerPayment: (booking: { bookingFeeStatus?: string; fareStatus?: string }) =>
      booking.bookingFeeStatus === "paid" || booking.fareStatus === "paid",
    notifyCustomerOfJourneyChange: async (args: { cancellationReason?: string }) => {
      customerNotifications.push(args);
    },
    notifyAdminOfOperatorCancellation: async (args: { refundsNeeded: { bookingId?: string }[] }) => {
      adminNotifications.push(args);
    },
    reverseCommissionsForCancelledBookings: async (ids: string[]) => {
      commissionReversals.push(ids);
      return { reversed: 0, needsManualReview: [] };
    },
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
        return Promise.resolve({ data: matched.map((row) => ({ ...row, ...payload })), error: null });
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
    maybeSingle: async () => ({ data: applyFilters()[0] ?? null, error: null }),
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

const { POST } = await import("./route.ts");

function makeRequest(body: Record<string, unknown>) {
  return new Request("https://example.com/api/operators/bookings/cancel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];
}

const managerOfA = { authorized: true, operatorId: "operator-A", staffRole: "manager", user: { id: "u-1" } };
const reason = "Bus broke down at the depot";

test.beforeEach(() => {
  departureRow = null;
  bookingRows = [];
  updateCalls = [];
  auditInserts = [];
  customerNotifications = [];
  adminNotifications = [];
  commissionReversals = [];
});

test("POST returns 401 when the caller is not authenticated", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  const res = await POST(makeRequest({ bookingId: "BK-1", reason }));
  assert.equal(res.status, 401);
  assert.equal(updateCalls.length, 0);
});

test("POST returns 403 when the caller's staff role lacks cancelBookings", async () => {
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  const res = await POST(makeRequest({ bookingId: "BK-1", reason }));
  assert.equal(res.status, 403);
  assert.equal(updateCalls.length, 0);
});

test("POST requires a 5-500 character reason and exactly one target", async () => {
  authResult = managerOfA;
  assert.equal((await POST(makeRequest({ bookingId: "BK-1", reason: "no" }))).status, 400);
  assert.equal((await POST(makeRequest({ bookingId: "BK-1" }))).status, 400);
  assert.equal((await POST(makeRequest({ reason }))).status, 400);
  assert.equal((await POST(makeRequest({ bookingId: "BK-1", departureId: "dep-1", reason }))).status, 400);
  assert.equal(updateCalls.length, 0);
});

test("POST returns 404 and changes nothing for another operator's booking", async () => {
  authResult = managerOfA;
  bookingRows = [{ booking_id: "BK-B1", operator_id: "operator-B", status: "Confirmed" }];
  const res = await POST(makeRequest({ bookingId: "BK-B1", reason }));
  assert.equal(res.status, 404);
  assert.equal(updateCalls.length, 0);
  assert.equal(auditInserts.length, 0);
  assert.equal(customerNotifications.length, 0);
});

test("POST returns 404 and changes nothing for another operator's departure", async () => {
  authResult = managerOfA;
  departureRow = { id: "dep-1", route: { operator_id: "operator-B" } };
  bookingRows = [{ booking_id: "BK-B1", operator_id: "operator-B", departure_id: "dep-1", status: "Confirmed" }];
  const res = await POST(makeRequest({ departureId: "dep-1", reason }));
  assert.equal(res.status, 404);
  assert.equal(updateCalls.length, 0);
});

test("POST cancels one paid booking: flags the refund, audits, notifies, reverses commissions", async () => {
  authResult = managerOfA;
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", status: "Confirmed", booking_fee_status: "paid", fare_status: "unpaid" },
  ];
  const res = await POST(makeRequest({ bookingId: "BK-1", reason }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.updatedCount, 1);
  assert.deepEqual(body.refundsNeeded, ["BK-1"]);

  assert.equal(updateCalls.length, 1);
  assert.deepEqual(updateCalls[0].payload, { status: "Cancelled" });
  assert.ok(updateCalls[0].filters.some(([op, col, val]) => op === "eq" && col === "operator_id" && val === "operator-A"));
  assert.ok(updateCalls[0].filters.some(([op, col, val]) => op === "in" && col === "status" && (val as string[]).includes("Confirmed")));

  assert.equal(auditInserts.length, 1);
  assert.equal(auditInserts[0].action, "operator_cancel_booking");
  assert.equal(auditInserts[0].operator_id, "operator-A");
  assert.equal((auditInserts[0].metadata as Record<string, unknown>).refundRequired, true);
  assert.equal((auditInserts[0].metadata as Record<string, unknown>).cancellationReason, reason);

  assert.equal(customerNotifications.length, 1);
  assert.equal(customerNotifications[0].cancellationReason, reason);
  assert.deepEqual(commissionReversals, [["BK-1"]]);
  assert.equal(adminNotifications.length, 1);
  assert.equal(adminNotifications[0].refundsNeeded.length, 1);
});

test("POST cancels a whole departure, skipping bookings already cancelled or expired", async () => {
  authResult = managerOfA;
  departureRow = { id: "dep-1", route: { operator_id: "operator-A" } };
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", departure_id: "dep-1", status: "Booked" },
    { booking_id: "BK-2", operator_id: "operator-A", departure_id: "dep-1", status: "Boarding" },
    { booking_id: "BK-3", operator_id: "operator-A", departure_id: "dep-1", status: "Cancelled" },
    { booking_id: "BK-4", operator_id: "operator-A", departure_id: "dep-1", status: "Expired" },
  ];
  const res = await POST(makeRequest({ departureId: "dep-1", reason }));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.updatedCount, 2);
  assert.deepEqual(body.refundsNeeded, []);
  const idFilter = updateCalls[0].filters.find(([op, col]) => op === "in" && col === "booking_id");
  assert.deepEqual(idFilter?.[2], ["BK-1", "BK-2"]);
  assert.equal(auditInserts.length, 2);
});

test("POST returns 409 and changes nothing once a bus has departed", async () => {
  authResult = managerOfA;
  departureRow = { id: "dep-1", route: { operator_id: "operator-A" } };
  bookingRows = [
    { booking_id: "BK-1", operator_id: "operator-A", departure_id: "dep-1", status: "Departed" },
    { booking_id: "BK-2", operator_id: "operator-A", departure_id: "dep-1", status: "Departed" },
  ];
  const res = await POST(makeRequest({ departureId: "dep-1", reason }));
  assert.equal(res.status, 409);
  assert.equal(updateCalls.length, 0);
  assert.equal(customerNotifications.length, 0);
});

test("POST returns 409 for a booking that is already cancelled", async () => {
  authResult = managerOfA;
  bookingRows = [{ booking_id: "BK-1", operator_id: "operator-A", status: "Cancelled" }];
  const res = await POST(makeRequest({ bookingId: "BK-1", reason }));
  assert.equal(res.status, 409);
  assert.equal(updateCalls.length, 0);
});
