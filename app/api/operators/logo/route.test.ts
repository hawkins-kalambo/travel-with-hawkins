import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Operator owner logo upload.

let authResult: unknown;
let updates: Record<string, unknown>[] = [];
let removed: string[] = [];

mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => authResult } });
mock.module("@/lib/operatorMedia", {
  exports: {
    storeOperatorImage: async (operatorId: string) => `${operatorId}/logo/new.png`,
    removeOperatorImages: async (paths: (string | null)[]) => {
      removed.push(...(paths.filter(Boolean) as string[]));
    },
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
          maybeSingle: async () => ({ data: { id: "op-A", logo_pending_path: "op-A/logo/old-pending.png" }, error: null }),
          update: (payload: Record<string, unknown>) => {
            updates.push(payload);
            return { eq: async () => ({ error: null }) };
          },
        };
        return builder;
      },
    },
  },
});

const { POST } = await import("./route.ts");
const png = `data:image/png;base64,${Buffer.from("fake").toString("base64")}`;
const post = () => POST(new Request("https://example.com/x", { method: "POST", body: JSON.stringify({ file: png }) }) as never);

test.beforeEach(() => {
  updates = [];
  removed = [];
});

test("only the owner can upload the logo", async () => {
  authResult = { authorized: true, operatorId: "op-A", staffRole: "manager", user: { id: "u-2" } };
  assert.equal((await post()).status, 403);
  assert.equal(updates.length, 0);
});

test("an owner's upload waits for approval and replaces an older unreviewed upload", async () => {
  authResult = { authorized: true, operatorId: "op-A", staffRole: "owner", user: { id: "u-1" } };
  const res = await post();
  assert.equal(res.status, 200);
  assert.equal(updates[0].logo_status, "pending");
  assert.equal(updates[0].logo_pending_path, "op-A/logo/new.png");
  assert.equal("logo_path" in updates[0], false, "the live logo is untouched until approval");
  assert.deepEqual(removed, ["op-A/logo/old-pending.png"]);
});
