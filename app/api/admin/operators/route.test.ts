import assert from "node:assert/strict";
import test, { mock } from "node:test";

// Guards against an auth-check regression: if someone removes or weakens
// the requireAdminUser() call, these tests should fail. Mocks the auth
// resolver itself, same pattern as app/api/admin/bookings/route.test.ts.

let authResult: unknown;

mock.module("@/lib/supabaseServer", {
  exports: {
    requireAdminUser: async () => authResult,
  },
});

mock.module("@/lib/supabaseAdmin", {
  exports: { supabaseAdmin: {} },
});

let registerCalls: { data: Record<string, unknown>; options: Record<string, unknown> }[] = [];
let registerResult: unknown = { success: true, userId: "user-1", operatorId: "op-new" };

mock.module("@/lib/operatorRegistration", {
  exports: {
    generateTemporaryPassword: () => "TempPass2345",
    registerOperator: async (data: Record<string, unknown>, options: Record<string, unknown>) => {
      registerCalls.push({ data, options });
      return registerResult;
    },
  },
});

const { GET, PATCH, POST } = await import("./route.ts");

function makePostRequest(body: Record<string, unknown>) {
  return new Request("https://example.com/api/admin/operators", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as Parameters<typeof POST>[0];
}

const VALID_OPERATOR = {
  legalName: "Sososo Coaches Ltd",
  ownerFullName: "Jane Banda",
  ownerEmail: "Jane@Example.com",
  ownerPhone: "0991234567",
};

test("POST returns 403 for a non-admin caller and creates nothing", async () => {
  authResult = { authorized: false, user: null, error: "Admin access required" };
  registerCalls = [];
  const res = await POST(makePostRequest(VALID_OPERATOR));
  assert.equal(res.status, 403);
  assert.equal(registerCalls.length, 0);
});

test("POST returns 400 when required fields are missing", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  registerCalls = [];
  const res = await POST(makePostRequest({ legalName: "Only a name" }));
  assert.equal(res.status, 400);
  assert.equal(registerCalls.length, 0);
});

test("POST rejects a short admin-chosen password", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  const res = await POST(makePostRequest({ ...VALID_OPERATOR, ownerPassword: "short" }));
  assert.equal(res.status, 400);
});

test("POST creates an approved operator with a generated password by default", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  registerCalls = [];
  registerResult = { success: true, userId: "user-1", operatorId: "op-new" };
  const res = await POST(makePostRequest(VALID_OPERATOR));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.operatorId, "op-new");
  assert.equal(body.temporaryPassword, "TempPass2345");
  assert.equal(body.ownerEmail, "jane@example.com");
  assert.equal(registerCalls[0].data.displayName, "Sososo Coaches Ltd");
  assert.equal(registerCalls[0].data.ownerPassword, "TempPass2345");
  assert.deepEqual(registerCalls[0].options, { createdByAdmin: { userId: "admin-1", role: "super_admin", approveNow: true } });
});

test("POST never echoes back an admin-chosen password and respects approveNow false", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  registerCalls = [];
  const res = await POST(makePostRequest({ ...VALID_OPERATOR, ownerPassword: "chosen-pass-1", approveNow: false }));
  const body = await res.json();
  assert.equal(body.temporaryPassword, null);
  assert.equal((registerCalls[0].options.createdByAdmin as { approveNow: boolean }).approveNow, false);
});

test("POST passes through a registration error such as an email already in use", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  registerResult = { success: false, error: "A user with this email address has already been registered" };
  const res = await POST(makePostRequest(VALID_OPERATOR));
  assert.equal(res.status, 400);
  registerResult = { success: true, userId: "user-1", operatorId: "op-new" };
});

function makeGetRequest() {
  return new Request("https://example.com/api/admin/operators") as unknown as Parameters<typeof GET>[0];
}

function makePatchRequest(body: Record<string, unknown> = { operatorId: "op-1", applicationStatus: "approved" }) {
  return new Request("https://example.com/api/admin/operators", {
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

test("PATCH returns 403 for an authenticated non-admin caller", async () => {
  authResult = { authorized: false, user: null, error: "Admin access required" };
  const res = await PATCH(makePatchRequest());
  assert.equal(res.status, 403);
});

test("PATCH returns 400 when neither applicationStatus nor status is provided", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  const res = await PATCH(makePatchRequest({ operatorId: "op-1" }));
  assert.equal(res.status, 400);
});

test("PATCH returns 400 for an unsupported applicationStatus", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  const res = await PATCH(makePatchRequest({ operatorId: "op-1", applicationStatus: "not_a_real_status" }));
  assert.equal(res.status, 400);
});

test("PATCH returns 400 when suspending without a suspension reason", async () => {
  authResult = { authorized: true, user: { id: "admin-1" }, role: "super_admin" };
  const res = await PATCH(makePatchRequest({ operatorId: "op-1", status: "suspended" }));
  assert.equal(res.status, 400);
});
