import assert from "node:assert/strict";
import test, { mock } from "node:test";

// E4/E5/D6: GET /api/cron/document-expiry — the daily sweep.

type TableRow = Record<string, unknown>;
let tables: Record<string, TableRow[]> = {};
let auditInserts: TableRow[] = [];
let operatorNotices: { operatorId: string; notices: { state: string; subjectLabel: string }[] }[] = [];
let adminSummaries: { holds: { vehicles: number; drivers: number } }[] = [];

process.env.CRON_SECRET = "test-secret";

mock.module("@/lib/operatorNotifications", {
  exports: {
    notifyOperatorOfDocumentExpiry: async (operatorId: string, notices: { state: string; subjectLabel: string }[]) => {
      operatorNotices.push({ operatorId, notices });
    },
    notifyAdminOfDocumentExpiry: async (_summary: unknown, holds: { vehicles: number; drivers: number }) => {
      adminSummaries.push({ holds });
    },
  },
});

mock.module("@/lib/logger", {
  exports: { logError: () => {}, logInfo: () => {}, logWarn: () => {} },
});

// A tiny in-memory query builder supporting what the route uses:
// select / in / eq / update(...).select().
function makeBuilder(table: string) {
  const filters: [string, string, unknown][] = [];
  let payload: TableRow | null = null;
  const matches = () =>
    (tables[table] ?? []).filter((row) =>
      filters.every(([op, col, val]) => (op === "eq" ? row[col] === val : (val as unknown[]).includes(row[col])))
    );
  const builder = {
    select: () => {
      if (payload) {
        const rows = matches();
        for (const row of rows) Object.assign(row, payload);
        return Promise.resolve({ data: rows.map((row) => ({ ...row })), error: null });
      }
      return builder;
    },
    update: (value: TableRow) => {
      payload = value;
      return builder;
    },
    insert: async (row: TableRow) => {
      if (table === "audit_logs") auditInserts.push(row);
      return { error: null };
    },
    eq: (col: string, val: unknown) => {
      filters.push(["eq", col, val]);
      return builder;
    },
    in: (col: string, val: unknown[]) => {
      filters.push(["in", col, val]);
      return builder;
    },
    then: (resolve: (value: { data: TableRow[]; error: null }) => void) => resolve({ data: matches().map((r) => ({ ...r })), error: null }),
  };
  return builder;
}

mock.module("@/lib/supabaseAdmin", {
  exports: { supabaseAdmin: { from: (table: string) => makeBuilder(table) } },
});

const { GET } = await import("./route.ts");

function makeRequest(token?: string) {
  return new Request("https://example.com/api/cron/document-expiry", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  }) as unknown as Parameters<typeof GET>[0];
}

function isoDaysFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

test.beforeEach(() => {
  auditInserts = [];
  operatorNotices = [];
  adminSummaries = [];
  tables = {
    operator_documents: [],
    vehicles: [],
    drivers: [],
    operators: [{ id: "op-A", display_name: "Op A" }],
  };
});

test("GET returns 401 without the cron secret and changes nothing", async () => {
  tables.operator_documents = [
    { id: "d1", operator_id: "op-A", subject_type: "vehicle", subject_id: "v1", document_type: "insurance", status: "verified", expires_at: isoDaysFromNow(-1), created_at: isoDaysFromNow(-400) },
  ];
  assert.equal((await GET(makeRequest())).status, 401);
  assert.equal((await GET(makeRequest("wrong"))).status, 401);
  assert.equal(tables.operator_documents[0].status, "verified");
});

test("GET expires a lapsed vehicle document, holds the vehicle, audits and notifies", async () => {
  tables.operator_documents = [
    { id: "d1", operator_id: "op-A", subject_type: "vehicle", subject_id: "v1", document_type: "insurance", status: "expiring", expires_at: isoDaysFromNow(-1), created_at: isoDaysFromNow(-400) },
    { id: "d2", operator_id: "op-A", subject_type: "driver", subject_id: "dr1", document_type: "drivers_license", status: "verified", expires_at: isoDaysFromNow(10), created_at: isoDaysFromNow(-400) },
  ];
  tables.vehicles = [{ id: "v1", operator_id: "op-A", status: "active", registration_number: "MZ 1234" }];
  tables.drivers = [{ id: "dr1", operator_id: "op-A", status: "verified", full_name: "Jane Banda" }];

  const res = await GET(makeRequest("test-secret"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.expired, 1);
  assert.equal(body.expiring, 1);
  assert.equal(body.vehiclesHeld, 1);
  assert.equal(body.driversHeld, 0);

  assert.equal(tables.operator_documents[0].status, "expired");
  assert.equal(tables.operator_documents[1].status, "expiring");
  assert.equal(tables.vehicles[0].status, "expired_documents");
  // The driver's licence is only expiring, so the driver stays verified.
  assert.equal(tables.drivers[0].status, "verified");

  const actions = auditInserts.map((row) => row.action).sort();
  assert.deepEqual(actions, ["document_expired", "document_expiring", "hold_vehicle_expired_documents"]);
  assert.ok(auditInserts.every((row) => row.actor_role === "system" && row.operator_id === "op-A"));

  assert.equal(operatorNotices.length, 1);
  assert.equal(operatorNotices[0].operatorId, "op-A");
  assert.deepEqual(operatorNotices[0].notices.map((n) => `${n.state}:${n.subjectLabel}`).sort(), [
    "expired:Vehicle MZ 1234",
    "expiring:Driver Jane Banda",
  ]);
  assert.deepEqual(adminSummaries[0].holds, { vehicles: 1, drivers: 0 });
});

test("GET marks an old document replaced (no hold) when a newer valid copy is verified", async () => {
  tables.operator_documents = [
    { id: "old", operator_id: "op-A", subject_type: "vehicle", subject_id: "v1", document_type: "insurance", status: "expiring", expires_at: isoDaysFromNow(-1), created_at: isoDaysFromNow(-400) },
    { id: "new", operator_id: "op-A", subject_type: "vehicle", subject_id: "v1", document_type: "insurance", status: "verified", expires_at: isoDaysFromNow(365), created_at: isoDaysFromNow(-5) },
  ];
  tables.vehicles = [{ id: "v1", operator_id: "op-A", status: "active", registration_number: "MZ 1234" }];

  const body = await (await GET(makeRequest("test-secret"))).json();
  assert.equal(body.replaced, 1);
  assert.equal(body.expired, 0);
  assert.equal(tables.operator_documents[0].status, "replaced");
  assert.equal(tables.vehicles[0].status, "active");
  assert.equal(operatorNotices.length, 0);
});

test("GET never auto-pauses an operator for an expired business-level document", async () => {
  tables.operator_documents = [
    { id: "biz", operator_id: "op-A", subject_type: "operator", subject_id: "op-A", document_type: "tax_clearance", status: "verified", expires_at: isoDaysFromNow(-2), created_at: isoDaysFromNow(-400) },
  ];
  tables.operators = [{ id: "op-A", display_name: "Op A", status: "active" }];

  const body = await (await GET(makeRequest("test-secret"))).json();
  assert.equal(body.expired, 1);
  assert.equal(tables.operators[0].status, "active");
  assert.equal(operatorNotices[0].notices[0].subjectLabel, "Business");
});
