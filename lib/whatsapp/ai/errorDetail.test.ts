import assert from "node:assert/strict";
import test from "node:test";
import { aiErrorDetail } from "./errorDetail.ts";

const reply = (status: number, body: string) => ({ status, text: async () => body });

test("reads the provider's error code, type and message", async () => {
  const detail = await aiErrorDetail(reply(400, JSON.stringify({ error: { message: "The model `llama-3.3-70b-versatile` has been decommissioned and is no longer supported.", type: "invalid_request_error", code: "model_decommissioned" } })));
  assert.deepEqual(detail, {
    status: 400,
    code: "model_decommissioned",
    type: "invalid_request_error",
    message: "The model `llama-3.3-70b-versatile` has been decommissioned and is no longer supported.",
  });
});

test("never logs anything that looks like a key", async () => {
  const detail = await aiErrorDetail(reply(401, JSON.stringify({ error: { message: "Invalid API Key gsk_abcdefghijklmnop1234 provided (Bearer sk-live-123456789)", code: "invalid_api_key" } })));
  assert.equal(detail.code, "invalid_api_key");
  assert.ok(!/gsk_abcdef|sk-live/.test(detail.message ?? ""), detail.message);
  assert.match(detail.message ?? "", /\[redacted\]/);
});

test("handles plain-text and unreadable bodies without throwing", async () => {
  assert.deepEqual(await aiErrorDetail(reply(502, "Bad gateway")), { status: 502, message: "Bad gateway" });
  assert.deepEqual(await aiErrorDetail({ status: 500, text: async () => { throw new Error("stream closed"); } }), { status: 500 });
  assert.equal((await aiErrorDetail(reply(400, "x".repeat(1000)))).message?.length, 240);
});
