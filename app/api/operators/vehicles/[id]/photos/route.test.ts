import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Operator bus photo upload/removal.

let authResult: unknown;
let vehicleRow: Record<string, unknown> | null = null;
let photoCount = 0;
let inserted: Record<string, unknown>[] = [];
let deletedRow: Record<string, unknown> | null = null;
let stored: string[] = [];
let removed: string[] = [];
let vehicleFilters: [string, unknown][] = [];

mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => authResult } });
mock.module("@/lib/operatorMedia", {
  exports: {
    storeOperatorImage: async (operatorId: string, folder: string) => {
      const path = `${operatorId}/${folder}/new.png`;
      stored.push(path);
      return path;
    },
    removeOperatorImages: async (paths: string[]) => {
      removed.push(...paths.filter(Boolean));
    },
  },
});

function vehiclesBuilder() {
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      vehicleFilters.push([column, value]);
      return builder;
    },
    maybeSingle: async () => {
      const ownerFilter = vehicleFilters.find(([column]) => column === "operator_id");
      const matches = vehicleRow && ownerFilter && vehicleRow.operator_id === ownerFilter[1];
      return { data: matches ? vehicleRow : null, error: null };
    },
  };
  return builder;
}

function photosBuilder() {
  let mode: "select" | "insert" | "delete" = "select";
  let payload: Record<string, unknown> | null = null;
  const builder: Record<string, unknown> = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    insert: (row: Record<string, unknown>) => {
      mode = "insert";
      payload = row;
      return builder;
    },
    delete: () => {
      mode = "delete";
      return builder;
    },
    single: async () => {
      inserted.push(payload!);
      return { data: { id: "photo-1", status: "pending" }, error: null };
    },
    maybeSingle: async () => ({ data: mode === "delete" ? deletedRow : null, error: null }),
    then: (resolve: (value: { count: number; error: null }) => void) => resolve({ count: photoCount, error: null }),
  };
  return builder;
}

mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        if (table === "vehicles") return vehiclesBuilder();
        if (table === "audit_logs") return { insert: async () => ({ error: null }) };
        return photosBuilder();
      },
    },
  },
});

const { POST, DELETE } = await import("./route.ts");
const png = `data:image/png;base64,${Buffer.from("fake").toString("base64")}`;
const ctx = { params: Promise.resolve({ id: "veh-1" }) };
const post = (body: Record<string, unknown>) =>
  POST(new Request("https://example.com/x", { method: "POST", body: JSON.stringify(body) }) as never, ctx);
const ownerA = { authorized: true, operatorId: "op-A", staffRole: "owner", user: { id: "u-1" } };

test.beforeEach(() => {
  vehicleRow = { id: "veh-1", operator_id: "op-A" };
  photoCount = 0;
  inserted = [];
  deletedRow = null;
  stored = [];
  removed = [];
  vehicleFilters = [];
});

test("POST returns 401/403 from auth", async () => {
  authResult = { authorized: false, error: "Authentication required", status: 401 };
  assert.equal((await post({ file: png })).status, 401);
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  assert.equal((await post({ file: png })).status, 403);
});

test("POST returns 404 for another operator's vehicle and stores nothing", async () => {
  authResult = ownerA;
  vehicleRow = { id: "veh-1", operator_id: "op-B" };
  assert.equal((await post({ file: png })).status, 404);
  assert.equal(stored.length, 0);
});

test("POST rejects a non-image file", async () => {
  authResult = ownerA;
  assert.equal((await post({ file: "data:application/pdf;base64,AAAA" })).status, 400);
  assert.equal(stored.length, 0);
});

test("POST refuses a 4th photo", async () => {
  authResult = ownerA;
  photoCount = 3;
  assert.equal((await post({ file: png })).status, 409);
  assert.equal(stored.length, 0);
});

test("POST stores the photo as pending under the operator's own folder", async () => {
  authResult = ownerA;
  const res = await post({ file: png });
  assert.equal(res.status, 200);
  assert.equal(inserted[0].status, "pending");
  assert.equal(inserted[0].operator_id, "op-A");
  assert.match(stored[0], /^op-A\/vehicles\/veh-1\//);
});

test("DELETE returns 404 when the photo isn't the caller's", async () => {
  authResult = ownerA;
  deletedRow = null;
  const res = await DELETE(new Request("https://example.com/x?photoId=p-9", { method: "DELETE" }) as never, ctx);
  assert.equal(res.status, 404);
  assert.equal(removed.length, 0);
});
