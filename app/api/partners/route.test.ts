import assert from "node:assert/strict";
import test, { beforeEach, mock } from "node:test";
import { createFakeDb, type FakeDb } from "../../../test/support/fakeSupabase.ts";

let db: FakeDb;
const signed: string[][] = [];
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => ({ authorized: true, user: { id: "admin-1" }, role: "super_admin" }) } });
mock.module("@/lib/logger", { exports: { logError() {}, logWarn() {}, logInfo() {} } });
mock.module("@/lib/operatorMedia", {
  exports: {
    signOperatorImages: async (paths: string[]) => {
      signed.push(paths);
      return new Map(paths.map((p) => [p, `https://cdn.test/${p}?token=x`]));
    },
  },
});
mock.module("@/lib/operatorNotifications", { exports: { notifyOperatorOfStatusChange: async () => {} } });
mock.module("@/lib/operatorMessages", { exports: { recordSystemMessage: async () => {} } });

const partners = await import("./route.ts");
const admin = await import("../admin/operators/route.ts");

const patch = (body: Record<string, unknown>) =>
  admin.PATCH(new Request("https://example.com/api/admin/operators", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) as never);

beforeEach(() => {
  signed.length = 0;
  db = createFakeDb({
    operators: [
      { id: "op-1", display_name: "Chigwanya Shutter", status: "active", application_status: "approved", logo_path: "op-1/logo.png", show_on_homepage: false, homepage_added_at: null },
      { id: "op-2", display_name: "No Logo Coaches", status: "active", application_status: "approved", logo_path: null, show_on_homepage: false },
      { id: "op-3", display_name: "Paused Bus Co", status: "paused", application_status: "approved", logo_path: "op-3/logo.png", show_on_homepage: false },
    ],
    routes: [
      { origin_district: "Karonga", destination_district: "Mzuzu City", status: "active" },
      { origin_district: "Mzuzu City", destination_district: "Karonga", status: "active" },
      { origin_district: "Lilongwe", destination_district: "Blantyre", status: "inactive" },
      { origin_district: "Zomba", destination_district: "Mangochi", status: "active", operator_id: "op-3" },
    ],
    audit_logs: [],
  });
});

test("the admin puts an operator on the home page and takes it off", async () => {
  assert.deepEqual((await (await partners.GET()).json()).partners, []);

  assert.equal((await patch({ operatorId: "op-1", showOnHomepage: true })).status, 200);
  assert.equal(db.tables.operators[0].show_on_homepage, true);
  assert.ok(db.tables.operators[0].homepage_added_at);

  const body = await (await partners.GET()).json();
  assert.deepEqual(body.partners, [{ id: "op-1", name: "Chigwanya Shutter", logoUrl: "https://cdn.test/op-1/logo.png?token=x" }]);
  assert.deepEqual(body.stats, { routes: 2, towns: 2 });

  assert.equal((await patch({ operatorId: "op-1", showOnHomepage: false })).status, 200);
  assert.deepEqual((await (await partners.GET()).json()).partners, []);
});

test("only an active operator with an approved logo can be shown", async () => {
  const noLogo = await patch({ operatorId: "op-2", showOnHomepage: true });
  assert.equal(noLogo.status, 409);
  assert.match((await noLogo.json()).error, /logo/);
  assert.equal((await patch({ operatorId: "op-3", showOnHomepage: true })).status, 409);
});

test("pausing an operator takes them off the home page", async () => {
  await patch({ operatorId: "op-1", showOnHomepage: true });
  await patch({ operatorId: "op-1", status: "paused" });
  assert.equal(db.tables.operators[0].show_on_homepage, false);
  assert.deepEqual((await (await partners.GET()).json()).partners, []);
});
