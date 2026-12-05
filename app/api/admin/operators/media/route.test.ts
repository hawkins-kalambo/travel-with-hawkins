import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Admin review of operator logos and bus photos.

let authResult: unknown;
let operatorRow: Record<string, unknown> | null = null;
let photoUpdateResult: Record<string, unknown> | null = null;
let updates: { table: string; payload: Record<string, unknown> }[] = [];
let removed: string[] = [];

mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => authResult } });
mock.module("@/lib/operatorMedia", {
  exports: {
    storeOperatorImage: async (operatorId: string) => `${operatorId}/logo/admin.png`,
    removeOperatorImages: async (paths: (string | null)[]) => {
      removed.push(...(paths.filter(Boolean) as string[]));
    },
    signOperatorImages: async () => new Map(),
  },
});
mock.module("@/lib/supabaseAdmin", {
  exports: {
    supabaseAdmin: {
      from: (table: string) => {
        if (table === "audit_logs") return { insert: async () => ({ error: null }) };
        const builder: Record<string, unknown> = {
          select: () => builder,
          eq: () => builder,
          maybeSingle: async () => ({ data: table === "vehicle_photos" ? photoUpdateResult : operatorRow, error: null }),
          update: (payload: Record<string, unknown>) => {
            updates.push({ table, payload });
            return builder;
          },
          then: (resolve: (value: { error: null }) => void) => resolve({ error: null }),
        };
        return builder;
      },
    },
  },
});

const { PATCH, POST } = await import("./route.ts");
const patch = (body: Record<string, unknown>) =>
  PATCH(new Request("https://example.com/x", { method: "PATCH", body: JSON.stringify(body) }) as never);
const admin = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };

test.beforeEach(() => {
  operatorRow = { id: "op-A", logo_path: "op-A/logo/old.png", logo_pending_path: "op-A/logo/new.png", logo_status: "pending" };
  photoUpdateResult = { id: "p-1", operator_id: "op-A", vehicle_id: "v-1", status: "approved" };
  updates = [];
  removed = [];
});

test("non-admins are refused", async () => {
  authResult = { authorized: false, error: "Admin access required" };
  assert.equal((await patch({ kind: "photo", id: "p-1", decision: "approve" })).status, 403);
});

test("rejecting needs a reason the operator will see", async () => {
  authResult = admin;
  assert.equal((await patch({ kind: "photo", id: "p-1", decision: "reject", reason: "no" })).status, 400);
  assert.equal(updates.length, 0);
});

test("approving a logo makes the pending one live and removes the old file", async () => {
  authResult = admin;
  const res = await patch({ kind: "logo", operatorId: "op-A", decision: "approve" });
  assert.equal(res.status, 200);
  assert.equal(updates[0].payload.logo_path, "op-A/logo/new.png");
  assert.equal(updates[0].payload.logo_status, "approved");
  assert.deepEqual(removed, ["op-A/logo/old.png"]);
});

test("rejecting a logo keeps the live one and drops only the upload", async () => {
  authResult = admin;
  const res = await patch({ kind: "logo", operatorId: "op-A", decision: "reject", reason: "Blurry image" });
  assert.equal(res.status, 200);
  assert.equal("logo_path" in updates[0].payload, false);
  assert.equal(updates[0].payload.logo_status, "rejected");
  assert.deepEqual(removed, ["op-A/logo/new.png"]);
});

test("a photo that isn't pending can't be reviewed again", async () => {
  authResult = admin;
  photoUpdateResult = null;
  assert.equal((await patch({ kind: "photo", id: "p-1", decision: "approve" })).status, 404);
});

test("an admin-uploaded logo is live immediately", async () => {
  authResult = admin;
  const png = `data:image/png;base64,${Buffer.from("fake").toString("base64")}`;
  const res = await POST(new Request("https://example.com/x", { method: "POST", body: JSON.stringify({ operatorId: "op-A", file: png }) }) as never);
  assert.equal(res.status, 200);
  assert.equal(updates[0].payload.logo_status, "approved");
  assert.equal(updates[0].payload.logo_path, "op-A/logo/admin.png");
});
