import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Bus choice part 2 (D9): POST /api/operators/departures — schedule a bus.

let authResult: unknown;
let routeRow: Record<string, unknown> | null = null;
let vehicleRow: Record<string, unknown> | null = null;
let sameTimeTrips: Record<string, unknown>[] = [];
let clash: Record<string, unknown>[] = [];
let insertError: { code?: string } | null = null;
let inserted: { table: string; row: Record<string, unknown> }[] = [];
let deletedDepartures = 0;

mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => authResult } });

function builder(table: string) {
  const filters: Record<string, unknown> = {};
  let mode: "select" | "insert" | "delete" = "select";
  const b: Record<string, unknown> = {
    select: () => b,
    eq: (col: string, val: unknown) => {
      filters[col] = val;
      return b;
    },
    neq: () => b,
    in: () => b,
    limit: () => b,
    order: () => b,
    gte: () => b,
    insert: (row: Record<string, unknown>) => {
      mode = "insert";
      inserted.push({ table, row });
      return table === "departure_vehicles" || table === "audit_logs" ? Promise.resolve({ error: null }) : b;
    },
    delete: () => {
      mode = "delete";
      deletedDepartures += 1;
      return b;
    },
    single: async () =>
      insertError ? { data: null, error: insertError } : { data: { id: "dep-new", travel_date: "2027-01-10", departure_time: "07:30:00", capacity: 30, status: "published" }, error: null },
    maybeSingle: async () => {
      if (table === "routes") return { data: routeRow && filters.operator_id === routeRow.operator_id ? routeRow : null, error: null };
      if (table === "vehicles") return { data: vehicleRow && filters.operator_id === vehicleRow.operator_id ? vehicleRow : null, error: null };
      return { data: null, error: null };
    },
    then: (resolve: (value: { data: unknown; error: null }) => void) => {
      if (mode === "delete") return resolve({ data: null, error: null });
      if (table === "route_departures") return resolve({ data: sameTimeTrips, error: null });
      if (table === "departure_vehicles") return resolve({ data: clash, error: null });
      return resolve({ data: [], error: null });
    },
  };
  return b;
}

mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (table: string) => builder(table) } } });

const { POST } = await import("./route.ts");
const nextYear = new Date().getUTCFullYear() + 1;
const validBody = { routeId: "route-1", vehicleId: "veh-1", travelDate: `${nextYear}-01-10`, departureTime: "07:30" };
const post = (body: Record<string, unknown>) => POST(new Request("https://example.com/x", { method: "POST", body: JSON.stringify(body) }) as never);
const managerA = { authorized: true, operatorId: "op-A", staffRole: "manager", user: { id: "u-1" } };

test.beforeEach(() => {
  routeRow = { id: "route-1", status: "active", operator_id: "op-A" };
  vehicleRow = { id: "veh-1", status: "active", capacity: 30, service_type: "intercity", operator_id: "op-A" };
  sameTimeTrips = [];
  clash = [];
  insertError = null;
  inserted = [];
  deletedDepartures = 0;
});

test("401/403 from auth", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  assert.equal((await post(validBody)).status, 401);
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  assert.equal((await post(validBody)).status, 403);
});

test("another operator's route or bus is 404 and nothing is created", async () => {
  authResult = managerA;
  routeRow = { ...routeRow!, operator_id: "op-B" };
  assert.equal((await post(validBody)).status, 404);
  routeRow = { ...routeRow!, operator_id: "op-A" };
  vehicleRow = { ...vehicleRow!, operator_id: "op-B" };
  assert.equal((await post(validBody)).status, 404);
  assert.equal(inserted.length, 0);
});

test("bad time or past date is 400", async () => {
  authResult = managerA;
  assert.equal((await post({ ...validBody, departureTime: "7am" })).status, 400);
  assert.equal((await post({ ...validBody, travelDate: "2020-01-01" })).status, 400);
});

test("only an active bus with a seat count can be scheduled", async () => {
  authResult = managerA;
  vehicleRow = { ...vehicleRow!, status: "pending" };
  assert.equal((await post(validBody)).status, 409);
  vehicleRow = { ...vehicleRow!, status: "active", capacity: null };
  assert.equal((await post(validBody)).status, 409);
  assert.equal(inserted.length, 0);
});

test("the same bus can't run two trips at the same date and time", async () => {
  authResult = managerA;
  sameTimeTrips = [{ id: "dep-other" }];
  clash = [{ departure_id: "dep-other" }];
  assert.equal((await post(validBody)).status, 409);
  assert.equal(inserted.length, 0);
});

test("a duplicate route/date/time slot is 409", async () => {
  authResult = managerA;
  insertError = { code: "23505" };
  assert.equal((await post(validBody)).status, 409);
});

test("schedules a published trip with the bus's seats, links the bus and audits", async () => {
  authResult = managerA;
  const res = await post(validBody);
  assert.equal(res.status, 200);
  const trip = inserted.find((entry) => entry.table === "route_departures")!.row;
  assert.equal(trip.capacity, 30);
  assert.equal(trip.status, "published");
  assert.equal(trip.departure_time, "07:30:00");
  const link = inserted.find((entry) => entry.table === "departure_vehicles")!.row;
  assert.deepEqual({ departure_id: link.departure_id, vehicle_id: link.vehicle_id, operator_id: link.operator_id }, { departure_id: "dep-new", vehicle_id: "veh-1", operator_id: "op-A" });
  assert.ok(inserted.some((entry) => entry.table === "audit_logs" && entry.row.action === "operator_schedule_departure"));
});
