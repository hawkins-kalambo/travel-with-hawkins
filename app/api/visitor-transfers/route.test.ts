import assert from "node:assert/strict";
import test, { mock } from "node:test";

let featureOn = true;
let limited = false;
let created: unknown = { ok: true, bookingId: "BK-1", email: "jane@example.com", price: 60000 };
let payment: unknown = { outcome: "initialized", checkoutUrl: "https://checkout.example/pay", txRef: "TX", amount: 60000 };
const paymentCalls: Record<string, unknown>[] = [];

mock.module("@/lib/featureFlags", { exports: { isFeatureEnabled: async () => featureOn } });
mock.module("@/lib/rateLimit", { exports: { isRateLimited: async () => limited } });
mock.module("@/lib/clientIp", { exports: { getClientIp: () => "1.2.3.4" } });
mock.module("@/lib/visitorTransfers", {
  exports: {
    createVisitorTransferBooking: async () => created,
    listVisitorTransfers: async () => [],
    getUsdExchangeRate: async () => 1750,
  },
});
mock.module("@/lib/payments/payment-service", {
  exports: {
    initiatePayChanguPayment: async (input: Record<string, unknown>) => {
      paymentCalls.push(input);
      return payment;
    },
  },
});

const { POST } = await import("./route.ts");
const post = () =>
  POST(new Request("https://example.com/api/visitor-transfers", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transferId: "t1" }),
  }) as unknown as Parameters<typeof POST>[0]);

test("a valid booking returns the payment link for the full price", async () => {
  paymentCalls.length = 0;
  const res = await post();
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.checkoutUrl, "https://checkout.example/pay");
  assert.deepEqual(paymentCalls[0], { bookingId: "BK-1", contact: "jane@example.com", paymentType: "transport_fare" });
});

test("validation errors, rate limits and a switched-off service are refused", async () => {
  created = { ok: false, error: "Enter a valid email", status: 400 };
  assert.equal((await post()).status, 400);
  created = { ok: true, bookingId: "BK-1", email: "jane@example.com", price: 60000 };

  limited = true;
  assert.equal((await post()).status, 429);
  limited = false;

  featureOn = false;
  assert.equal((await post()).status, 503);
  featureOn = true;
});

test("if the payment page can't open, the booking ID is returned so the visitor can retry", async () => {
  payment = { outcome: "rejected", reason: "provider_initialization_failed" };
  const res = await post();
  const body = await res.json();
  assert.equal(res.status, 502);
  assert.equal(body.bookingId, "BK-1");
  payment = { outcome: "initialized", checkoutUrl: "https://checkout.example/pay", txRef: "TX", amount: 60000 };
});
