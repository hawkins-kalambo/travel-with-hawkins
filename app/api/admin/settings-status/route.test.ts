import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { createFakeDb } from "../../../../test/support/fakeSupabase.ts";

const db = createFakeDb({
  audit_logs: [
    { entity_type: "settings", actor_user_id: "admin-1", created_at: "2026-12-20T10:00:00Z" },
    { entity_type: "settings", actor_user_id: "admin-2", created_at: "2026-12-01T10:00:00Z" },
  ],
  profiles: [{ id: "admin-1", full_name: "Hawkins Kalambo", email: "h@twh.mw" }],
});
let auth: Record<string, unknown> = { authorized: true, user: { id: "admin-1" } };
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (t: string) => db.from(t) } } });
mock.module("@/lib/supabaseServer", { exports: { requireAdminUser: async () => auth } });
mock.module("@/lib/whatsapp/ai/chatClient", { exports: { checkAiServices: async () => ({ configured: true, services: [] }) } });

const { GET } = await import("./route.ts");
const req = (q = "") => {
  const r = new Request(`https://example.com/api/admin/settings-status${q}`) as Request & { nextUrl: URL };
  r.nextUrl = new URL(r.url);
  return r as never;
};

test("says what is connected and who changed settings last, never the keys", async () => {
  process.env.AFRICASTALKING_USERNAME = "twh";
  process.env.AFRICASTALKING_API_KEY = "atsk_secret_value_123";
  process.env.ADMIN_NOTIFICATION_PHONE = "+265 886 470 843";
  process.env.PAYCHANGU_SECRET_KEY = "SEC-LIVE-secret";
  process.env.GEMINI_API_KEY = "AIzaSecretKey";
  delete process.env.RESEND_API_KEY;
  const body = await (await GET(req())).json();
  assert.equal(body.services.sms, true);
  assert.equal(body.services.smsSandbox, false);
  assert.equal(body.services.adminAlertPhone, "ending 843");
  assert.equal(body.services.email, false);
  assert.equal(body.services.payments, true);
  assert.ok(body.services.aiProviders.includes("Google Gemini"));
  assert.deepEqual(body.lastChanged.fees, { by: "Hawkins Kalambo", at: "2026-12-20T10:00:00Z" });
  assert.equal(body.lastChanged.services, null);
  assert.equal(body.ai, null, "the AI check only runs when asked");
  const text = JSON.stringify(body);
  for (const secret of ["atsk_secret", "SEC-LIVE", "AIzaSecret", "470 843"]) assert.ok(!text.includes(secret), secret);
  assert.deepEqual((await (await GET(req("?ai=1"))).json()).ai, { configured: true, services: [] });
});

test("admins only", async () => {
  auth = { authorized: false, error: "Admin access required" };
  assert.equal((await GET(req())).status, 403);
});
