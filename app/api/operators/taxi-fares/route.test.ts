import assert from "node:assert/strict";
import test, { mock } from "node:test";

let authResult: unknown;

mock.module("@/lib/operatorAuth", {
  exports: {
    requireOperatorUser: async () => authResult,
  },
});

let approvalStatus: string | null = "approved";
let vehicleRow: Record<string, unknown> | null = null;
let inserted: Record<string, unknown> | null = null;

function chain(table: string) {
  const self: Record<string, unknown> = {
    select() { return self; },
    eq() { return self; },
    order() { return self; },
    maybeSingle: async () => {
      if (table === "service_approvals") return { data: approvalStatus ? { status: approvalStatus } : null, error: null };
      if (table === "vehicles") return { data: vehicleRow, error: null };
      return { data: null, error: null };
    },
    insert(row: Record<string, unknown>) { inserted = row; return self; },
    single: async () => ({ data: { id: "fare-1", ...inserted }, error: null }),
  };
  return self;
}

mock.module("@/lib/supabaseAdmin", {
  exports: { supabaseAdmin: { from: (table: string) => chain(table) } },
});

const OPERATOR = { authorized: true, user: { id: "u1" }, operatorId: "op-1", staffRole: "owner" };

const { GET, POST } = await import("./route.ts");

function makeGetRequest() {
  return new Request("https://example.com/api/operators/taxi-fares") as unknown as Parameters<typeof GET>[0];
}

function makePostRequest(body: Record<string, unknown>) {
  return new Request("https://example.com/api/operators/taxi-fares", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];
}

test("GET returns 401 when the caller is not authenticated", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  const res = await GET(makeGetRequest());
  assert.equal(res.status, 401);
});

test("POST returns 403 when the caller's staff role lacks manageRoutes", async () => {
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  const res = await POST(makePostRequest({ originLabel: "A", destinationLabel: "B", fare: 5000 }));
  assert.equal(res.status, 403);
});

test("POST adds an airport pickup with the standard airport name and the vehicle", async () => {
  authResult = OPERATOR;
  approvalStatus = "approved";
  vehicleRow = { id: "veh-1", status: "active", capacity: 7 };
  inserted = null;
  const res = await POST(makePostRequest({
    tripKind: "airport_pickup", originCode: "LLW", destinationLabel: "Sunbird Capital Hotel",
    fare: 60000, vehicleId: "veh-1", maxPassengers: 6, maxBags: 8,
  }));
  assert.equal(res.status, 200);
  assert.equal((inserted as Record<string, unknown> | null)?.origin_label, "Kamuzu International Airport (LLW)");
  assert.equal((inserted as Record<string, unknown> | null)?.trip_kind, "airport_pickup");
  assert.equal((inserted as Record<string, unknown> | null)?.vehicle_id, "veh-1");
  assert.equal((inserted as Record<string, unknown> | null)?.operator_id, "op-1");
});

test("POST refuses more passengers than the vehicle seats, an unverified vehicle, and a bad trip", async () => {
  authResult = OPERATOR;
  approvalStatus = "approved";
  vehicleRow = { id: "veh-1", status: "active", capacity: 4 };
  inserted = null;
  const tooMany = await POST(makePostRequest({ tripKind: "airport_pickup", originCode: "LLW", destinationLabel: "Hotel", fare: 1, vehicleId: "veh-1", maxPassengers: 6 }));
  assert.equal(tooMany.status, 400);

  vehicleRow = { id: "veh-1", status: "pending_review", capacity: 7 };
  const unverified = await POST(makePostRequest({ tripKind: "airport_pickup", originCode: "LLW", destinationLabel: "Hotel", fare: 1, vehicleId: "veh-1", maxPassengers: 4 }));
  assert.equal(unverified.status, 409);

  const badTrip = await POST(makePostRequest({ tripKind: "airport_pickup", originLabel: "Lilongwe", destinationLabel: "Hotel", fare: 1, maxPassengers: 4 }));
  assert.equal(badTrip.status, 400);
  assert.equal(inserted, null);
});

test("POST is refused until the taxi & transfer service is approved", async () => {
  authResult = OPERATOR;
  approvalStatus = "pending";
  const res = await POST(makePostRequest({ originLabel: "A", destinationLabel: "B", fare: 5000 }));
  assert.equal(res.status, 403);
});
