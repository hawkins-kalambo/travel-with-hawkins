import assert from "node:assert/strict";
import test, { mock } from "node:test";

let authResult: unknown;
let booking: Record<string, unknown> | null;
let driver: Record<string, unknown> | null;
let vehicle: Record<string, unknown> | null;
let update: Record<string, unknown> | null;
const emails: string[] = [];

mock.module("@/lib/operatorAuth", { exports: { requireOperatorUser: async () => authResult } });
mock.module("@/lib/visitorTransferNotifications", {
  exports: {
    notifyVisitorTransferAccepted: async () => { emails.push("accepted"); },
    notifyVisitorTransferNeedsAction: async (_id: string, why: string) => { emails.push(`needs:${why}`); },
  },
});

function table(name: string) {
  if (name === "audit_logs") return { insert: async () => ({ error: null }) };
  const chain: Record<string, unknown> = {
    select() { return chain; },
    eq() { return chain; },
    update(changes: Record<string, unknown>) { update = changes; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
    maybeSingle: async () => ({ data: name === "bookings" ? booking : name === "drivers" ? driver : vehicle, error: null }),
  };
  return chain;
}
mock.module("@/lib/supabaseAdmin", { exports: { supabaseAdmin: { from: (name: string) => table(name) } } });

const { PATCH } = await import("./route.ts");

const patch = (body: Record<string, unknown>) =>
  PATCH(new Request("https://example.com/api/operators/transfer-bookings", {
    method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }) as unknown as Parameters<typeof PATCH>[0]);

const OPERATOR = { authorized: true, user: { id: "u1" }, operatorId: "op-1", staffRole: "owner" };
const FUTURE = new Date(Date.now() + 2 * 86_400_000).toISOString();

function reset() {
  authResult = OPERATOR;
  booking = { booking_id: "BK-1", operator_id: "op-1", payment_mode: "full_upfront", fare_status: "paid", partner_status: "pending", pickup_at: FUTURE, seats: 3, status: "Booked" };
  driver = { id: "drv-1", full_name: "John Banda", phone: "+265999000111", status: "verified" };
  vehicle = { id: "veh-1", display_name: "Toyota Noah", registration_number: "LL 1234", capacity: 7, status: "active" };
  update = null;
  emails.length = 0;
}

test("accept assigns a verified driver and vehicle, confirms the booking and emails the visitor", async () => {
  reset();
  const res = await patch({ bookingId: "BK-1", action: "accept", driverId: "drv-1", vehicleId: "veh-1" });
  assert.equal(res.status, 200);
  assert.equal((update as Record<string, unknown> | null)?.partner_status, "accepted");
  assert.equal((update as Record<string, unknown> | null)?.status, "Confirmed");
  assert.equal((update as Record<string, unknown> | null)?.assigned_driver_id, "drv-1");
  assert.deepEqual(emails, ["accepted"]);
});

test("accept refuses an unverified driver, a small vehicle, an unpaid booking and someone else's booking", async () => {
  reset();
  driver = { ...driver, status: "pending" };
  assert.equal((await patch({ bookingId: "BK-1", action: "accept", driverId: "drv-1", vehicleId: "veh-1" })).status, 409);
  reset();
  vehicle = { ...vehicle, capacity: 2 };
  assert.equal((await patch({ bookingId: "BK-1", action: "accept", driverId: "drv-1", vehicleId: "veh-1" })).status, 409);
  reset();
  booking = { ...booking, fare_status: "unpaid" };
  assert.equal((await patch({ bookingId: "BK-1", action: "accept", driverId: "drv-1", vehicleId: "veh-1" })).status, 409);
  reset();
  booking = null;
  assert.equal((await patch({ bookingId: "BK-1", action: "accept", driverId: "drv-1", vehicleId: "veh-1" })).status, 404);
  assert.equal(update, null);
});

test("decline needs a reason and alerts the visitor and admin", async () => {
  reset();
  assert.equal((await patch({ bookingId: "BK-1", action: "decline", reason: "no" })).status, 400);
  const res = await patch({ bookingId: "BK-1", action: "decline", reason: "Vehicle in for service" });
  assert.equal(res.status, 200);
  assert.equal((update as Record<string, unknown> | null)?.partner_status, "declined");
  assert.deepEqual(emails, ["needs:declined"]);
});

test("callers without permission are refused", async () => {
  reset();
  authResult = { authorized: false, error: "This action is not permitted for your role", status: 403 };
  assert.equal((await patch({ bookingId: "BK-1", action: "decline", reason: "anything here" })).status, 403);
});
