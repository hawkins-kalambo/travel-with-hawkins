import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Guards against an auth-check regression: if someone removes or weakens
// the requireAdminUser() call on either handler, these tests should fail.

let authResult: unknown;

mock.module("@/lib/supabaseServer", {
  exports: {
    requireAdminUser: async () => authResult,
  },
});

let existingDoc: Record<string, unknown> | null = null;
let updateChanges: Record<string, unknown> | null = null;
const auditRows: Record<string, unknown>[] = [];

function table(name: string) {
  if (name === "audit_logs") return { insert: async (row: Record<string, unknown>) => { auditRows.push(row); return { error: null }; } };
  const chain: Record<string, unknown> = {
    select() { return chain; },
    eq() { return chain; },
    maybeSingle: async () => (updateChanges ? { data: { ...existingDoc, ...updateChanges }, error: null } : { data: existingDoc, error: null }),
    update(changes: Record<string, unknown>) { updateChanges = changes; return chain; },
  };
  return chain;
}

mock.module("@/lib/supabaseAdmin", {
  exports: { supabaseAdmin: { from: (name: string) => table(name) } },
});

const FUTURE = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
const ADMIN = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };

mock.module("@/lib/operatorDocuments", {
  exports: {
    getSignedDocumentUrl: async () => "https://example.com/signed",
  },
});

const { GET, PATCH } = await import("./route.ts");

function makeGetRequest() {
  return new Request("https://example.com/api/admin/operators/documents") as unknown as Parameters<typeof GET>[0];
}

function makePatchRequest(body: Record<string, unknown> = { documentId: "doc-1", status: "verified" }) {
  return new Request("https://example.com/api/admin/operators/documents", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof PATCH>[0];
}

test("GET returns 403 when the caller is not authenticated", async () => {
  authResult = { authorized: false, user: null, error: "Authentication required" };
  const res = await GET(makeGetRequest());
  assert.equal(res.status, 403);
});

test("GET returns 403 for an authenticated non-admin caller", async () => {
  authResult = { authorized: false, user: null, error: "Admin access required" };
  const res = await GET(makeGetRequest());
  assert.equal(res.status, 403);
});

test("PATCH returns 403 when the caller is not authenticated", async () => {
  authResult = { authorized: false, user: null, error: "Authentication required" };
  const res = await PATCH(makePatchRequest());
  assert.equal(res.status, 403);
});

test("PATCH returns 400 when rejecting without a reason", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  const res = await PATCH(makePatchRequest({ documentId: "doc-1", status: "rejected" }));
  assert.equal(res.status, 400);
});

test("PATCH returns 400 for an unsupported status", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  const res = await PATCH(makePatchRequest({ documentId: "doc-1", status: "not_a_real_status" }));
  assert.equal(res.status, 400);
});

test("PATCH sets an expiry date on its own and logs it", async () => {
  authResult = ADMIN;
  existingDoc = { id: "doc-1", operator_id: "op-1", status: "verified", expires_at: null };
  updateChanges = null;
  const res = await PATCH(makePatchRequest({ documentId: "doc-1", expiresAt: FUTURE }));
  assert.equal(res.status, 200);
  assert.equal((updateChanges as Record<string, unknown> | null)?.expires_at, `${FUTURE}T23:59:59+02:00`);
  assert.equal((updateChanges as Record<string, unknown> | null)?.status, undefined, "a verified document stays verified");
  assert.equal(auditRows.at(-1)?.action, "set_operator_document_expiry");
});

test("PATCH: correcting the date of an expired document sends it back to pending", async () => {
  authResult = ADMIN;
  existingDoc = { id: "doc-1", operator_id: "op-1", status: "expired", expires_at: "2020-01-01T23:59:59+02:00" };
  updateChanges = null;
  await PATCH(makePatchRequest({ documentId: "doc-1", expiresAt: FUTURE }));
  assert.equal((updateChanges as Record<string, unknown> | null)?.status, "pending");
});

test("PATCH rejects a past or malformed expiry date and a replaced document", async () => {
  authResult = ADMIN;
  existingDoc = { id: "doc-1", operator_id: "op-1", status: "verified", expires_at: null };
  updateChanges = null;
  assert.equal((await PATCH(makePatchRequest({ documentId: "doc-1", expiresAt: "2020-01-01" }))).status, 400);
  assert.equal((await PATCH(makePatchRequest({ documentId: "doc-1", expiresAt: "next week" }))).status, 400);
  assert.equal(updateChanges, null);
  existingDoc = { id: "doc-1", operator_id: "op-1", status: "replaced", expires_at: null };
  assert.equal((await PATCH(makePatchRequest({ documentId: "doc-1", expiresAt: FUTURE }))).status, 409);
});

test("PATCH needs a status or an expiry date", async () => {
  authResult = ADMIN;
  const res = await PATCH(makePatchRequest({ documentId: "doc-1" }));
  assert.equal(res.status, 400);
});
